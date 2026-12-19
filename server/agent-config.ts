import fs from "node:fs";
import path from "node:path";
import {
  buildAgentModelCatalog,
  DEEPSEEK_BASE_URL,
  inferAgentProvider,
  normalizeAgentModelList,
  normalizeDeepSeekModel,
  normalizeAgentProvider,
  type AgentModelOption,
  type AgentProviderId,
} from "../src/agent/providers";
import { resolveAppDataDir } from "./app-data";

export type AgentProviderConfig = {
  provider: AgentProviderId;
  baseUrl: string;
  model: string;
  apiKey: string;
  models: AgentModelOption[];
  modelsSyncedAt: number | null;
};

export type PublicAgentConfig = {
  provider: AgentProviderId;
  baseUrl: string;
  model: string;
  hasApiKey: boolean;
  configured: boolean;
  models: AgentModelOption[];
  modelsSyncedAt: number | null;
};

export type AgentConfigInput = {
  provider?: unknown;
  baseUrl?: unknown;
  model?: unknown;
  apiKey?: unknown;
  clearApiKey?: unknown;
};

export function resolveAgentConfigFile(
  env: NodeJS.ProcessEnv = process.env,
) {
  if (env.FOCUSCODE_AGENT_CONFIG_FILE?.trim()) {
    return path.resolve(env.FOCUSCODE_AGENT_CONFIG_FILE.trim());
  }
  return path.join(resolveAppDataDir(env), "agent-config.json");
}

export function normalizeAgentBaseUrl(raw: unknown) {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new Error("请填写模型接口地址。");
  }
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("模型接口地址不是有效 URL。");
  }
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("模型接口只支持 HTTP 或 HTTPS。");
  }
  if (url.username || url.password) {
    throw new Error("模型接口地址不能包含用户名或密码。");
  }
  if (url.search || url.hash) {
    throw new Error("模型接口地址不能包含查询参数或锚点。");
  }
  return url.toString().replace(/\/+$/, "");
}

export function normalizeAgentModel(raw: unknown) {
  if (typeof raw !== "string" || !raw.trim()) {
    throw new Error("请填写模型名称。");
  }
  const model = raw.trim();
  if (model.length > 200) throw new Error("模型名称过长。");
  return model;
}

export function readAgentProviderConfig(
  configFile = resolveAgentConfigFile(),
): AgentProviderConfig | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(fs.readFileSync(configFile, "utf8")) as unknown;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw new Error("读取教练模型配置失败。");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("教练模型配置格式无效。");
  }
  const value = parsed as Record<string, unknown>;
  try {
    const provider = normalizeAgentProvider(
      value.provider,
      inferAgentProvider(
        typeof value.baseUrl === "string" ? value.baseUrl : "",
      ),
    );
    const baseUrl =
      provider === "deepseek"
        ? DEEPSEEK_BASE_URL
        : normalizeAgentBaseUrl(value.baseUrl);
    const model =
      provider === "deepseek"
        ? normalizeDeepSeekModel(value.model)
        : normalizeAgentModel(value.model);
    const apiKey =
      typeof value.apiKey === "string" ? value.apiKey.trim() : "";
    const models = normalizeAgentModelList(value.models, provider);
    const modelsSyncedAt =
      typeof value.modelsSyncedAt === "number" &&
      Number.isFinite(value.modelsSyncedAt) &&
      value.modelsSyncedAt > 0
        ? value.modelsSyncedAt
        : null;
    return { provider, baseUrl, model, apiKey, models, modelsSyncedAt };
  } catch {
    throw new Error("教练模型配置不完整，请重新保存。");
  }
}

export function publicAgentConfig(
  config: AgentProviderConfig | null,
): PublicAgentConfig {
  return {
    provider: config?.provider ?? "deepseek",
    baseUrl: config?.baseUrl ?? "",
    model: config?.model ?? "",
    hasApiKey: Boolean(config?.apiKey),
    configured: Boolean(config?.apiKey && config.baseUrl && config.model),
    models: buildAgentModelCatalog(
      config?.provider ?? "deepseek",
      config?.models ?? [],
      config?.model ?? "",
    ),
    modelsSyncedAt: config?.modelsSyncedAt ?? null,
  };
}

function writeAgentConfigFile(
  config: AgentProviderConfig,
  configFile: string,
) {
  const directory = path.dirname(configFile);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  const temporary = path.join(
    directory,
    `.${path.basename(configFile)}.${process.pid}.tmp`,
  );
  fs.writeFileSync(
    temporary,
    JSON.stringify(
      {
        version: 3,
        provider: config.provider,
        baseUrl: config.baseUrl,
        model: config.model,
        apiKey: config.apiKey,
        models: config.models,
        modelsSyncedAt: config.modelsSyncedAt,
      },
      null,
      2,
    ),
    { encoding: "utf8", mode: 0o600 },
  );
  try {
    fs.renameSync(temporary, configFile);
  } catch (error) {
    if (process.platform === "win32") {
      fs.rmSync(configFile, { force: true });
      fs.renameSync(temporary, configFile);
    } else {
      fs.rmSync(temporary, { force: true });
      throw error;
    }
  }
  if (process.platform !== "win32") {
    try {
      fs.chmodSync(configFile, 0o600);
    } catch {
      // The containing directory may enforce stricter platform permissions.
    }
  }
}

export function saveAgentProviderConfig(
  input: AgentConfigInput,
  configFile = resolveAgentConfigFile(),
): PublicAgentConfig {
  const existing = readAgentProviderConfig(configFile);
  const provider = normalizeAgentProvider(
    input.provider,
    existing?.provider ?? "custom",
  );
  const baseUrl =
    provider === "deepseek"
      ? DEEPSEEK_BASE_URL
      : normalizeAgentBaseUrl(input.baseUrl);
  const model =
    provider === "deepseek"
      ? normalizeDeepSeekModel(input.model)
      : normalizeAgentModel(input.model);
  const clearApiKey = input.clearApiKey === true;
  const providerChanged = Boolean(existing && existing.provider !== provider);
  let apiKey = clearApiKey || providerChanged ? "" : existing?.apiKey ?? "";
  if (!clearApiKey && typeof input.apiKey === "string" && input.apiKey.trim()) {
    apiKey = input.apiKey.trim();
    if (apiKey.length > 4096) throw new Error("模型 API Key 过长。");
  }
  const keepCatalog = Boolean(existing && !providerChanged && !clearApiKey);
  const models = buildAgentModelCatalog(
    provider,
    keepCatalog ? existing?.models ?? [] : [],
    model,
  );
  const modelsSyncedAt = keepCatalog
    ? existing?.modelsSyncedAt ?? null
    : null;
  const saved: AgentProviderConfig = {
    provider,
    baseUrl,
    model,
    apiKey,
    models,
    modelsSyncedAt,
  };
  writeAgentConfigFile(saved, configFile);
  return publicAgentConfig(saved);
}

export function updateAgentModelCatalog(
  models: AgentModelOption[],
  syncedAt: number,
  configFile = resolveAgentConfigFile(),
): AgentProviderConfig {
  const existing = readAgentProviderConfig(configFile);
  if (!existing) throw new Error("尚未配置模型 Provider。");
  const updated: AgentProviderConfig = {
    ...existing,
    models: normalizeAgentModelList(models, existing.provider),
    modelsSyncedAt: syncedAt,
  };
  writeAgentConfigFile(updated, configFile);
  return updated;
}
