import type {
  AgentMessage,
  AgentModelEvent,
  AgentModelRequest,
  AgentToolCall,
} from "../src/agent/types";
import {
  parseProviderModelsPayload,
  type AgentModelOption,
} from "../src/agent/providers";
import type { AgentProviderConfig } from "./agent-config";

type OpenAiToolAccumulator = {
  id: string;
  name: string;
  arguments: string;
};

function toOpenAiMessage(message: AgentMessage, includeReasoning: boolean) {
  if (message.role === "tool") {
    return {
      role: "tool",
      content: message.content,
      tool_call_id: message.toolCallId,
    };
  }
  if (message.role === "assistant" && message.toolCalls?.length) {
    const payload: Record<string, unknown> = {
      role: "assistant",
      content: message.content || null,
      tool_calls: message.toolCalls.map((call) => ({
        id: call.id,
        type: "function",
        function: {
          name: call.name,
          arguments: call.arguments,
        },
      })),
    };
    if (includeReasoning || message.reasoning !== undefined) {
      payload.reasoning_content = message.reasoning ?? "";
    }
    return payload;
  }
  const payload: Record<string, unknown> = {
    role: message.role,
    content: message.content,
  };
  if (
    message.role === "assistant" &&
    (includeReasoning || message.reasoning !== undefined)
  ) {
    payload.reasoning_content = message.reasoning ?? "";
  }
  return payload;
}

function providerErrorMessage(raw: string, status: number) {
  try {
    const parsed = JSON.parse(raw) as {
      error?: { message?: unknown } | string;
      message?: unknown;
    };
    const message =
      typeof parsed.error === "string"
        ? parsed.error
        : parsed.error?.message ?? parsed.message;
    if (typeof message === "string" && message.trim()) {
      return message.trim().slice(0, 500);
    }
  } catch {
    // Fall back to a bounded raw response below.
  }
  const fallback = raw.trim().slice(0, 300);
  return fallback || `模型提供方返回 HTTP ${status}`;
}

export async function fetchProviderModels(
  config: Pick<AgentProviderConfig, "provider" | "baseUrl" | "apiKey">,
  signal?: AbortSignal,
): Promise<AgentModelOption[]> {
  let response: globalThis.Response;
  try {
    response = await fetch(`${config.baseUrl}/models`, {
      method: "GET",
      headers: {
        accept: "application/json",
        authorization: `Bearer ${config.apiKey}`,
      },
      signal: signal ?? AbortSignal.timeout(15_000),
    });
  } catch {
    throw new Error("连接模型提供方失败，无法获取模型列表。");
  }
  if (!response.ok) {
    const raw = await response.text().catch(() => "");
    if (response.status === 401 || response.status === 403) {
      throw new Error("API Key 无效或无权读取模型列表。");
    }
    throw new Error(providerErrorMessage(raw, response.status));
  }
  let payload: unknown;
  try {
    payload = (await response.json()) as unknown;
  } catch {
    throw new Error("模型提供方返回的模型列表不是有效 JSON。");
  }
  const models = parseProviderModelsPayload(payload, config.provider);
  if (models.length === 0) {
    throw new Error("模型提供方未返回任何可用模型。");
  }
  return models;
}

