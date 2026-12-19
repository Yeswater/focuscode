import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import fs from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import sharp from "sharp";
import type { Topic } from "../src/types";
import {
  concatenateAudio,
  createSilence,
  createTtsSession,
  masterNarration,
  normalizeAudio,
  probeMedia,
  synthesizeBeat,
  type TtsSession,
} from "./video-audio";
import { createLesson } from "./video-lesson";
import {
  renderLessonFrame,
  type LessonTimeline,
} from "./video-scene";

export { sanitizeSpeechText } from "./video-audio";

const outputDirectory = path.join(process.cwd(), "exports", "videos");
const workDirectoryRoot = path.join(tmpdir(), "focuscode-video-work");
const RENDER_VERSION = 2;

export type Scene = {
  time: string;
  visual: string;
  narration: string;
};

export function parseStoryboard(script: string): Scene[] {
  return script
    .split("\n")
    .map((line) => line.split("|").map((part) => part.trim()))
    .filter(
      (cells) =>
        cells.length >= 5 &&
        /\d{2}:\d{2}-\d{2}:\d{2}/.test(cells[1] ?? ""),
    )
    .map((cells) => ({
      time: cells[1] ?? "",
      visual: cells[2] ?? "",
      narration: cells[3] ?? "",
    }));
}

function providerLabel(session: TtsSession) {
  if (session.provider === "system") return "本机增强语音";
  if (session.provider === "azure") return "Azure 神经语音";
  return "OpenAI 兼容神经语音";
}

function safeFilePart(value: string) {
  return value.replace(/[^a-zA-Z0-9_-]/g, "-");
}

async function renderFrames(
  outputPath: string,
  audioPath: string,
  lesson: ReturnType<typeof createLesson>,
  timeline: LessonTimeline,
  renderFps: number,
) {
  const frameCount = Math.ceil(timeline.duration * renderFps);
  const ffmpeg = spawn(
    "ffmpeg",
    [
      "-y",
      "-hide_banner",
      "-loglevel",
      "error",
      "-f",
      "image2pipe",
      "-vcodec",
      "png",
      "-framerate",
      String(renderFps),
      "-i",
      "pipe:0",
      "-i",
      audioPath,
      "-vf",
      "fps=30,format=yuv420p",
      "-c:v",
      "libx264",
      "-preset",
      "medium",
      "-crf",
      "18",
      "-profile:v",
      "high",
      "-level",
      "4.1",
      "-x264-params",
      "keyint=60:min-keyint=30",
      "-c:a",
      "aac",
      "-b:a",
      "192k",
      "-ar",
      "48000",
      "-ac",
      "2",
      "-shortest",
      "-movflags",
      "+faststart",
      "-metadata",
      `title=${lesson.title} · FocusCode`,
      "-metadata",
      "comment=FocusCode visual lesson v2",
      outputPath,
    ],
    { stdio: ["pipe", "ignore", "pipe"] },
  );
  let stderr = "";
  ffmpeg.stderr.setEncoding("utf8");
  ffmpeg.stderr.on("data", (chunk: string) => {
    stderr += chunk;
  });
  const completion = new Promise<void>((resolve, reject) => {
    ffmpeg.once("error", reject);
    ffmpeg.once("close", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`ffmpeg 编码失败（${code}）：${stderr.slice(-1200)}`));
    });
  });

  let lastReported = -1;
  try {
    for (let frame = 0; frame < frameCount; frame++) {
      const time = frame / renderFps;
      const svg = renderLessonFrame(lesson, timeline, time);
      const png = await sharp(Buffer.from(svg))
        .png({ compressionLevel: 1, adaptiveFiltering: false })
        .toBuffer();
      if (!ffmpeg.stdin.write(png)) await once(ffmpeg.stdin, "drain");
      const percent = Math.floor((frame / frameCount) * 10) * 10;
      if (percent >= lastReported + 20) {
        lastReported = percent;
        console.error(`Rendering frames ${percent}% · ${frame}/${frameCount}`);
      }
    }
    ffmpeg.stdin.end();
    await completion;
  } catch (error) {
    ffmpeg.kill("SIGKILL");
    throw error;
  }
}

