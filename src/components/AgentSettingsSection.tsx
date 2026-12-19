import { useEffect, useMemo, useState } from "react";
import {
  discoverAgentModels,
  getAgentConfig,
  saveAgentConfig,
  type AgentConfigView,
} from "../lib/agent-config";
import {
  CUSTOM_PROVIDER_DEFAULT_BASE_URL,
  DEEPSEEK_BASE_URL,
  DEEPSEEK_CONSOLE_URL,
  DEEPSEEK_DEFAULT_MODEL,
  DEEPSEEK_MODELS,
  agentModelCapabilityTags,
  agentModelSummary,
  agentProviderLabel,
  buildAgentModelCatalog,
  normalizeDeepSeekModel,
  type AgentModelOption,
  type AgentProviderId,
} from "../agent/providers";
import { CodexSelect } from "./CodexSelect";
import { Icon } from "./Icon";

type MessageTone = "success" | "warning" | "error";

function formatSyncTime(timestamp: number) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

function modelSelectDescription(model: AgentModelOption) {
  const summary = agentModelSummary(model);
  return summary === "未提供能力信息"
    ? "接口未返回该模型的上下文与模态信息"
    : summary;
}

export function AgentSettingsSection() {
  const [view, setView] = useState<AgentConfigView | null>(null);
  const [provider, setProvider] = useState<AgentProviderId>("deepseek");
  const [baseUrl, setBaseUrl] = useState(CUSTOM_PROVIDER_DEFAULT_BASE_URL);
  const [model, setModel] = useState(DEEPSEEK_DEFAULT_MODEL);
  const [customManual, setCustomManual] = useState(false);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<MessageTone>("success");

  function applyView(next: AgentConfigView) {
    setView(next);
    setProvider(next.provider);
    if (next.provider === "deepseek") {
      setBaseUrl(DEEPSEEK_BASE_URL);
      setModel(normalizeDeepSeekModel(next.model));
      setCustomManual(false);
      return;
    }
    const discovered = next.models.filter((item) => item.source !== "manual");
    const nextModel = next.model || discovered[0]?.id || "";
    setBaseUrl(next.baseUrl || CUSTOM_PROVIDER_DEFAULT_BASE_URL);
    setModel(nextModel);
    setCustomManual(
      Boolean(nextModel) &&
        !discovered.some((item) => item.id === nextModel),
    );
  }

  useEffect(() => {
    let cancelled = false;
    void getAgentConfig()
      .then((next) => {
        if (cancelled) return;
        applyView(next);
      })
      .catch((error) => {
        if (cancelled) return;
        setMessageTone("error");
        setMessage(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!view?.hasApiKey || view.modelsSyncedAt !== null) return;
    let cancelled = false;
    void discoverAgentModels()
      .then((next) => {
        if (cancelled) return;
        applyView(next);
        window.dispatchEvent(new Event("focuscode:agent-config-changed"));
      })
      .catch(() => {
        // Keep the built-in DeepSeek catalog or the saved custom model.
      });
    return () => {
      cancelled = true;
    };
  }, [view?.hasApiKey, view?.modelsSyncedAt, view?.provider]);

  function chooseProvider(next: AgentProviderId) {
    if (busy || next === provider) return;
    setProvider(next);
    setApiKey("");
    setMessage(null);
    if (next === "deepseek") {
      setBaseUrl(DEEPSEEK_BASE_URL);
      setModel(DEEPSEEK_DEFAULT_MODEL);
      setCustomManual(false);
      return;
    }
    const savedCustom = view?.provider === "custom" ? view : null;
    const nextModel = savedCustom?.model || "";
    setBaseUrl(savedCustom?.baseUrl || CUSTOM_PROVIDER_DEFAULT_BASE_URL);
    setModel(nextModel);
    setCustomManual(
      Boolean(nextModel) &&
        !(savedCustom?.models ?? []).some(
          (item) => item.id === nextModel && item.source !== "manual",
        ),
    );
  }

  async function refreshModels() {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const next = await discoverAgentModels();
      applyView(next);
      window.dispatchEvent(new Event("focuscode:agent-config-changed"));
      const count = next.models.filter(
        (item) => item.source !== "manual",
      ).length;
      setMessageTone("success");
      setMessage(`已从模型接口同步 ${count} 个模型。`);
    } catch (error) {
      setMessageTone("error");
      setMessage(
        `获取模型列表失败：${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    } finally {
      setBusy(false);
    }
  }

  async function save(clearApiKey = false) {
    setBusy(true);
    setMessage(null);
    try {
      const selectedModel =
        provider === "deepseek"
          ? normalizeDeepSeekModel(model)
          : model.trim();
      if (!selectedModel) throw new Error("请选择或填写模型名称。");
      const next = await saveAgentConfig({
        provider,
        baseUrl: provider === "deepseek" ? DEEPSEEK_BASE_URL : baseUrl,
        model: selectedModel,
        apiKey: clearApiKey ? undefined : apiKey.trim() || undefined,
        clearApiKey,
      });
      let finalView = next;
      let syncError: string | null = null;
      if (!clearApiKey && next.hasApiKey) {
        try {
          finalView = await discoverAgentModels();
        } catch (error) {
          syncError = error instanceof Error ? error.message : String(error);
        }
      }
      applyView(finalView);
      setApiKey("");
      window.dispatchEvent(new Event("focuscode:agent-config-changed"));
      if (clearApiKey) {
        setMessageTone("success");
        setMessage("已清除模型 API Key。");
      } else if (syncError) {
        setMessageTone("warning");
        setMessage(
          `配置已保存，但自动获取模型列表失败：${syncError} 已保留当前可用模型，可稍后点击“刷新模型列表”。`,
        );
      } else {
        const count = finalView.models.filter(
          (item) => item.source !== "manual",
        ).length;
        setMessageTone("success");
        setMessage(`已保存，并自动添加 ${count} 个模型。`);
      }
    } catch (error) {
      setMessageTone("error");
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  const providerChanged = Boolean(view && view.provider !== provider);
  const hasSavedKeyForProvider = Boolean(view?.hasApiKey && !providerChanged);
  const canSave =
    !busy &&
    (hasSavedKeyForProvider || apiKey.trim().length > 0) &&
    (provider === "deepseek" || model.trim().length > 0);
  const deepseekModel = normalizeDeepSeekModel(model);
  const availableModels = useMemo(() => {
    if (view && view.provider === provider) return view.models;
    if (provider === "deepseek") {
      return buildAgentModelCatalog(
        "deepseek",
        DEEPSEEK_MODELS,
        deepseekModel,
      );
    }
    return buildAgentModelCatalog("custom", [], model);
  }, [deepseekModel, model, provider, view]);
  const discoveredModels = useMemo(
    () => availableModels.filter((item) => item.source !== "manual"),
    [availableModels],
  );
  const selectedModel =
    availableModels.find(
      (item) =>
        item.id ===
        (provider === "deepseek" ? deepseekModel : model.trim()),
    ) ?? null;

  const deepseekOptions = availableModels.map((item) => ({
    value: item.id,
    label: item.id,
    description: modelSelectDescription(item),
  }));
  const customOptions = [
    ...discoveredModels.map((item) => ({
      value: item.id,
      label: item.id,
      description: modelSelectDescription(item),
    })),
    {
      value: "__manual__",
      label: "手动输入模型名称",
      description: "用于 /models 未返回的自定义模型",
    },
  ];

  return (
    <section className="settings-agent" aria-label="Agent 模型">
      <div className="settings-agent-head">
        <div>
          <strong>模型 Provider</strong>
          <small>
            DeepSeek 只需填写 API Key，保存后自动通过官方 /models
            获取全部模型与上下文、图片识别等能力；Key 只保存在本机凭据文件或本机代理。
          </small>
        </div>
        <span
          className={`settings-agent-state ${
            view?.configured ? "is-ready" : ""
          }`}
        >
          {view?.configured
            ? `已配置 · ${agentProviderLabel(view.provider)}`
            : "未配置"}
        </span>
      </div>

      <div
        className="settings-provider-options"
        role="radiogroup"
        aria-label="模型 Provider"
      >
        <button
          type="button"
          role="radio"
          aria-checked={provider === "deepseek"}
          className={provider === "deepseek" ? "is-selected" : ""}
          disabled={busy}
          onClick={() => chooseProvider("deepseek")}
        >
          <span className="settings-provider-name">
            DeepSeek <em>推荐</em>
          </span>
          <small>官方接口 · 自动发现全部模型与能力 · 只需 API Key</small>
        </button>
        <button
          type="button"
          role="radio"
          aria-checked={provider === "custom"}
          className={provider === "custom" ? "is-selected" : ""}
          disabled={busy}
          onClick={() => chooseProvider("custom")}
        >
          <span className="settings-provider-name">OpenAI 兼容</span>
          <small>自定义接口地址 · 自动读取 /models 列表</small>
        </button>
      </div>

      {provider === "deepseek" ? (
        <div className="settings-agent-fields is-deepseek">
          <label className="settings-agent-key">
            <span>DeepSeek API Key</span>
            <input
              name="focuscode-agent-secret"
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={
                hasSavedKeyForProvider
                  ? "已保存，留空保持不变"
                  : "输入 DeepSeek API Key"
              }
              autoComplete="new-password"
              spellCheck={false}
            />
          </label>
          <label>
            <span>模型</span>
            <CodexSelect
              id="focuscode-agent-model"
              value={deepseekModel}
              options={deepseekOptions}
              onChange={setModel}
              disabled={busy}
              searchable={deepseekOptions.length > 8}
              ariaLabel="DeepSeek 模型"
            />
          </label>
          {selectedModel && (
            <div className="settings-agent-model-meta">
              <strong>{selectedModel.name}</strong>
              <div className="settings-agent-capabilities">
                {agentModelCapabilityTags(selectedModel).map((tag) => (
                  <span key={tag}>{tag}</span>
                ))}
              </div>
            </div>
          )}
          <div className="settings-agent-endpoint">
            <span>接口地址</span>
            <code>{DEEPSEEK_BASE_URL}</code>
            <a
              href={DEEPSEEK_CONSOLE_URL}
              target="_blank"
              rel="noreferrer"
            >
              获取 API Key
              <Icon name="external" size={12} />
            </a>
          </div>
        </div>
      ) : (
        <div className="settings-agent-fields">
          <label>
            <span>接口地址</span>
            <input
              name="focuscode-agent-endpoint"
              type="url"
              value={baseUrl}
              onChange={(event) => setBaseUrl(event.target.value)}
              placeholder="https://api.openai.com/v1"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
          <label>
            <span>模型</span>
            {discoveredModels.length > 0 ? (
              <CodexSelect
                id="focuscode-agent-model"
                value={customManual ? "__manual__" : model.trim()}
                options={customOptions}
                onChange={(value) => {
                  if (value === "__manual__") {
                    setCustomManual(true);
                    return;
                  }
                  setCustomManual(false);
                  setModel(value);
                }}
                disabled={busy}
                searchable={customOptions.length > 8}
                ariaLabel="自定义模型"
              />
            ) : (
              <input
                id="focuscode-agent-model"
                name="focuscode-agent-model"
                type="text"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder="支持工具调用的模型名称"
                autoComplete="off"
                spellCheck={false}
              />
            )}
          </label>
          {discoveredModels.length > 0 && customManual && (
            <label className="settings-agent-key">
              <span>模型名称</span>
              <input
                name="focuscode-agent-model-manual"
                type="text"
                value={model}
                onChange={(event) => setModel(event.target.value)}
                placeholder="输入自定义模型名称"
                autoComplete="off"
                spellCheck={false}
              />
            </label>
          )}
          <label className="settings-agent-key">
            <span>API Key</span>
            <input
              name="focuscode-agent-secret"
              type="password"
              value={apiKey}
              onChange={(event) => setApiKey(event.target.value)}
              placeholder={
                hasSavedKeyForProvider
                  ? "已保存，留空保持不变"
                  : "输入模型 API Key"
              }
              autoComplete="new-password"
              spellCheck={false}
            />
          </label>
          {selectedModel && (
            <div className="settings-agent-model-meta">
              <strong>{selectedModel.name}</strong>
              <div className="settings-agent-capabilities">
                {agentModelCapabilityTags(selectedModel).map((tag) => (
                  <span key={tag}>{tag}</span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="settings-agent-discovery">
        <span>
          {hasSavedKeyForProvider
            ? view?.modelsSyncedAt
              ? `模型目录已同步 · ${formatSyncTime(view.modelsSyncedAt)}`
              : "尚未同步模型目录，可点击右侧刷新。"
            : "保存 API Key 后会自动添加接口返回的全部模型。"}
        </span>
        {hasSavedKeyForProvider && (
          <button
            type="button"
            className="settings-agent-refresh"
            disabled={busy}
            onClick={() => void refreshModels()}
          >
            <Icon name="reset" size={12} />
            {busy ? "同步中..." : "刷新模型列表"}
          </button>
        )}
      </div>

      {providerChanged && (
        <p className="settings-agent-hint">
          已切换 Provider，需要填写新的 API Key 才能保存，旧 Key 不会被复用。
        </p>
      )}
      {message && (
        <p
          className={`settings-agent-message is-${messageTone}`}
          role="status"
        >
          {message}
        </p>
      )}
      <div className="settings-agent-actions">
        <button
          className="button primary-button"
          type="button"
          disabled={!canSave}
          onClick={() => void save(false)}
        >
          {busy ? "正在同步..." : "保存模型配置"}
        </button>
        {hasSavedKeyForProvider && (
          <button
            className="button secondary-button"
            type="button"
            disabled={busy}
            onClick={() => void save(true)}
          >
            清除 API Key
          </button>
        )}
      </div>
    </section>
  );
}
