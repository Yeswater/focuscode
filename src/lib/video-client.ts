import type { AppSnapshot, Topic, VideoAsset } from "../types";
import {
  createLesson,
  type LessonBeat,
  type LessonScene,
} from "../../server/video-lesson";
import {
  convertLocalFileToUrl,
  invokeNative,
  isTauriRuntime,
} from "./runtime";
import { localProxyFetch } from "./local-proxy";

const PROXY_BASE = "http://127.0.0.1:8787";
const PANEL_UNITS = 32;

function displayUnits(text: string) {
  let units = 0;
  for (const ch of text) units += ch.charCodeAt(0) < 128 ? 1 : 2;
  return units;
}

function clipUnits(text: string, maxUnits: number) {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (displayUnits(normalized) <= maxUnits) return normalized;
  let result = "";
  let units = 0;
  for (const ch of normalized) {
    const width = ch.charCodeAt(0) < 128 ? 1 : 2;
    if (units + width > maxUnits - 2) break;
    result += ch;
    units += width;
  }
  return `${result.trimEnd()}…`;
}

function buildPanel(scene: LessonScene, beat: LessonBeat) {
  const visual = scene.visual;
  const compact = visual.kind === "code";
  const lines: string[] = [];
  const maxLines = 7;
  const clipBudget = compact ? 48 : PANEL_UNITS;
  let usedLines = 0;
  const push = (line: string, allowWrap = false) => {
    const normalized = line.replace(/\s+/g, " ").trim();
    if (!normalized || usedLines >= maxLines) return;
    const text = allowWrap ? normalized : clipUnits(normalized, clipBudget);
    const needed = Math.max(
      1,
      Math.ceil(displayUnits(text) / (compact ? 48 : PANEL_UNITS)),
    );
    if (usedLines + needed > maxLines) return;
    lines.push(text);
    usedLines += needed;
  };
  const pick = <T,>(items: T[], step: number): T =>
    items[Math.max(0, Math.min(step, items.length - 1))];

  switch (visual.kind) {
    case "array": {
      const state = pick(visual.states, beat.visualStep);
      const active = state.active ?? 0;
      const start = Math.max(0, Math.min(active - 2, visual.values.length - 5));
      const shown = visual.values.slice(start, start + 5);
      const values = shown.map((value, index) =>
        start + index === state.active ? `[${value}]` : String(value),
      );
      push(
        `数组：${start > 0 ? "… " : ""}${values.join(" · ")}${start + 5 < visual.values.length ? " …" : ""}`,
      );
      for (const pointer of state.pointers ?? []) {
        push(`指针 ${pointer.name} → 下标 ${pointer.index}`);
      }
      for (const chip of state.chips ?? []) push(`${chip.label}：${chip.value}`);
      for (const range of state.ranges ?? []) {
        push(`${range.label ?? "区间"}：${range.start} → ${range.end}`);
      }
      if (state.result) push(`结论：${state.result}`, true);
      return { panelTitle: "状态推演", panelLines: lines, compact };
    }
    case "sequence": {
      const state = pick(visual.states, beat.visualStep);
      const items = visual.items.map((item, index) =>
        state.active === index ? `[${item}]` : item,
      );
      push(`序列：${items.join(" → ")}`);
      if (state.marked?.length) push(`已标记：${state.marked.join("、")}`);
      if (state.stack?.length) {
        push(`${visual.stackLabel ?? "栈"}：${state.stack.join(" → ")}`);
      }
      if (state.path?.length) {
        push(`${visual.pathLabel ?? "路径"}：${state.path.join(" → ")}`);
      }
      if (state.used?.length) push(`已使用：${state.used.join("、")}`);
      if (state.output?.length) push(`输出：${state.output.join("、")}`);
      if (state.result) push(`结论：${state.result}`, true);
      return { panelTitle: "状态推演", panelLines: lines, compact };
    }
    case "intervals": {
      const state = pick(visual.states, beat.visualStep);
      push(
        `区间：${visual.intervals.map(([start, end]) => `[${start},${end}]`).join(" ")}`,
      );
      if (state.merged?.length) {
        push(
          `已合并：${state.merged.map(([start, end]) => `[${start},${end}]`).join(" ")}`,
        );
      }
      if (state.result) push(`结论：${state.result}`, true);
      return { panelTitle: "区间推演", panelLines: lines, compact };
    }
    case "tree": {
      const state = pick(visual.states, beat.visualStep);
      for (const [index, level] of visual.levels.entries()) {
        push(`第 ${index} 层：${level.join(" · ")}`);
      }
      if (state.queue?.length) push(`队列：${state.queue.join(" → ")}`);
      if (state.processed?.length) push(`已处理：${state.processed.join("、")}`);
      if (state.result) push(`结论：${state.result}`, true);
      return { panelTitle: "层次推演", panelLines: lines, compact };
    }
    case "linked": {
      const state = pick(visual.states, beat.visualStep);
      push(`节点：${visual.values.join(" → ")}`);
      push(`已反转：${state.reversed} 个节点`);
      if (state.previous != null) {
        push(`prev → ${visual.values[state.previous] ?? state.previous}`);
      }
      if (state.current != null) {
        push(`cur → ${visual.values[state.current] ?? state.current}`);
      }
      if (state.next != null) {
        push(`next → ${visual.values[state.next] ?? state.next}`);
      }
      if (state.result) push(`结论：${state.result}`, true);
      return { panelTitle: "指针推演", panelLines: lines, compact };
    }
    case "concept": {
      visual.items.forEach((item, index) => {
        push(
          `${index === beat.visualStep ? "●" : "○"} ${item.label}：${item.title}`,
          true,
        );
      });
      const current = pick(visual.items, beat.visualStep);
      if (current?.detail) push(`要点：${current.detail}`, true);
      return { panelTitle: "三个抓手", panelLines: lines, compact };
    }
    case "code": {
      const step = Math.max(
        0,
        Math.min(beat.visualStep, visual.focusRanges.length - 1),
      );
      const range = visual.focusRanges[step] ?? [0, visual.lines.length - 1];
      const [start, end] = range;
      for (let index = start; index <= end && usedLines < maxLines; index++) {
        const line = visual.lines[index]?.trim();
        if (line) push(line);
      }
      return {
        panelTitle: `Java 片段 · 第 ${step + 1} 段`,
        panelLines: lines,
        compact,
      };
    }
    case "checklist": {
      visual.items.slice(0, 5).forEach((item, index) => {
        push(`${index + 1}. ${item}`, true);
      });
      return { panelTitle: "写前检查清单", panelLines: lines, compact };
    }
    case "recap": {
      visual.items.slice(0, 5).forEach((item) => {
        push(`${item.label}：${item.value}`, true);
      });
      return { panelTitle: "30 秒复述卡", panelLines: lines, compact };
    }
  }
}