export async function renderStudyVideo(topic: Topic, videoScript: string) {
  void videoScript;
  const lesson = createLesson(topic);
  const session = await createTtsSession();
  const renderFps = Math.min(
    30,
    Math.max(12, Number(process.env.FOCUSCODE_VIDEO_RENDER_FPS ?? 24) || 24),
  );
  await fs.mkdir(outputDirectory, { recursive: true });
  await fs.mkdir(workDirectoryRoot, { recursive: true });
  const workDirectory = path.join(workDirectoryRoot, randomUUID());
  await fs.mkdir(workDirectory, { recursive: true });

  console.error(
    `FocusCode lesson v${RENDER_VERSION}: ${lesson.scenes.length} scenes · ${providerLabel(session)} · ${session.voice}`,
  );

  try {
    const normalizedBeats: string[][] = [];
    for (const [sceneIndex, scene] of lesson.scenes.entries()) {
      const paths: string[] = [];
      for (const [beatIndex, beat] of scene.beats.entries()) {
        console.error(
          `Synthesizing ${sceneIndex + 1}.${beatIndex + 1} · ${scene.phase}`,
        );
        const raw = await synthesizeBeat(session, beat.spoken);
        const wav = path.join(
          workDirectory,
          `beat-${String(sceneIndex).padStart(2, "0")}-${String(beatIndex).padStart(2, "0")}.wav`,
        );
        await normalizeAudio(raw, wav);
        paths.push(wav);
      }
      normalizedBeats.push(paths);
    }

    const leadPath = path.join(workDirectory, "silence-lead.wav");
    const gapPath = path.join(workDirectory, "silence-gap.wav");
    const tailPath = path.join(workDirectory, "silence-tail.wav");
    await createSilence(0.55, leadPath);
    await createSilence(0.32, gapPath);
    await createSilence(0.75, tailPath);
    const leadDuration = (await probeMedia(leadPath)).duration;
    const gapDuration = (await probeMedia(gapPath)).duration;
    const tailDuration = (await probeMedia(tailPath)).duration;

    const audioParts: string[] = [];
    const sceneTimings: LessonTimeline["scenes"] = [];
    let cursor = 0;
    for (const [sceneIndex, beats] of normalizedBeats.entries()) {
      const sceneStart = cursor;
      const beatTimings: LessonTimeline["scenes"][number]["beats"] = [];
      audioParts.push(leadPath);
      cursor += leadDuration;
      for (const [beatIndex, beatPath] of beats.entries()) {
        const beatStart = cursor;
        const duration = (await probeMedia(beatPath)).duration;
        audioParts.push(beatPath);
        cursor += duration;
        beatTimings.push({ start: beatStart - sceneStart, end: cursor - sceneStart });
        if (beatIndex < beats.length - 1) {
          audioParts.push(gapPath);
          cursor += gapDuration;
        }
      }
      audioParts.push(tailPath);
      cursor += tailDuration;
      sceneTimings.push({
        start: sceneStart,
        end: cursor,
        beats: beatTimings,
      });
      console.error(
        `Scene ${sceneIndex + 1}/${normalizedBeats.length} timed at ${sceneStart.toFixed(1)}–${cursor.toFixed(1)}s`,
      );
    }
    const timeline: LessonTimeline = {
      duration: cursor,
      scenes: sceneTimings,
    };

    const rawNarrationPath = path.join(workDirectory, "narration-raw.wav");
    const masteredNarrationPath = path.join(workDirectory, "narration-master.wav");
    await concatenateAudio(
      audioParts,
      path.join(workDirectory, "audio-playlist.txt"),
      rawNarrationPath,
    );
    await masterNarration(rawNarrationPath, masteredNarrationPath);

    const filename = `${safeFilePart(topic.id)}-${Date.now()}.mp4`;
    const outputPath = path.join(outputDirectory, filename);
    console.error(
      `Encoding ${timeline.duration.toFixed(1)}s at 1920×1080 / 30fps from ${renderFps}fps timeline`,
    );
    await renderFrames(
      outputPath,
      masteredNarrationPath,
      lesson,
      timeline,
      renderFps,
    );

    const stat = await fs.stat(outputPath);
    if (!stat.size) throw new Error("视频生成失败：输出为空。");
    const media = await probeMedia(outputPath);
    if (!media.hasAudio || !media.hasVideo) {
      throw new Error("视频已生成，但缺少音频流或视频流。");
    }
    if (media.width !== 1920 || media.height !== 1080) {
      throw new Error(`成片分辨率异常：${media.width}×${media.height}`);
    }
    if (media.duration < timeline.duration - 2 || media.duration > timeline.duration + 2) {
      throw new Error(
        `成片时长异常：预期 ${timeline.duration.toFixed(1)}s，实际 ${media.duration.toFixed(1)}s`,
      );
    }

    return {
      topicId: topic.id,
      filename,
      sizeBytes: stat.size,
      durationSeconds: Math.round(media.duration * 10) / 10,
      createdAt: Date.now(),
      hasAudio: true,
      narrationVoice: session.voice,
      audioProvider: session.provider,
      renderVersion: RENDER_VERSION,
      width: media.width,
      height: media.height,
    };
  } finally {
    await fs.rm(workDirectory, { recursive: true, force: true });
  }
}
