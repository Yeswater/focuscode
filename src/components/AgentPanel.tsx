import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import {
  createAgentSession,
  deleteAgentSession,
  listAgentSessions,
  saveAgentSession,
} from "../agent/store";
import { runAgentTurn } from "../agent/runtime";
import type { AgentProblemSnapshot, AgentSurface } from "../agent/surface";
import { diffStats } from "../agent/diff";
import type {
  AgentCodeProposal,
  AgentProposalStatus,
  AgentSession,
  AgentSessionMode,
} from "../agent/types";
import {
  getAgentConfig,
  type AgentConfigView,
} from "../lib/agent-config";
import { agentProviderLabel } from "../agent/providers";
import { CodexSelect } from "./CodexSelect";
import { Icon } from "./Icon";

type AgentPanelProps = {
  contextTitle: string;
  surface: AgentSurface;
  collapsed: boolean;
  onToggleCollapsed: () => void;
  onOpenModelSettings: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
};

const problemQuickPrompts = [
  "给我一点思路",
  "检查未通过原因",
  "检查边界与复杂度",
];

const pageQuickPrompts = [
  "今天先做什么？",
  "安排 30 分钟复习",
  "这个阶段易忽略什么？",
];

function replaceSession(
  sessions: AgentSession[],
  saved: AgentSession,
): AgentSession[] {
  return [saved, ...sessions.filter((item) => item.id !== saved.id)].sort(
    (left, right) => right.updatedAt - left.updatedAt,
  );
}

function proposalStatusLabel(status: AgentProposalStatus) {
  switch (status) {
    case "pending":
      return "等待确认";
    case "applied":
      return "已应用";
    case "rejected":
      return "已忽略";
    case "conflicted":
      return "代码已变化";
    case "error":
      return "应用失败";
    case "undone":
      return "已撤销";
  }
}