export function mediaVideoUrl(filename: string) {
  return `${PROXY_BASE}/media/videos/${encodeURIComponent(filename)}`;
}

export async function requestVideoRender(topic: Topic): Promise<VideoAsset> {
  if (isTauriRuntime()) {
    const lesson = createLesson(topic);
    const scenes = lesson.scenes.map((scene) => ({
      phase: scene.phase,
      title: scene.title,
      subtitle: scene.subtitle,
      beats: scene.beats.map((beat) => {
        const panel = buildPanel(scene, beat);
        return {
          spoken: beat.spoken,
          caption: beat.caption,
          aside: beat.aside,
          panelTitle: panel.panelTitle,
          panelLines: panel.panelLines,
          panelCompact: panel.compact,
        };
      }),
    }));
    return invokeNative<VideoAsset>("render_video", {
      topicId: topic.id,
      title: topic.title,
      pattern: topic.pattern,
      complexity: `${topic.timeComplexity} / ${topic.spaceComplexity}`,
      scenes,
    });
  }
  let response: Response;
  try {
    response = await localProxyFetch("/api/videos/render", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ topicId: topic.id }),
    });
  } catch {
    throw new Error(
      "本机代理未启动。请先运行 npm run proxy，再生成讲解视频；也可以配置 B 站 BV 号直接播放。",
    );
  }
  const payload = (await response.json()) as {
    ok?: boolean;
    video?: VideoAsset;
    error?: string;
  };
  if (!response.ok || payload.ok === false || !payload.video) {
    throw new Error(payload.error ?? "视频生成失败，请检查 ffmpeg 与本机代理日志。");
  }
  return payload.video;
}

export async function resolveVideoUrl(filename: string) {
  if (!isTauriRuntime()) return mediaVideoUrl(filename);
  const absolutePath = await invokeNative<string>("video_url", { filename });
  return convertLocalFileToUrl(absolutePath);
}

export function videoProviderLabel(video: VideoAsset) {
  if (video.audioProvider === "azure") return "Azure 神经语音";
  if (video.audioProvider === "openai") return "OpenAI 兼容神经语音";
  return "本机增强语音（未配置神经语音密钥）";
}

export type VideoSnapshot = AppSnapshot["videos"];
