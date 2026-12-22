export type AgentProviderId = "deepseek" | "custom";

export const DEEPSEEK_BASE_URL = "https://api.deepseek.com";
export const DEEPSEEK_FLASH_MODEL = "deepseek-flash";
export const DEEPSEEK_PRO_MODEL = "deepseek-v4-pro";
export const DEEPSEEK_DEFAULT_MODEL = DEEPSEEK_FLASH_MODEL;
export const DEEPSEEK_CONSOLE_URL = "https://platform.deepseek.com/api_keys";
export const CUSTOM_PROVIDER_DEFAULT_BASE_URL = "https://api.openai.com/v1";
export const MAX_AGENT_MODELS = 200;
export const DEFAULT_AGENT_MAX_OUTPUT_TOKENS = 8_192;
export const MAX_AGENT_OUTPUT_TOKENS = 393_216;

export type AgentModelSource = "official" | "discovered" | "manual";

export type AgentModelOption = {
  id: string;
  name: string;
  contextWindow?: number;
  maxOutputTokens?: number;
  inputModalities?: string[];
  outputModalities?: string[];
  supportsVision?: boolean;
  supportsTools?: boolean;
  supportsReasoning?: boolean;
  effortLevels?: string[];
  defaultEffort?: string;
  source: AgentModelSource;
};

export const DEEPSEEK_MODELS: AgentModelOption[] = [
  {
    id: DEEPSEEK_FLASH_MODEL,
    name: "DeepSeek-V4.1-Flash",
    contextWindow: 1_048_576,
    maxOutputTokens: 393_216,
    inputModalities: ["text", "image"],
    outputModalities: ["text"],
    supportsVision: true,
    supportsTools: true,
    supportsReasoning: true,
    effortLevels: ["low", "high", "max"],
    defaultEffort: "high",
    source: "official",
  },
  {
    id: DEEPSEEK_PRO_MODEL,
    name: "DeepSeek-V4-Pro",
    contextWindow: 1_048_576,
    maxOutputTokens: 393_216,
    inputModalities: ["text"],
    outputModalities: ["text"],
    supportsVision: false,
    supportsTools: true,
    supportsReasoning: true,
    effortLevels: ["low", "high", "max"],
    defaultEffort: "high",
    source: "official",
  },
];

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function positiveInteger(value: unknown) {
  return typeof value === "number" && Number.isFinite(value) && value > 0
    ? Math.floor(value)
    : undefined;
}

function optionalBoolean(value: unknown) {
  return typeof value === "boolean" ? value : undefined;
}

function stringList(value: unknown): string[] | undefined {
  if (!Array.isArray(value)) return undefined;
  const list = [
    ...new Set(
      value
        .filter((item): item is string => typeof item === "string")
        .map((item) => item.trim())
        .filter(Boolean),
    ),
  ];
  return list.length ? list : undefined;
}

function deepSeekPreset(id: string) {
  return DEEPSEEK_MODELS.find((item) => item.id === id);
}

function manualModel(id: string): AgentModelOption {
  return {
    id,
    name: id,
    source: "manual",
  };
}

function cloneModel(model: AgentModelOption): AgentModelOption {
  return {
    ...model,
    ...(model.inputModalities
      ? { inputModalities: [...model.inputModalities] }
      : {}),
    ...(model.outputModalities
      ? { outputModalities: [...model.outputModalities] }
      : {}),
    ...(model.effortLevels ? { effortLevels: [...model.effortLevels] } : {}),
  };
}

