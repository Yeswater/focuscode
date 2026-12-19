import { useEffect, useState } from "react";
import {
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
  agentProviderLabel,
  normalizeDeepSeekModel,
  type AgentProviderId,
} from "../agent/providers";
import { CodexSelect } from "./CodexSelect";
import { Icon } from "./Icon";

export function AgentSettingsSection() {
  const [view, setView] = useState<AgentConfigView | null>(null);
  const [provider, setProvider] = useState<AgentProviderId>("deepseek");
  const [baseUrl, setBaseUrl] = useState(CUSTOM_PROVIDER_DEFAULT_BASE_URL);
  const [model, setModel] = useState(DEEPSEEK_DEFAULT_MODEL);
  const [apiKey, setApiKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  function applyView(next: AgentConfigView) {
    setView(next);
    setProvider(next.provider);
    if (next.provider === "deepseek") {
      setBaseUrl(DEEPSEEK_BASE_URL);
      setModel(normalizeDeepSeekModel(next.model));
    } else {
      setBaseUrl(next.baseUrl || CUSTOM_PROVIDER_DEFAULT_BASE_URL);
      setModel(next.model);
    }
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
        setFailed(true);
        setMessage(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  function chooseProvider(next: AgentProviderId) {
    if (busy || next === provider) return;
    setProvider(next);
    setApiKey("");
    setMessage(null);
    setFailed(false);
    if (next === "deepseek") {
      setBaseUrl(DEEPSEEK_BASE_URL);
      setModel(DEEPSEEK_DEFAULT_MODEL);
      return;
    }
    const savedCustom = view?.provider === "custom" ? view : null;
    setBaseUrl(savedCustom?.baseUrl || CUSTOM_PROVIDER_DEFAULT_BASE_URL);
    setModel(savedCustom?.model || "");
  }

  async function save(clearApiKey = false) {
    setBusy(true);
    setMessage(null);
    setFailed(false);
    try {
      const next = await saveAgentConfig({
        provider,
        baseUrl: provider === "deepseek" ? DEEPSEEK_BASE_URL : baseUrl,
        model:
          provider === "deepseek" ? normalizeDeepSeekModel(model) : model,
        apiKey: clearApiKey ? undefined : apiKey.trim() || undefined,
        clearApiKey,
      });
      applyView(next);
      setApiKey("");
      window.dispatchEvent(new Event("focuscode:agent-config-changed"));
      setMessage(
        clearApiKey
          ? "已清除模型 API Key。"
          : next.configured
            ? `已保存：${agentProviderLabel(next.provider)} · ${next.model}`
            : "配置已保存，请填写对应的 API Key。",
      );
    } catch (error) {
      setFailed(true);
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setBusy(false);
    }
  }

  const providerChanged = Boolean(view && view.provider !== provider);
  const hasSavedKeyForProvider = Boolean(
    view?.hasApiKey && !providerChanged,
  );
  const canSave =
    !busy && (hasSavedKeyForProvider || apiKey.trim().length > 0);
  const deepseekModel = normalizeDeepSeekModel(model);

  return (
    <section className="settings-agent" aria-label="Agent 模型">
      <div className="settings-agent-head">
        <div>
          <strong>模型 Provider</strong>
          <small>
            DeepSeek 只需填写 API Key；Key 只保存在本机凭据文件或本机代理，不进入浏览器存储。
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
          <small>官方接口 · 默认 deepseek-flash · 只需 API Key</small>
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
          <small>自定义接口地址与模型名称</small>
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
              options={DEEPSEEK_MODELS.map((item) => ({
                value: item.id,
                label: item.label,
                description: `${item.id} · ${item.note}`,
              }))}
              onChange={setModel}
              disabled={busy}
              ariaLabel="DeepSeek 模型"
            />
          </label>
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
            <input
              name="focuscode-agent-model"
              type="text"
              value={model}
              onChange={(event) => setModel(event.target.value)}
              placeholder="支持工具调用的模型名称"
              autoComplete="off"
              spellCheck={false}
            />
          </label>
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
        </div>
      )}

      {providerChanged && (
        <p className="settings-agent-hint">
          已切换 Provider，需要填写新的 API Key 才能保存，旧 Key 不会被复用。
        </p>
      )}
      {message && (
        <p
          className={`settings-agent-message ${
            failed ? "is-error" : "is-success"
          }`}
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
          {busy ? "正在保存..." : "保存模型配置"}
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
