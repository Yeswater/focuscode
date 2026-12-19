import { localProxyFetch } from "./local-proxy";
import { invokeNative, isTauriRuntime } from "./runtime";
import {
  buildAgentModelCatalog,
  type AgentModelOption,
  type AgentProviderId,
} from "../agent/providers";

export type AgentConfigView = {
  provider: AgentProviderId;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  configured: boolean;
  models: AgentModelOption[];
  modelsSyncedAt: number | null;
};

export type AgentConfigUpdate = {
  provider: AgentProviderId;
  baseUrl?: string;
  model?: string;
  apiKey?: string;
  clearApiKey?: boolean;
};

type ConfigPayload = Partial<AgentConfigView> & {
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
  const provider: AgentProviderId =
    payload.provider === "custom" ? "custom" : "deepseek";
  const model = typeof payload.model === "string" ? payload.model : "";
  const modelsSyncedAt =
    typeof payload.modelsSyncedAt === "number" &&
    Number.isFinite(payload.modelsSyncedAt) &&
    payload.modelsSyncedAt > 0
      ? payload.modelsSyncedAt
      : null;
  return {
    provider,
    baseUrl: typeof payload.baseUrl === "string" ? payload.baseUrl : "",
    model,
    hasApiKey: Boolean(payload.hasApiKey),
    configured: Boolean(payload.configured),
    models: buildAgentModelCatalog(provider, payload.models, model),
    modelsSyncedAt,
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

export async function discoverAgentModels(): Promise<AgentConfigView> {
  if (isTauriRuntime()) {
    return invokeNative<AgentConfigView>("agent_discover_models");
  }
  return parseConfigResponse(
    await localProxyFetch("/api/agent/models", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}",
    }),
  );
}
