import type {
  AgentMessage,
  AgentModelEvent,
  AgentModelRequest,
  AgentToolCall,
} from "../src/agent/types";
import type { AgentProviderConfig } from "./agent-config";

type OpenAiToolAccumulator = {
  id: string;
  name: string;
  arguments: string;
};

function toOpenAiMessage(message: AgentMessage) {
  if (message.role === "tool") {
    return {
      role: "tool",
      content: message.content,
      tool_call_id: message.toolCallId,
    };
  }
  if (message.role === "assistant" && message.toolCalls?.length) {
    return {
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
  }
  return { role: message.role, content: message.content };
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

export function createOpenAiStreamDecoder(
  emit: (event: AgentModelEvent) => void,
) {
  const calls = new Map<number, OpenAiToolAccumulator>();
  let finishReason: string | null = null;
  let usage:
    | { inputTokens?: number; outputTokens?: number }
    | undefined;
  let finalized = false;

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
      finish();
      return;
    }
    let payload: Record<string, unknown>;
    try {
      payload = JSON.parse(data) as Record<string, unknown>;
    } catch {
      throw new Error("模型提供方返回了无法解析的流式数据。");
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
            tool_calls?: Array<{
              index?: unknown;
              id?: unknown;
              function?: { name?: unknown; arguments?: unknown };
            }>;
          };
          message?: {
            content?: unknown;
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

  return { consumeData, finish, isFinalized: () => finalized };
}

export async function streamOpenAiCompletion(
  request: AgentModelRequest,
  config: AgentProviderConfig,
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
      messages: request.messages.map(toOpenAiMessage),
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