function normalizeModelItem(
  raw: unknown,
  provider: AgentProviderId,
  stored: boolean,
): AgentModelOption | null {
  if (typeof raw === "string") {
    const id = raw.trim();
    if (!id) return null;
    const preset = provider === "deepseek" ? deepSeekPreset(id) : undefined;
    if (preset) return cloneModel(preset);
    return { ...manualModel(id), source: "discovered" };
  }
  if (!isRecord(raw)) return null;
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  if (!id || id.length > 200) return null;
  const preset = provider === "deepseek" ? deepSeekPreset(id) : undefined;
  const effort = isRecord(raw.effort) ? raw.effort : undefined;
  const modalities = isRecord(raw.modalities) ? raw.modalities : undefined;
  const capabilities = isRecord(raw.capabilities) ? raw.capabilities : undefined;
  const apiInputModalities = stringList(
    raw.input_modalities ?? raw.inputModalities ?? modalities?.input,
  );
  const inputModalities = apiInputModalities ?? preset?.inputModalities;
  const outputModalities =
    stringList(
      raw.output_modalities ??
        raw.outputModalities ??
        modalities?.output,
    ) ?? preset?.outputModalities;
  const apiEffortLevels = stringList(
    effort?.supported_levels ??
      effort?.supportedLevels ??
      raw.effort_levels ??
      raw.effortLevels ??
      raw.supported_effort_levels ??
      raw.supportedEffortLevels,
  );
  const effortLevels = apiEffortLevels ?? preset?.effortLevels;
  const defaultEffortRaw =
    effort?.default_level ??
    effort?.defaultLevel ??
    raw.default_effort ??
    raw.defaultEffort;
  const defaultEffort =
    typeof defaultEffortRaw === "string" && defaultEffortRaw.trim()
      ? defaultEffortRaw.trim()
      : preset?.defaultEffort;
  const storedSource = stored ? raw.source : undefined;
  const source: AgentModelSource =
    storedSource === "official" ||
    storedSource === "discovered" ||
    storedSource === "manual"
      ? storedSource
      : preset
        ? "official"
        : "discovered";
  const nameRaw = typeof raw.name === "string" ? raw.name.trim() : "";
  const name = nameRaw || preset?.name || id;
  const contextWindow =
    positiveInteger(
      raw.context_window ??
        raw.contextWindow ??
        raw.context_length ??
        raw.contextLength,
    ) ?? preset?.contextWindow;
  const maxOutputTokens =
    positiveInteger(
      raw.max_output_tokens ??
        raw.maxOutputTokens ??
        raw.max_tokens ??
        raw.maxTokens,
    ) ?? preset?.maxOutputTokens;
  const supportsVision =
    optionalBoolean(raw.supports_vision ?? raw.supportsVision) ??
    (apiInputModalities
      ? apiInputModalities.includes("image")
      : undefined) ??
    preset?.supportsVision;
  const supportsTools =
    optionalBoolean(
      raw.supports_tools ??
        raw.supportsTools ??
        capabilities?.tool_calls ??
        capabilities?.toolCalls,
    ) ?? preset?.supportsTools;
  const supportsReasoning =
    optionalBoolean(raw.supports_reasoning ?? raw.supportsReasoning) ??
    (apiEffortLevels ? apiEffortLevels.length > 0 : undefined) ??
    preset?.supportsReasoning;
  return {
    id,
    name,
    ...(contextWindow ? { contextWindow } : {}),
    ...(maxOutputTokens ? { maxOutputTokens } : {}),
    ...(inputModalities ? { inputModalities } : {}),
    ...(outputModalities ? { outputModalities } : {}),
    ...(supportsVision === undefined ? {} : { supportsVision }),
    ...(supportsTools === undefined ? {} : { supportsTools }),
    ...(supportsReasoning === undefined ? {} : { supportsReasoning }),
    ...(effortLevels ? { effortLevels } : {}),
    ...(defaultEffort ? { defaultEffort } : {}),
    source,
  };
}

function dedupeModels(models: Array<AgentModelOption | null>) {
  const seen = new Set<string>();
  const result: AgentModelOption[] = [];
  for (const model of models) {
    if (!model || seen.has(model.id)) continue;
    seen.add(model.id);
    result.push(model);
    if (result.length >= MAX_AGENT_MODELS) break;
  }
  return result;
}

export function normalizeAgentModelList(
  raw: unknown,
  provider: AgentProviderId,
): AgentModelOption[] {
  if (!Array.isArray(raw)) return [];
  return dedupeModels(
    raw.map((item) => normalizeModelItem(item, provider, true)),
  );
}

