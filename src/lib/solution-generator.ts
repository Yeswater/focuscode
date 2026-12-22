import { runAgentTurn } from "../agent/runtime";
import { resolveAgentMaxOutputTokens } from "../agent/providers";
import { createAgentSession } from "../agent/store";
import type { AgentProblemSnapshot, AgentSurface } from "../agent/surface";
import { AGENT_TOOL_NAMES } from "../agent/tools";
import type { AgentSession, AgentStoredEvent } from "../agent/types";
import type {
  ArchivedSolutionAsset,
  ArchivedSolutionDiagram,
  ArchivedSolutionNote,
  Topic,
} from "../types";
import { getAgentConfig } from "./agent-config";
import {
  renderSolutionDiagramAssets,
  type DiagramExportFailure,
} from "./drawio-png";
import { leetcodeProblemId, nowcoderProblemId } from "./problem-identity";
import { replaceDiagramSection } from "./solution-document";

export type SolutionReferenceSection =
  | "approach"
  | "complexity"
  | "pitfalls"
  | "solution";

export type SolutionGenerationReference = Partial<
  Record<SolutionReferenceSection, string>
>;

export type SolutionGenerationContext = {
  topicId: string;
  title: string;
  difficulty?: string;
  pattern?: string;
  prompt: string;
  clarifyQuestions?: string[];
  starterCode?: string;
  code?: string;
  reference?: SolutionGenerationReference;
};

export type SolutionGenerationProgress =
  | { type: "reasoning-delta"; delta: string }
  | { type: "text-delta"; delta: string }
  | { type: "converting-diagrams" };

export type SolutionGenerationOptions = {
  signal?: AbortSignal;
  onProgress?: (progress: SolutionGenerationProgress) => void;
};

export type GeneratedSolution = {
  title: string;
  content: string;
  diagrams: ArchivedSolutionDiagram[];
  assets: ArchivedSolutionAsset[];
  failures: DiagramExportFailure[];
  sessionId: string;
};

export type SolutionGenerationOutcome = GeneratedSolution & {
  note: ArchivedSolutionNote;
};

export type SolutionGenerationHandler = (
  context: SolutionGenerationContext,
  options?: SolutionGenerationOptions,
) => Promise<SolutionGenerationOutcome>;

export type SolutionGenerationSource =
  | SolutionGenerationContext
  | (() => Promise<SolutionGenerationContext>);

const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
  ldquo: "“",
  rdquo: "”",
  lsquo: "‘",
  rsquo: "’",
  hellip: "…",
  mdash: "—",
  ndash: "–",
  times: "×",
  divide: "÷",
  le: "≤",
  ge: "≥",
  ne: "≠",
};

