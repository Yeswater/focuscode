import { localProxyFetch } from "./local-proxy";
import { invokeNative, isTauriRuntime } from "./runtime";
import type { AgentProviderId } from "../agent/providers";

export type AgentConfigView = {
  provider: AgentProviderId;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  configured: boolean;
};

export type AgentConfigUpdate = {
  provider: AgentProviderId;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  clearApiKey?: boolean;
};

type ConfigPayload = AgentConfigView & {
  ok?: boolean;
  error?: string;
};

async function parseConfigResponse(response: Response) {
  let payload: ConfigPayload;
  try {
    payload = (await response.json()) as ConfigPayload;
  } catch {
    throw new Error("模型配置服务返回异常。");
  }
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.error ?? "读取模型配置失败。");
  }
  return {
    provider: payload.provider === "custom" ? "custom" : "deepseek",
    baseUrl: payload.baseUrl ?? "",
    model: payload.model ?? "",
    hasApiKey: Boolean(payload.hasApiKey),
    configured: Boolean(payload.configured),
  } satisfies AgentConfigView;
}

export async function getAgentConfig(): Promise<AgentConfigView> {
  if (isTauriRuntime()) {
    return invokeNative<AgentConfigView>("agent_get_config");
  }
  return parseConfigResponse(
    await localProxyFetch("/api/agent/config"),
  );
}

export async function saveAgentConfig(
  update: AgentConfigUpdate,
): Promise<AgentConfigView> {
  if (isTauriRuntime()) {
    return invokeNative<AgentConfigView>("agent_save_config", { input: update });
  }
  return parseConfigResponse(
    await localProxyFetch("/api/agent/config", {
      method: "PUT",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(update),
    }),
  );
}
