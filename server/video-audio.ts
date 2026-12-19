import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import fs from "node:fs/promises";
import path from "node:path";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const cacheDirectory = path.join(process.cwd(), "work", "tts-cache");

export type TtsProvider = "azure" | "openai" | "system";

export type TtsSession = {
  provider: TtsProvider;
  voice: string;
  model?: string;
  rate: number;
  style?: string;
};

export type MediaProbe = {
  duration: number;
  hasAudio: boolean;
  hasVideo: boolean;
  width?: number;
  height?: number;
  videoCodec?: string;
  audioCodec?: string;
};

export function sanitizeSpeechText(text: string) {
  return text
    .replace(/[`*_#>|]/g, " ")
    .replace(/O\(([^)]+)\)/g, "大 O $1")
    .replace(/\s+/g, " ")
    .trim();
}

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export async function probeMedia(filePath: string): Promise<MediaProbe> {
  const { stdout } = await execFileAsync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration:stream=codec_type,codec_name,width,height",
    "-of",
    "json",
    filePath,
  ]);
  const payload = JSON.parse(stdout) as {
    format?: { duration?: string };
    streams?: Array<{
      codec_type?: string;
      codec_name?: string;
      width?: number;
      height?: number;
    }>;
  };
  const video = payload.streams?.find((stream) => stream.codec_type === "video");
  const audio = payload.streams?.find((stream) => stream.codec_type === "audio");
  return {
    duration: Number.parseFloat(payload.format?.duration ?? "0") || 0,
    hasAudio: Boolean(audio),
    hasVideo: Boolean(video),
    width: video?.width,
    height: video?.height,
    videoCodec: video?.codec_name,
    audioCodec: audio?.codec_name,
  };
}

async function fileIsPlayable(filePath: string) {
  try {
    const stat = await fs.stat(filePath);
    if (stat.size < 512) return false;
    const media = await probeMedia(filePath);
    return media.hasAudio && media.duration > 0;
  } catch {
    return false;
  }
}

async function availableSystemVoices() {
  if (process.platform !== "darwin") return [];
  const { stdout } = await execFileAsync("say", ["-v", "?"]);
  return stdout.split("\n");
}

async function resolveSystemVoice(configured?: string) {
  const voices = await availableSystemVoices();
  if (!voices.length) {
    throw new Error(
      "当前系统不支持 macOS say。请配置 FOCUSCODE_TTS_PROVIDER=azure 或 openai。",
    );
  }
  if (configured) return configured;

  const preferred = [
    "Flo (中文（中国大陆）)",
    "Shelley (中文（中国大陆）)",
    "Tingting",
  ];
  for (const candidate of preferred) {
    if (voices.some((line) => line.startsWith(candidate))) return candidate;
  }
  const mandarin = voices.find((line) => /\szh_CN\s/.test(line));
  if (!mandarin) throw new Error("没有找到可用的中文系统语音。");
  return mandarin.split(/\s{2,}/)[0]?.trim() || "Tingting";
}

export async function createTtsSession(): Promise<TtsSession> {
  const requested = process.env.FOCUSCODE_TTS_PROVIDER?.trim().toLowerCase();
  const azureKey =
    process.env.AZURE_SPEECH_KEY?.trim() ||
    process.env.FOCUSCODE_TTS_API_KEY?.trim();
  const azureRegion = process.env.AZURE_SPEECH_REGION?.trim();
  const openaiKey =
    process.env.OPENAI_API_KEY?.trim() ||
    process.env.FOCUSCODE_TTS_API_KEY?.trim();
  const automatic = !requested || requested === "auto";
  const provider: TtsProvider =
    requested === "azure" || (automatic && azureKey && azureRegion)
      ? "azure"
      : requested === "openai" || (automatic && openaiKey)
        ? "openai"
        : "system";
  const rate = Math.min(
    240,
    Math.max(120, Number(process.env.FOCUSCODE_TTS_RATE ?? 175) || 175),
  );

  if (provider === "azure") {
    if (!azureKey || !azureRegion) {
      throw new Error(
        "Azure 神经语音需要 AZURE_SPEECH_KEY 与 AZURE_SPEECH_REGION。",
      );
    }
    return {
      provider,
      voice: process.env.FOCUSCODE_TTS_VOICE?.trim() || "zh-CN-XiaoxiaoNeural",
      model: "azure-neural",
      rate,
      style: process.env.FOCUSCODE_TTS_STYLE?.trim() || undefined,
    };
  }
  if (provider === "openai") {
    if (!openaiKey) {
      throw new Error("OpenAI 兼容神经语音需要 OPENAI_API_KEY 或 FOCUSCODE_TTS_API_KEY。");
    }
    return {
      provider,
      voice: process.env.FOCUSCODE_TTS_VOICE?.trim() || "alloy",
      model: process.env.FOCUSCODE_TTS_MODEL?.trim() || "gpt-4o-mini-tts",
      rate,
    };
  }
  return {
    provider: "system",
    voice: await resolveSystemVoice(process.env.FOCUSCODE_TTS_VOICE?.trim()),
    model: "macOS say",
    rate,
  };
}

function ratePercent(rate: number) {
  const percent = Math.round(((rate - 175) / 175) * 100);
  return `${percent >= 0 ? "+" : ""}${percent}%`;
}

async function synthesizeAzure(session: TtsSession, text: string) {
  const key = process.env.AZURE_SPEECH_KEY?.trim() || process.env.FOCUSCODE_TTS_API_KEY?.trim();
  const region = process.env.AZURE_SPEECH_REGION?.trim();
  if (!key || !region) throw new Error("Azure 语音配置不完整。");
  const content = `<speak version="1.0" xml:lang="zh-CN" xmlns="http://www.w3.org/2001/10/synthesis" xmlns:mstts="https://www.w3.org/2001/mstts">
    <voice name="${escapeXml(session.voice)}">
      ${
        session.style
          ? `<mstts:express-as style="${escapeXml(session.style)}"><prosody rate="${ratePercent(session.rate)}">${escapeXml(text)}</prosody></mstts:express-as>`
          : `<prosody rate="${ratePercent(session.rate)}">${escapeXml(text)}</prosody>`
      }
    </voice>
  </speak>`;
  const response = await fetch(
    `https://${region}.tts.speech.microsoft.com/cognitiveservices/v1`,
    {
      method: "POST",
      headers: {
        "Ocp-Apim-Subscription-Key": key,
        "Content-Type": "application/ssml+xml",
        "X-Microsoft-OutputFormat": "audio-24khz-96kbitrate-mono-mp3",
        "User-Agent": "FocusCode",
      },
      body: content,
      signal: AbortSignal.timeout(45_000),
    },
  );
  if (!response.ok) {
    throw new Error(`Azure TTS 返回 ${response.status}：${(await response.text()).slice(0, 200)}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

async function synthesizeOpenAi(session: TtsSession, text: string) {
  const key =
    process.env.OPENAI_API_KEY?.trim() ||
    process.env.FOCUSCODE_TTS_API_KEY?.trim();
  if (!key) throw new Error("OpenAI 兼容语音缺少 API Key。");
  const endpoint =
    process.env.FOCUSCODE_TTS_API_URL?.trim() ||
    "https://api.openai.com/v1/audio/speech";
  const instructions =
    process.env.FOCUSCODE_TTS_INSTRUCTIONS?.trim() ||
    "你是清晰、专业的中文算法面试教练。用自然口语讲重点，短句清楚，在关键术语前稍作停顿，不朗读舞台指令。";
  const supportsInstructions = session.model?.includes("gpt-4o") || Boolean(
    process.env.FOCUSCODE_TTS_INSTRUCTIONS,
  );
  const response = await fetch(endpoint, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: session.model,
      voice: session.voice,
      input: text,
      response_format: "mp3",
      speed: Math.min(1.2, Math.max(0.8, session.rate / 175)),
      ...(supportsInstructions ? { instructions } : {}),
    }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!response.ok) {
    throw new Error(`神经 TTS 返回 ${response.status}：${(await response.text()).slice(0, 200)}`);
  }
  return Buffer.from(await response.arrayBuffer());
}

async function synthesizeSystem(
  session: TtsSession,
  text: string,
  outputPath: string,
) {
  let lastError: unknown;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      await fs.rm(outputPath, { force: true });
      await execFileAsync(
        "say",
        [
          "-v",
          session.voice,
          "-r",
          String(session.rate),
          "-o",
          outputPath,
          text,
        ],
        { timeout: 20_000, killSignal: "SIGKILL" },
      );
      if (await fileIsPlayable(outputPath)) return;
      throw new Error("系统语音输出为空或损坏。");
    } catch (error) {
      lastError = error;
      if (attempt < 3) {
        console.error(
          `TTS attempt ${attempt}/3 failed; retrying: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }
  }
  throw new Error(
    `系统语音连续 3 次合成失败：${lastError instanceof Error ? lastError.message : String(lastError)}`,
  );
}

export async function synthesizeBeat(
  session: TtsSession,
  text: string,
) {
  const spokenText = sanitizeSpeechText(text);
  if (!spokenText) throw new Error("旁白为空，无法合成语音。");
  await fs.mkdir(cacheDirectory, { recursive: true });
  const hash = createHash("sha256")
    .update(
      JSON.stringify({
        provider: session.provider,
        voice: session.voice,
        model: session.model,
        rate: session.rate,
        style: session.style,
        text: spokenText,
      }),
    )
    .digest("hex");
  const extension = session.provider === "system" ? "aiff" : "mp3";
  const outputPath = path.join(cacheDirectory, `${hash}.${extension}`);

  if (await fileIsPlayable(outputPath)) return outputPath;
  await fs.rm(outputPath, { force: true });

  if (session.provider === "system") {
    await synthesizeSystem(session, spokenText, outputPath);
  } else {
    const audio =
      session.provider === "azure"
        ? await synthesizeAzure(session, spokenText)
        : await synthesizeOpenAi(session, spokenText);
    await fs.writeFile(outputPath, audio);
    if (!(await fileIsPlayable(outputPath))) {
      await fs.rm(outputPath, { force: true });
      throw new Error("神经 TTS 返回了无法解码的音频。");
    }
  }
  return outputPath;
}

export async function normalizeAudio(
  inputPath: string,
  outputPath: string,
) {
  await execFileAsync("ffmpeg", [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    inputPath,
    "-ar",
    "48000",
    "-ac",
    "1",
    "-c:a",
    "pcm_s16le",
    outputPath,
  ]);
  return (await probeMedia(outputPath)).duration;
}

export async function createSilence(
  durationSeconds: number,
  outputPath: string,
) {
  await execFileAsync("ffmpeg", [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "lavfi",
    "-i",
    `anullsrc=r=48000:cl=mono:d=${durationSeconds.toFixed(3)}`,
    "-c:a",
    "pcm_s16le",
    outputPath,
  ]);
}

function concatPathLine(filePath: string) {
  return `file '${filePath.replaceAll("'", "'\\''")}'`;
}

export async function concatenateAudio(
  files: string[],
  playlistPath: string,
  outputPath: string,
) {
  await fs.writeFile(
    playlistPath,
    files.map(concatPathLine).join("\n"),
    "utf8",
  );
  await execFileAsync("ffmpeg", [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-f",
    "concat",
    "-safe",
    "0",
    "-i",
    playlistPath,
    "-c:a",
    "pcm_s16le",
    outputPath,
  ]);
}

export async function masterNarration(
  inputPath: string,
  outputPath: string,
) {
  const firstPass = await execFileAsync("ffmpeg", [
    "-hide_banner",
    "-nostats",
    "-i",
    inputPath,
    "-af",
    "highpass=f=65,loudnorm=I=-16:TP=-1.5:LRA=7:print_format=json",
    "-f",
    "null",
    "-",
  ]);
  const measurements = [...firstPass.stderr.matchAll(/\{[\s\S]*?\}/g)]
    .map((match) => match[0])
    .find((block) => block.includes("input_i"));
  if (!measurements) throw new Error("无法测量旁白响度。");
  const normalized = JSON.parse(measurements) as Record<string, string>;
  const loudnorm = [
    "I=-16:TP=-1.5:LRA=7",
    `measured_I=${normalized.input_i}`,
    `measured_TP=${normalized.input_tp}`,
    `measured_LRA=${normalized.input_lra}`,
    `measured_thresh=${normalized.input_thresh}`,
    `offset=${normalized.target_offset}`,
    "linear=true",
    "print_format=summary",
  ].join(":");
  const filter = `highpass=f=65,loudnorm=${loudnorm}`;
  await execFileAsync("ffmpeg", [
    "-y",
    "-hide_banner",
    "-loglevel",
    "error",
    "-i",
    inputPath,
    "-af",
    filter,
    "-ar",
    "48000",
    "-ac",
    "2",
    "-c:a",
    "pcm_s16le",
    outputPath,
  ]);
}
