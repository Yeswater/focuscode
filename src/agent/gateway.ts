import { localProxyFetch } from "../lib/local-proxy";
import { invokeNative, isTauriRuntime } from "../lib/runtime";
import type {
  AgentModelEvent,
  AgentModelRequest,
  AgentModelResult,
} from "./types";

type AgentModelCallbacks = {
  onTextDelta?: (delta: string) => void;
  onReasoningDelta?: (delta: string) => void;
};

function createResult(): AgentModelResult {
  return {
    content: "",
    toolCalls: [],
    finishReason: null,
  };
}

function applyModelEvent(
  result: AgentModelResult,
  event: AgentModelEvent,
  callbacks: AgentModelCallbacks,
) {
  switch (event.type) {
    case "text-delta":
      result.content += event.delta;
      callbacks.onTextDelta?.(event.delta);
      break;
    case "reasoning-delta":
      result.reasoning = (result.reasoning ?? "") + event.delta;
      callbacks.onReasoningDelta?.(event.delta);
      break;
    case "tool-call":
      result.toolCalls.push(event.call);
      break;
    case "usage":
      result.usage = {
        inputTokens: event.inputTokens,
        outputTokens: event.outputTokens,
      };
      break;
    case "done":
      result.finishReason = event.reason ?? null;
      break;
    case "error":
      throw new Error(event.message);
  }
}

async function streamViaLocalProxy(
  request: AgentModelRequest,
  callbacks: AgentModelCallbacks,
  signal?: AbortSignal,
) {
  const response = await localProxyFetch("/api/agent/complete", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(request),
    signal,
  });
  if (!response.ok) {
    let message = `模型请求失败（HTTP ${response.status}）`;
    try {
      const payload = (await response.json()) as { error?: unknown };
      if (typeof payload.error === "string") message = payload.error;
    } catch {
      // Keep the HTTP status when the proxy did not return JSON.
    }
    throw new Error(message);
  }
  if (!response.body) throw new Error("模型网关没有返回可读取的数据流。");

  const result = createResult();
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  const consumeLine = (line: string) => {
    const trimmed = line.trim();
    if (!trimmed) return;
    const event = JSON.parse(trimmed) as AgentModelEvent;
    applyModelEvent(result, event, callbacks);
  };
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const lines = buffer.split("\n");
    buffer = lines.pop() ?? "";
    for (const line of lines) consumeLine(line);
  }
  buffer += decoder.decode();
  if (buffer.trim()) consumeLine(buffer);
  return result;
}

async function streamViaTauri(
  request: AgentModelRequest,
  callbacks: AgentModelCallbacks,
  signal?: AbortSignal,
) {
  const { Channel } = await import("@tauri-apps/api/core");
  const result = createResult();
  let streamError: Error | null = null;
  const channel = new Channel<AgentModelEvent>();
  channel.onmessage = (event) => {
    try {
      applyModelEvent(result, event, callbacks);
    } catch (error) {
      streamError =
        error instanceof Error ? error : new Error(String(error));
    }
  };
  const cancel = () => {
    void invokeNative("agent_cancel", { requestId: request.requestId }).catch(
      () => undefined,
    );
  };
  signal?.addEventListener("abort", cancel, { once: true });
  try {
    await invokeNative("agent_complete", {
      requestId: request.requestId,
      request,
      onEvent: channel,
    });
  } finally {
    signal?.removeEventListener("abort", cancel);
  }
  if (streamError) throw streamError;
  if (signal?.aborted) throw new DOMException("Aborted", "AbortError");
  return result;
}

export function runAgentModelRequest(
  request: AgentModelRequest,
  callbacks: AgentModelCallbacks = {},
  signal?: AbortSignal,
) {
  return isTauriRuntime()
    ? streamViaTauri(request, callbacks, signal)
    : streamViaLocalProxy(request, callbacks, signal);
}