export function createOpenAiStreamDecoder(
  emit: (event: AgentModelEvent) => void,
) {
  const calls = new Map<number, OpenAiToolAccumulator>();
  let finishReason: string | null = null;
  let usage:
    | { inputTokens?: number; outputTokens?: number }
    | undefined;
  let finalized = false;
  let sawDoneMarker = false;

  function finish() {
    if (finalized) return;
    finalized = true;
    for (const [, item] of [...calls.entries()].sort(
      ([left], [right]) => left - right,
    )) {
      emit({
        type: "tool-call",
        call: {
          id: item.id || `call_${Date.now()}`,
          name: item.name,
          arguments: item.arguments || "{}",
        },
      });
    }
    if (usage) emit({ type: "usage", ...usage });
    emit({ type: "done", reason: finishReason ?? undefined });
  }

  function consumeData(raw: string) {
    const data = raw.trim();
    if (!data) return;
    if (data === "[DONE]") {
      sawDoneMarker = true;
      finish();
      return;
    }
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(data) as Record<string, unknown>;
    } catch {
      throw new Error("模型提供方返回了无法解析的流式数据。");
    }
    if (payload.error !== undefined && payload.error !== null) {
      throw new Error(providerErrorMessage(data, 200));
    }
    const rawUsage = payload.usage as
      | { prompt_tokens?: unknown; completion_tokens?: unknown }
      | undefined;
    if (rawUsage) {
      usage = {
        inputTokens:
          typeof rawUsage.prompt_tokens === "number"
            ? rawUsage.prompt_tokens
            : undefined,
        outputTokens:
          typeof rawUsage.completion_tokens === "number"
            ? rawUsage.completion_tokens
            : undefined,
      };
    }
    const choices = payload.choices as
      | Array<{
          delta?: {
            content?: unknown;
            reasoning_content?: unknown;
            reasoning?: unknown;
            tool_calls?: Array<{
              index?: unknown;
              id?: unknown;
              function?: { name?: unknown; arguments?: unknown };
            }>;
          };
          message?: {
            content?: unknown;
            reasoning_content?: unknown;
            reasoning?: unknown;
            tool_calls?: Array<{
              index?: unknown;
              id?: unknown;
              function?: { name?: unknown; arguments?: unknown };
            }>;
          };
          finish_reason?: unknown;
        }>
      | undefined;
    const choice = choices?.[0];
    if (!choice) return;
    if (typeof choice.finish_reason === "string") {
      finishReason = choice.finish_reason;
    }
    const delta = choice.delta ?? choice.message;
    if (!delta) return;
    const reasoning = delta.reasoning_content ?? delta.reasoning;
    if (typeof reasoning === "string" && reasoning) {
      emit({ type: "reasoning-delta", delta: reasoning });
    }
    if (typeof delta.content === "string" && delta.content) {
      emit({ type: "text-delta", delta: delta.content });
    }
    const streamedCalls = delta.tool_calls ?? [];
    streamedCalls.forEach((part, position) => {
      const index =
        typeof part.index === "number" ? part.index : position;
      const current = calls.get(index) ?? {
        id: "",
        name: "",
        arguments: "",
      };
      if (typeof part.id === "string") current.id += part.id;
      if (typeof part.function?.name === "string") {
        current.name += part.function.name;
      }
      if (typeof part.function?.arguments === "string") {
        current.arguments += part.function.arguments;
      }
      calls.set(index, current);
    });
  }

  return {
    consumeData,
    finish,
    isFinalized: () => finalized,
    hasCompletionSignal: () => sawDoneMarker || finishReason !== null,
  };
}

export async function streamOpenAiCompletion(
  request: AgentModelRequest,
  config: Pick<AgentProviderConfig, "provider" | "baseUrl" | "model" | "apiKey">,
  emit: (event: AgentModelEvent) => void,
  signal?: AbortSignal,
) {
  const tools = request.tools.map((tool) => ({
    type: "function",
    function: {
      name: tool.name,
      description: tool.description,
      parameters: tool.parameters,
    },
  }));
  const response = await fetch(`${config.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "text/event-stream",
      authorization: `Bearer ${config.apiKey}`,
    },
    body: JSON.stringify({
      model: config.model,
      messages: request.messages.map((message) =>
        toOpenAiMessage(message, config.provider === "deepseek"),
      ),
      tools: tools.length ? tools : undefined,
      tool_choice: tools.length ? "auto" : undefined,
      stream: true,
      max_tokens: request.maxOutputTokens,
    }),
    signal,
  });
  if (!response.ok) {
    const raw = await response.text();
    throw new Error(providerErrorMessage(raw, response.status));
  }
  if (!response.body) throw new Error("模型提供方未返回流式响应。");

  const decoder = createOpenAiStreamDecoder(emit);
  const reader = response.body.getReader();
  const textDecoder = new TextDecoder();
  let buffer = "";
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += textDecoder.decode(value, { stream: true }).replace(/\r\n/g, "\n");
    const blocks = buffer.split("\n\n");
    buffer = blocks.pop() ?? "";
    for (const block of blocks) {
      for (const line of block.split("\n")) {
        if (!line.startsWith("data:")) continue;
        decoder.consumeData(line.slice(5));
      }
    }
    if (decoder.isFinalized()) break;
  }
  buffer += textDecoder.decode();
  for (const line of buffer.split("\n")) {
    if (line.startsWith("data:")) decoder.consumeData(line.slice(5));
  }
  if (!decoder.isFinalized() && !decoder.hasCompletionSignal()) {
    throw new Error("模型数据流意外中断，请重试。");
  }
  decoder.finish();
}

export function parseToolCallArguments(call: AgentToolCall) {
  try {
    const value = JSON.parse(call.arguments) as unknown;
    return value && typeof value === "object" && !Array.isArray(value)
      ? (value as Record<string, unknown>)
      : {};
  } catch {
    return {};
  }
}
