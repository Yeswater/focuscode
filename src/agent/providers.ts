export type AgentProviderId = "deepseek" | "custom";

export const DEEPSEEK_BASE_URL = "https://api.deepseek.com";
export const DEEPSEEK_FLASH_MODEL = "deepseek-flash";
export const DEEPSEEK_PRO_MODEL = "deepseek-v4-pro";
export const DEEPSEEK_DEFAULT_MODEL = DEEPSEEK_FLASH_MODEL;
export const DEEPSEEK_CONSOLE_URL = "https://platform.deepseek.com/api_keys";
export const CUSTOM_PROVIDER_DEFAULT_BASE_URL = "https://api.openai.com/v1";

export const DEEPSEEK_MODELS = [
  {
    id: DEEPSEEK_FLASH_MODEL,
    label: "DeepSeek Flash",
    note: "快速响应 · 推荐",
  },
  {
    id: DEEPSEEK_PRO_MODEL,
    label: "DeepSeek Pro",
    note: "深度推理 · 复杂任务",
  },
] as const;

export function normalizeDeepSeekModel(raw: unknown): string {
  const model = typeof raw === "string" ? raw.trim().toLowerCase() : "";
  switch (model) {
    case DEEPSEEK_PRO_MODEL:
    case "deepseek-pro":
    case "deepseek-reasoner":
      return DEEPSEEK_PRO_MODEL;
    case DEEPSEEK_FLASH_MODEL:
    case "deepseek-v4-flash":
    case "deepseek-v4-flash-vision-exp":
    case "deepseek-chat":
      return DEEPSEEK_FLASH_MODEL;
    default:
      return DEEPSEEK_DEFAULT_MODEL;
  }
}

export function isAgentProviderId(value: unknown): value is AgentProviderId {
  return value === "deepseek" || value === "custom";
}

export function inferAgentProvider(baseUrl: string): AgentProviderId {
  try {
    const host = new URL(baseUrl).hostname.toLowerCase();
    return host === "api.deepseek.com" ? "deepseek" : "custom";
  } catch {
    return "custom";
  }
}

export function normalizeAgentProvider(
  value: unknown,
  fallback: AgentProviderId = "custom",
): AgentProviderId {
  if (value === undefined || value === null || value === "") return fallback;
  if (isAgentProviderId(value)) return value;
  throw new Error("不支持的模型 Provider。");
}

export function agentProviderLabel(provider: AgentProviderId) {
  return provider === "deepseek" ? "DeepSeek" : "OpenAI 兼容";
}