function decodeHtmlEntities(value: string) {
  return value.replace(
    /&(#x[0-9a-f]+|#\d+|[a-z][a-z0-9]+);/gi,
    (match, entity: string) => {
      if (entity.startsWith("#")) {
        const point =
          entity[1]?.toLowerCase() === "x"
            ? Number.parseInt(entity.slice(2), 16)
            : Number.parseInt(entity.slice(1), 10);
        if (!Number.isFinite(point)) return match;
        try {
          return String.fromCodePoint(point);
        } catch {
          return match;
        }
      }
      return NAMED_ENTITIES[entity.toLowerCase()] ?? match;
    },
  );
}

export function htmlToPlainText(raw: string) {
  if (!raw) return "";
  const withoutBlocks = raw
    .replace(/<script\b[\s\S]*?<\/script>/gi, "")
    .replace(/<style\b[\s\S]*?<\/style>/gi, "");
  const withBreaks = withoutBlocks
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<li\b[^>]*>/gi, "- ")
    .replace(
      /<\/(?:p|div|li|tr|h[1-6]|pre|blockquote|table|section)>/gi,
      "\n",
    )
    .replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(withBreaks)
    .replace(/[ \t]+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function solutionGenerationContextFromTopic(
  topic: Topic,
  code = "",
): SolutionGenerationContext {
  return {
    topicId: leetcodeProblemId(topic.slug ?? topic.id),
    title: topic.title,
    difficulty: topic.difficulty,
    pattern: topic.pattern,
    prompt: topic.prompt,
    clarifyQuestions: topic.clarifyQuestions,
    starterCode: topic.starterCode,
    code: code.trim() ? code : topic.starterCode,
    reference: {
      approach: [
        topic.approachTitle,
        ...topic.approachSteps,
        "口述表达：",
        ...topic.oralPitch,
      ].join("\n"),
      complexity: `时间复杂度：${topic.timeComplexity}\n空间复杂度：${topic.spaceComplexity}`,
      pitfalls: topic.pitfalls.join("\n"),
      solution: topic.canonicalSolution,
    },
  };
}

export function solutionGenerationContextFromLeetCode(input: {
  slug: string;
  title?: string;
  prompt?: string;
  hints?: string[];
  starterCode?: string;
  difficulty?: string;
  tags?: string[];
  code?: string;
  localTopic?: Topic;
}): SolutionGenerationContext {
  if (input.localTopic) {
    return solutionGenerationContextFromTopic(input.localTopic, input.code);
  }
  const hints = (input.hints ?? [])
    .map((hint) => hint.trim())
    .filter(Boolean);
  const prompt = [
    input.prompt?.trim(),
    hints.length > 0
      ? `提示：\n${hints
          .map((hint, index) => `${index + 1}. ${hint}`)
          .join("\n")}`
      : undefined,
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    topicId: leetcodeProblemId(input.slug),
    title: input.title?.trim() || input.slug,
    difficulty: input.difficulty,
    pattern:
      input.tags
        ?.map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 3)
        .join(" / ") || undefined,
    prompt,
    starterCode: input.starterCode,
    code: input.code,
  };
}

export function solutionGenerationContextFromNowCoder(input: {
  uuid: string;
  title?: string;
  statementHtml?: string;
  difficulty?: string;
  tags?: string[];
  starterCode?: string;
  samples?: Array<{
    index: string;
    input: string;
    output: string;
    note?: string;
  }>;
  code?: string;
}): SolutionGenerationContext {
  const statement = htmlToPlainText(input.statementHtml ?? "");
  const samples = (input.samples ?? [])
    .filter((sample) => sample.input || sample.output)
    .map((sample) => {
      const lines = [`输入：${sample.input}`, `输出：${sample.output}`];
      if (sample.note?.trim()) lines.push(`说明：${sample.note.trim()}`);
      return lines.join("\n");
    });
  const prompt = [
    statement,
    samples.length > 0 ? `样例：\n${samples.join("\n\n")}` : undefined,
  ]
    .filter(Boolean)
    .join("\n\n");
  return {
    topicId: nowcoderProblemId(input.uuid),
    title: input.title?.trim() || "牛客题目",
    difficulty: input.difficulty,
    pattern:
      input.tags
        ?.map((tag) => tag.trim())
        .filter(Boolean)
        .slice(0, 3)
        .join(" / ") || undefined,
    prompt,
    starterCode: input.starterCode,
    code: input.code,
  };
}

function buildSnapshot(context: SolutionGenerationContext): AgentProblemSnapshot {
  const hasReference = Boolean(
    context.reference &&
      Object.values(context.reference).some((value) =>
        Boolean(value?.trim()),
      ),
  );
  return {
    kind: "problem",
    platform: "local",
    topicId: context.topicId,
    title: context.title,
    difficulty: context.difficulty ?? "",
    pattern: context.pattern ?? "",
    prompt: context.prompt,
    clarifyQuestions: context.clarifyQuestions ?? [],
    starterCode: context.starterCode ?? "",
    code: context.code ?? context.starterCode ?? "",
    revision: 0,
    lastRun: null,
    capabilities: {
      localRun: false,
      applyEdit: false,
      referenceSolution: hasReference,
    },
  };
}

function buildSolutionPrompt(context: SolutionGenerationContext) {
  return [
    "请为当前题目生成一篇完整、可直接复习的 AI 题解，使用中文 Markdown 输出。",
    "要求：",
    "1. 先用几句话概述核心思路与关键观察，再分步骤讲清算法流程和关键不变量。",
    "2. 调用 draw_diagram 生成至少一张图解，优先画核心状态变化、指针移动或数据结构变化；一张图只讲清一个过程，图内文字简洁。",
    "3. 给出时间复杂度和空间复杂度，并列出 2-3 个易错点。",
    "4. 给出正确、完整的 Java 代码" +
      (context.starterCode ? "，保持当前题目的方法签名" : "") +
      "；当前已有代码仅作上下文参考，不要照搬其中的错误。",
    "5. 生成图解后，在正文最相关的段落之后单独一行插入占位符 `[[diagram:1]]`，按 draw_diagram 调用顺序从 1 开始编号；应用会自动替换为对应 PNG 图片。请让图片穿插在讲解流程中，不要集中放到文末，也不要贴 XML、base64 或 Markdown 图片链接。",
    "6. 直接输出最终题解，不要向用户提问。",
  ].join("\n");
}

export function extractGeneratedSolution(
  session: AgentSession,
  title = "AI 题解",
): Pick<GeneratedSolution, "title" | "content" | "diagrams" | "sessionId"> {
  const turn = [...session.events]
    .reverse()
    .find((event) => event.type === "turn");
  if (!turn || turn.type !== "turn" || turn.status !== "completed") {
    if (turn?.type === "turn" && turn.status === "cancelled") {
      throw new DOMException(turn.error || "已取消生成题解。", "AbortError");
    }
    if (turn?.type === "turn" && turn.status === "waiting") {
      throw new Error("模型要求补充信息，无法自动生成题解。");
    }
    throw new Error(
      (turn?.type === "turn" ? turn.error : undefined) ||
        "生成题解未完成，请重试。",
    );
  }
  const answer = [...session.events]
    .reverse()
    .find(
      (event): event is Extract<AgentStoredEvent, { type: "assistant" }> =>
        event.type === "assistant" &&
        !event.toolCalls?.length &&
        Boolean(event.content.trim()),
    );
  if (!answer) {
    throw new Error("模型没有返回可保存的题解内容，请重试。");
  }
  const diagrams = session.events.flatMap((event) =>
    event.type === "diagram"
      ? [{ title: event.title, xml: event.xml }]
      : [],
  );
  const cleanTitle = title.replace(/\s+/g, " ").trim() || "题目";
  return {
    title: `${cleanTitle} · AI 题解`,
    content: answer.content.trim(),
    diagrams,
    sessionId: session.id,
  };
}

export async function generateAiSolution(
  context: SolutionGenerationContext,
  options: SolutionGenerationOptions = {},
): Promise<GeneratedSolution> {
  if (!context.prompt.trim()) {
    throw new Error("没有读取到当前题目的题面，请稍后重试。");
  }
  if (options.signal?.aborted) {
    throw new DOMException("已取消生成题解。", "AbortError");
  }
  let config;
  try {
    config = await getAgentConfig();
  } catch (error) {
    throw new Error(
      `读取 Agent 模型配置失败：${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
  if (!config.configured) {
    throw new Error(
      "还没有配置 Agent 模型，请先在设置 → Agent 中填写 API Key 和模型。",
    );
  }
  if (options.signal?.aborted) {
    throw new DOMException("已取消生成题解。", "AbortError");
  }
  const snapshot = buildSnapshot(context);
  const surface: AgentSurface = {
    getProblem: () => snapshot,
    runSamples: async () => {
      throw new Error("生成题解时不会运行本地样例。");
    },
    getHistory: () => ({
      progress: null,
      recentSessions: [],
      needsReview: false,
      note: null,
    }),
    getReference: (section) => context.reference?.[section]?.trim() || null,
    applyProposal: () => ({
      status: "error",
      message: "生成题解时不会修改代码。",
    }),
    undoProposal: () => ({
      status: "error",
      message: "生成题解时不会修改代码。",
    }),
  };
  const baseSession = createAgentSession({
    scope: {
      kind: "topic",
      topicId: context.topicId,
      topicTitle: context.title,
    },
    model: config.model,
  });
  const session: AgentSession = {
    ...baseSession,
    title: `${context.title} · AI 题解`.slice(0, 120),
  };
  const controller = new AbortController();
  const abort = () => controller.abort();
  if (options.signal?.aborted) controller.abort();
  else options.signal?.addEventListener("abort", abort, { once: true });
  try {
    const modelOption = config.models.find(
      (model) => model.id === config.model,
    );
    const result = await runAgentTurn({
      session,
      userText: buildSolutionPrompt(context),
      surface,
      signal: controller.signal,
      disabledTools: [AGENT_TOOL_NAMES.askUser],
      maxSteps: 8,
      maxOutputTokens: resolveAgentMaxOutputTokens(modelOption),
      callbacks: {
        onReasoningDelta: (delta) =>
          options.onProgress?.({ type: "reasoning-delta", delta }),
        onTextDelta: (delta) =>
          options.onProgress?.({ type: "text-delta", delta }),
      },
    });
    if (controller.signal.aborted) {
      throw new DOMException("已取消生成题解。", "AbortError");
    }
    const extracted = extractGeneratedSolution(result, context.title);
    let assets: ArchivedSolutionAsset[] = [];
    let failures: DiagramExportFailure[] = [];
    if (extracted.diagrams.length > 0) {
      options.onProgress?.({ type: "converting-diagrams" });
      const rendered = await renderSolutionDiagramAssets(
        extracted.diagrams,
      );
      assets = rendered.assets;
      failures = rendered.failures;
    }
    if (controller.signal.aborted) {
      throw new DOMException("已取消生成题解。", "AbortError");
    }
    return {
      ...extracted,
      content:
        assets.length > 0
          ? replaceDiagramSection(extracted.content, assets)
          : extracted.content,
      assets,
      failures,
    };
  } finally {
    options.signal?.removeEventListener("abort", abort);
  }
}