function eventTime(timestamp: number) {
  return new Intl.DateTimeFormat("zh-CN", {
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

function proposalBelongsToTopic(
  proposal: AgentCodeProposal,
  currentContext: AgentProblemSnapshot,
  session: AgentSession | null,
) {
  if (currentContext.kind !== "problem") return false;
  const topicId =
    proposal.topicId ??
    (session?.scope.kind === "topic" ? session.scope.topicId : undefined);
  return topicId === currentContext.topicId;
}

export function AgentPanel({
  contextTitle,
  surface,
  collapsed,
  onToggleCollapsed,
  onOpenModelSettings,
  onOpenSettings,
  onOpenShortcuts,
}: AgentPanelProps) {
  const [config, setConfig] = useState<AgentConfigView | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<AgentSession[]>([]);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [modeDraft, setModeDraft] = useState<AgentSessionMode>("coach");
  const [draft, setDraft] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [busy, setBusy] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [proposalMessages, setProposalMessages] = useState<
    Record<string, string>
  >({});
  const controllerRef = useRef<AbortController | null>(null);
  const lastPromptRef = useRef("");

  const activeSession = useMemo(
    () => sessions.find((item) => item.id === activeSessionId) ?? null,
    [activeSessionId, sessions],
  );
  const mode = activeSession?.mode ?? modeDraft;

  useEffect(() => {
    let cancelled = false;
    void Promise.all([getAgentConfig(), listAgentSessions()])
      .then(([nextConfig, nextSessions]) => {
        if (cancelled) return;
        setConfig(nextConfig);
        setSessions(nextSessions);
        setActiveSessionId((current) => current ?? nextSessions[0]?.id ?? null);
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
      controllerRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    function refreshConfig() {
      void getAgentConfig()
        .then((nextConfig) => {
          if (!cancelled) {
            setConfig(nextConfig);
            setLoadError(null);
          }
        })
        .catch((error) => {
          if (!cancelled) {
            setLoadError(error instanceof Error ? error.message : String(error));
          }
        });
    }
    window.addEventListener("focuscode:agent-config-changed", refreshConfig);
    return () => {
      cancelled = true;
      window.removeEventListener(
        "focuscode:agent-config-changed",
        refreshConfig,
      );
    };
  }, []);

  function updateSession(saved: AgentSession) {
    setSessions((current) => replaceSession(current, saved));
    setActiveSessionId(saved.id);
  }

  async function changeMode(nextMode: AgentSessionMode) {
    if (busy) return;
    setModeDraft(nextMode);
    if (!activeSession) return;
    const next = { ...activeSession, mode: nextMode };
    try {
      updateSession(await saveAgentSession(next));
      setActionError(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    }
  }

  function startNewSession() {
    if (busy) return;
    setActiveSessionId(null);
    setModeDraft("coach");
    setDraft("");
    setActionError(null);
    setConfirmDelete(false);
  }

  async function removeCurrentSession() {
    if (!activeSession || busy) return;
    if (!confirmDelete) {
      setConfirmDelete(true);
      return;
    }
    try {
      await deleteAgentSession(activeSession.id);
      setSessions((current) =>
        current.filter((item) => item.id !== activeSession.id),
      );
      setActiveSessionId(null);
      setConfirmDelete(false);
      setActionError(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    }
  }

  async function submitPrompt(raw: string) {
    const text = raw.trim();
    if (!text || busy) return;
    if (!config?.configured) {
      setActionError("请先在设置中配置教练模型。");
      return;
    }
    const context = surface.getProblem();
    const base =
      (activeSession
        ? { ...activeSession, model: config.model }
        : null) ??
      createAgentSession({
        scope:
          context.kind === "problem"
            ? {
                kind: "topic",
                topicId: context.topicId,
                topicTitle: context.title,
              }
            : {
                kind: "page",
                pageId: context.topicId,
                pageTitle: context.title,
              },
        model: config.model,
        mode: modeDraft,
      });
    if (!activeSession) {
      updateSession(base);
    }
    lastPromptRef.current = text;
    setDraft("");
    setActionError(null);
    setStreamingText("");
    setBusy(true);
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      await runAgentTurn({
        session: base,
        userText: text,
        surface,
        mode: activeSession ? activeSession.mode : modeDraft,
        signal: controller.signal,
        callbacks: {
          onSession: updateSession,
          onTextDelta: (delta) =>
            setStreamingText((current) => current + delta),
          onStepStart: () => setStreamingText(""),
        },
      });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      controllerRef.current = null;
      setBusy(false);
      setStreamingText("");
    }
  }

  function stopTurn() {
    controllerRef.current?.abort();
  }

  async function updateProposal(
    proposalId: string,
    status: AgentProposalStatus,
    message?: string,
  ) {
    if (!activeSession) return;
    const next: AgentSession = {
      ...activeSession,
      proposals: activeSession.proposals.map((proposal) =>
        proposal.id === proposalId ? { ...proposal, status } : proposal,
      ),
    };
    try {
      updateSession(await saveAgentSession(next));
      if (message || status === "conflicted") {
        setProposalMessages((current) => ({
          ...current,
          [proposalId]: message ?? "当前代码已经变化，请重新生成提案。",
        }));
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    }
  }

  function applyProposal(proposal: AgentCodeProposal) {
    if (!canActOnProposal(proposal)) {
      setProposalMessages((current) => ({
        ...current,
        [proposal.id]: "请返回生成这份提案的原题后再应用。",
      }));
      return;
    }
    const result = surface.applyProposal(proposal);
    void updateProposal(
      proposal.id,
      result.status === "conflict" ? "conflicted" : result.status,
      result.message,
    );
  }

  function undoProposal(proposal: AgentCodeProposal) {
    if (!canActOnProposal(proposal)) {
      setProposalMessages((current) => ({
        ...current,
        [proposal.id]: "请返回生成这份提案的原题后再撤销。",
      }));
      return;
    }
    const result = surface.undoProposal(proposal);
    void updateProposal(
      proposal.id,
      result.status === "conflict" ? "conflicted" : result.status,
      result.message,
    );
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submitPrompt(draft);
    }
  }

  const ready = config?.configured === true;
  const currentContext = surface.getProblem();
  function canActOnProposal(proposal: AgentCodeProposal) {
    return proposalBelongsToTopic(proposal, currentContext, activeSession);
  }
  const quickPrompts =
    currentContext.kind === "problem"
      ? problemQuickPrompts
      : pageQuickPrompts;
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const toggleShortcut = isMac ? "⌃⌘B" : "Ctrl+Alt+B";
  const modelLabel = config?.configured
    ? `${agentProviderLabel(config.provider)} · ${config.model}`
    : "模型尚未配置";

  return (
    <div
      className={`agent-toolwindow ${
        collapsed ? "is-collapsed" : "is-expanded"
      }`}
    >
      {!collapsed && (
      <aside
        className="agent-drawer agent-sidebar"
        aria-label="AI 算法教练"
      >
        <header className="agent-drawer-head">
          <div className="agent-drawer-title">
            <strong>{contextTitle}</strong>
            <small>{modelLabel}</small>
          </div>
          <div className="agent-drawer-actions">
            <button
              type="button"
              className="agent-icon-button"
              onClick={startNewSession}
              disabled={busy}
              title="新对话"
              aria-label="新对话"
            >
              +
            </button>
          </div>
        </header>

        <div className="agent-toolbar">
          <div className="agent-mode-switch" role="group" aria-label="教练模式">
            <button
              type="button"
              className={mode === "coach" ? "is-active" : ""}
              disabled={busy}
              onClick={() => void changeMode("coach")}
            >
              教练
            </button>
            <button
              type="button"
              className={mode === "solution" ? "is-active" : ""}
              disabled={busy}
              onClick={() => void changeMode("solution")}
            >
              题解
            </button>
          </div>
          {sessions.length > 0 && (
            <div className="agent-session-controls">
              <CodexSelect
                compact
                className="agent-session-select"
                value={activeSessionId ?? ""}
                disabled={busy}
                options={[
                  { value: "", label: "新对话" },
                  ...sessions.map((session) => ({
                    value: session.id,
                    label: `${eventTime(session.updatedAt)} · ${
                      session.mode === "solution" ? "题解" : "教练"
                    }`,
                  })),
                ]}
                onChange={(next) => {
                  setActiveSessionId(next || null);
                  setConfirmDelete(false);
                }}
                ariaLabel="切换教练会话"
              />
              {activeSession && (
                <button
                  type="button"
                  className={`agent-delete-button ${
                    confirmDelete ? "is-confirming" : ""
                  }`}
                  disabled={busy}
                  onClick={() => void removeCurrentSession()}
                  aria-label={confirmDelete ? "确认删除会话" : "删除当前会话"}
                  title={confirmDelete ? "再次点击确认删除" : "删除当前会话"}
                >
                  {confirmDelete ? (
                    <span>确认</span>
                  ) : (
                    <Icon name="trash" size={14} />
                  )}
                </button>
              )}
            </div>
          )}
        </div>

        <div className="agent-messages" aria-live="polite">
          {loadError && <div className="agent-notice is-error">{loadError}</div>}
          {!loadError && config && !ready && (
            <section className="agent-setup-card">
              <Icon name="spark" size={20} />
              <strong>先连接一个模型</strong>
              <p>填写 DeepSeek API Key 即可开始，凭据只保存在本机。</p>
              <button
                type="button"
                className="button primary-button"
                onClick={onOpenModelSettings}
              >
                打开模型设置
              </button>
            </section>
          )}
          {(!activeSession || activeSession.events.length === 0) && ready && (
            <section className="agent-empty">
              <div className="agent-empty-mark">
                <Icon name="spark" size={20} />
              </div>
              <strong>从当前页面开始</strong>
              <p>
                {currentContext.kind === "problem"
                  ? "围绕当前题目给思路、查错或审阅代码。"
                  : "结合当前页面与学习记录回答问题。"}
              </p>
              <div className="agent-quick-prompts">
                {quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    onClick={() => void submitPrompt(prompt)}
                  >
                    {prompt}
                  </button>
                ))}
              </div>
            </section>
          )}
          {activeSession?.events.map((event) => {
            if (event.type === "user") {
              return (
                <div className="agent-message is-user" key={event.id}>
                  <div>{event.content}</div>
                  <small>{eventTime(event.at)}</small>
                </div>
              );
            }
            if (event.type === "assistant") {
              if (!event.content) return null;
              return (
                <div className="agent-message is-assistant" key={event.id}>
                  <div>{event.content}</div>
                  <small>{eventTime(event.at)}</small>
                </div>
              );
            }
            if (event.type === "tool") {
              if (event.name === "ask_user") return null;
              return (
                <details
                  className={`agent-tool-card ${event.isError ? "is-error" : ""}`}
                  key={event.id}
                >
                  <summary>
                    <span>{event.isError ? "工具失败" : "使用工具"}</span>
                    <code>{event.name}</code>
                  </summary>
                  <pre>{event.content}</pre>
                </details>
              );
            }
            if (event.type === "question") {
              return (
                <section className="agent-question-card" key={event.id}>
                  <span>需要你确认</span>
                  <strong>{event.question}</strong>
                  {event.options && event.options.length > 0 && (
                    <div>
                      {event.options.map((option) => (
                        <button
                          key={option}
                          type="button"
                          disabled={busy}
                          onClick={() => void submitPrompt(option)}
                        >
                          {option}
                        </button>
                      ))}
                    </div>
                  )}
                </section>
              );
            }
            if (event.type === "turn") {
              if (event.status === "failed") {
                return (
                  <div className="agent-turn-notice is-error" key={event.id}>
                    <span>{event.error ?? "本轮生成失败"}</span>
                    {lastPromptRef.current && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void submitPrompt(lastPromptRef.current)}
                      >
                        重试上一条
                      </button>
                    )}
                  </div>
                );
              }
              if (event.status === "cancelled") {
                return (
                  <div className="agent-turn-notice" key={event.id}>
                    已取消本轮
                  </div>
                );
              }
            }
            return null;
          })}

          {activeSession?.proposals.map((proposal) => {
            const stats = diffStats(proposal.diff);
            const visibleLines = proposal.diff.slice(0, 180);
            const canApply = canActOnProposal(proposal);
            return (
              <section className="agent-proposal" key={proposal.id}>
                <header>
                  <div>
                    <span className="eyebrow">代码修改提案</span>
                    <strong>{proposal.summary}</strong>
                  </div>
                  <span className={`agent-proposal-status is-${proposal.status}`}>
                    {proposalStatusLabel(proposal.status)}
                  </span>
                </header>
                <div className="agent-proposal-stats">
                  <span>基于代码版本 {proposal.baseRevision}</span>
                  <span className="is-add">+{stats.added}</span>
                  <span className="is-remove">−{stats.removed}</span>
                </div>
                <pre className="agent-diff">
                  {visibleLines.map((line, index) => (
                    <span className={`is-${line.kind}`} key={`${index}-${line.text}`}>
                      {line.kind === "add" ? "+" : line.kind === "remove" ? "−" : " "}{" "}
                      {line.text}
                    </span>
                  ))}
                </pre>
                {proposal.diff.length > visibleLines.length && (
                  <small className="agent-diff-note">
                    仅展示前 {visibleLines.length} 行差异
                  </small>
                )}
                {proposalMessages[proposal.id] && (
                  <p className="agent-proposal-message">
                    {proposalMessages[proposal.id]}
                  </p>
                )}
                {!canApply &&
                  (proposal.status === "pending" ||
                    proposal.status === "applied") && (
                    <p className="agent-proposal-message">
                      {proposal.status === "pending"
                        ? "这份提案属于另一道题，返回原题后才可以应用。"
                        : "这份修改属于另一道题，返回原题后才可以撤销。"}
                    </p>
                  )}
                <footer>
                  {proposal.status === "pending" && (
                    <>
                      <button
                        type="button"
                        className="button primary-button"
                        disabled={busy || !canApply}
                        onClick={() => applyProposal(proposal)}
                      >
                        {canApply ? "应用到编辑器" : "返回原题后应用"}
                      </button>
                      <button
                        type="button"
                        className="button secondary-button"
                        disabled={busy}
                        onClick={() =>
                          void updateProposal(proposal.id, "rejected")
                        }
                      >
                        忽略
                      </button>
                    </>
                  )}
                  {proposal.status === "applied" && (
                    <button
                      type="button"
                      className="button secondary-button"
                      disabled={busy || !canApply}
                      onClick={() => undoProposal(proposal)}
                    >
                      {canApply ? "撤销这次修改" : "返回原题后撤销"}
                    </button>
                  )}
                  {proposal.status === "conflicted" && (
                    <button
                      type="button"
                      className="button secondary-button"
                      disabled={busy || !canApply}
                      onClick={() =>
                        void submitPrompt("代码已经变化，请基于当前代码重新检查。")
                      }
                    >
                      {canApply ? "基于新代码重新检查" : "返回原题后重试"}
                    </button>
                  )}
                </footer>
              </section>
            );
          })}

          {busy && (
            <div className="agent-message is-assistant is-streaming">
              <div>{streamingText || "正在分析当前页面与训练上下文..."}</div>
              <button type="button" onClick={stopTurn}>
                停止生成
              </button>
            </div>
          )}
        </div>

        {actionError && (
          <div className="agent-inline-error" role="alert">
            {actionError}
          </div>
        )}

        <footer className="agent-composer">
          <textarea
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={handleComposerKeyDown}
            placeholder={
              ready
                ? currentContext.kind === "problem"
                  ? "描述你的思路，或让教练检查代码…"
                  : "输入问题，或选择上面的提示…"
                : "先配置模型"
            }
            disabled={!ready || busy}
            rows={3}
          />
          <div>
            <small>Enter 发送 · Shift+Enter 换行</small>
            <button
              type="button"
              className="button primary-button"
              disabled={!ready || busy || !draft.trim()}
              onClick={() => void submitPrompt(draft)}
            >
              发送
            </button>
          </div>
        </footer>
      </aside>
      )}
      <nav className="agent-rail" aria-label="右侧工具窗口">
        <div className="agent-rail-top">
          <button
            type="button"
            className={`agent-rail-button ${!collapsed ? "is-active" : ""}`}
            onClick={onToggleCollapsed}
            aria-label={collapsed ? "展开 AI 教练" : "收起 AI 教练"}
            aria-pressed={!collapsed}
            title={`${collapsed ? "展开" : "收起"} AI 教练 (${toggleShortcut})`}
          >
            <Icon name="spark" size={18} />
            {busy && <i className="agent-rail-busy" aria-hidden="true" />}
          </button>
        </div>
        <div className="agent-rail-bottom">
          <button
            type="button"
            className="agent-rail-button"
            onClick={onOpenShortcuts}
            aria-label="快捷键"
            title={`快捷键 (${isMac ? "⌘/" : "Ctrl+/"})`}
          >
            <Icon name="keyboard" size={17} />
          </button>
          <button
            type="button"
            className="agent-rail-button"
            onClick={onOpenSettings}
            aria-label="打开设置"
            title={`设置 (${isMac ? "⌘," : "Ctrl+,"})`}
          >
            <Icon name="settings" size={17} />
          </button>
        </div>
      </nav>
    </div>
  );
}