export function parseProviderModelsPayload(
  payload: unknown,
  provider: AgentProviderId,
): AgentModelOption[] {
  const items = Array.isArray(payload)
    ? payload
    : isRecord(payload) && Array.isArray(payload.data)
      ? payload.data
      : isRecord(payload) && Array.isArray(payload.models)
        ? payload.models
        : [];
  return dedupeModels(
    items.map((item) => normalizeModelItem(item, provider, false)),
  );
}

export function buildAgentModelCatalog(
  provider: AgentProviderId,
  models: unknown,
  currentModel?: string | null,
): AgentModelOption[] {
  let catalog = normalizeAgentModelList(models, provider);
  if (catalog.length === 0) {
    catalog =
      provider === "deepseek" ? DEEPSEEK_MODELS.map(cloneModel) : [];
  }
  const current = typeof currentModel === "string" ? currentModel.trim() : "";
  if (current && !catalog.some((item) => item.id === current)) {
    catalog.unshift(manualModel(current));
  }
  return catalog;
}

export function clampAgentMaxOutputTokens(value: number | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return DEFAULT_AGENT_MAX_OUTPUT_TOKENS;
  }
  return Math.max(64, Math.min(MAX_AGENT_OUTPUT_TOKENS, Math.floor(value)));
}

export function resolveAgentMaxOutputTokens(
  model: Pick<AgentModelOption, "maxOutputTokens"> | null | undefined,
) {
  return clampAgentMaxOutputTokens(model?.maxOutputTokens);
}

export function formatTokenCount(value: number | undefined): string | null {
  if (!value || !Number.isFinite(value) || value <= 0) return null;
  const compact = (amount: number) =>
    Number.isInteger(amount)
      ? String(amount)
      : String(Math.round(amount * 10) / 10);
  if (value % 1_048_576 === 0) return `${compact(value / 1_048_576)}M`;
  if (value % 1024 === 0) return `${compact(value / 1024)}K`;
  if (value >= 1_000_000) return `${compact(value / 1_000_000)}M`;
  if (value >= 1_000) return `${compact(value / 1_000)}K`;
  return String(Math.round(value));
}

export function agentModelSummary(model: AgentModelOption) {
  const parts: string[] = [];
  if (model.name && model.name !== model.id) parts.push(model.name);
  const context = formatTokenCount(model.contextWindow);
  if (context) parts.push(`${context} 上下文`);
  if (model.supportsVision === true) parts.push("图片识别");
  else if (model.supportsVision === false) parts.push("仅文本");
  if (model.supportsReasoning) parts.push("思考模式");
  if (model.supportsTools) parts.push("工具调用");
  if (parts.length === 0) {
    parts.push(
      model.source === "manual"
        ? "自定义模型"
        : model.source === "discovered"
          ? "未提供能力信息"
          : "模型",
    );
  }
  return parts.join(" · ");
}

export function agentModelCapabilityTags(model: AgentModelOption) {
  const tags: string[] = [];
  const context = formatTokenCount(model.contextWindow);
  if (context) tags.push(`${context} 上下文`);
  const maxOutput = formatTokenCount(model.maxOutputTokens);
  if (maxOutput) tags.push(`最大输出 ${maxOutput}`);
  if (model.supportsVision === true) tags.push("图片识别");
  else if (model.supportsVision === false) tags.push("仅文本");
  if (model.supportsReasoning) {
    tags.push(
      model.effortLevels?.length
        ? model.defaultEffort
          ? `思考模式 ${model.effortLevels.join("/")}（默认 ${model.defaultEffort}）`
          : `思考模式 ${model.effortLevels.join("/")}`
        : "思考模式",
    );
  }
  if (model.supportsTools) tags.push("工具调用");
  return tags;
}

export function normalizeDeepSeekModel(raw: unknown): string {
  const original = typeof raw === "string" ? raw.trim() : "";
  if (!original) return DEEPSEEK_DEFAULT_MODEL;
  switch (original.toLowerCase()) {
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
      return original;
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
