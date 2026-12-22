import {
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import {
  AGENT_STORE_CHANGED_EVENT,
  createAgentSession,
  deleteAgentSession,
  listAgentSessions,
  listAgentWorkspaces,
  saveAgentSession,
  saveAgentWorkspaces,
} from "../agent/store";
import { runAgentTurn } from "../agent/runtime";
import type { AgentProblemSnapshot, AgentSurface } from "../agent/surface";
import { diffStats } from "../agent/diff";
import type {
  AgentCodeProposal,
  AgentProposalStatus,
  AgentSession,
  AgentStoredEvent,
  AgentWorkspace,
} from "../agent/types";
import {
  WORKSPACE_NAME_MAX_LENGTH,
  contextKeyForSnapshot,
  createCustomWorkspace,
  ensureContextWorkspace,
  foregroundSessionForWorkspace,
  mergeWorkspacesWithSessions,
  sanitizeWorkspaceName,
  scopeForSnapshot,
  sessionTitleFromPrompt,
  sessionsInWorkspace,
  sortSessionsForeground,
  sortWorkspacesForDisplay,
  workspaceIdForScope,
} from "../agent/workspaces";
import {
  discoverAgentModels,
  getAgentConfig,
  saveAgentConfig,
  type AgentConfigView,
} from "../lib/agent-config";
import {
  agentModelSummary,
  buildAgentModelCatalog,
  resolveAgentMaxOutputTokens,
  type AgentModelOption,
} from "../agent/providers";
import {
  booleanCodec,
  usePersistentValue,
} from "../lib/persistent-value";
import { renderSolutionDiagramAssets } from "../lib/drawio-png";
import { replaceDiagramSection } from "../lib/solution-document";
import type { ArchivedSolutionNoteInput } from "../types";
import { AgentMarkdown } from "./AgentMarkdown";
import { CodexSelect } from "./CodexSelect";
import { DrawioDiagram } from "./DrawioDiagram";
import { Icon, type IconName } from "./Icon";

type AgentPanelProps = {
  surface: AgentSurface;
  startInNewSession?: boolean;
  onOpenModelSettings: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  onArchiveNote?: (note: ArchivedSolutionNoteInput) => void;
};

type ArchiveDraft = {
  messageId: string;
  title: string;
  content: string;
  diagrams: Array<{ title: string; xml: string; include: boolean }>;
};

type WorkspaceModalState =
  | { type: "create" }
  | { type: "rename"; workspaceId: string }
  | { type: "delete"; workspaceId: string };

const COMPOSER_MAX_HEIGHT = 168;
const SIDEBAR_SETTING_KEY = "setting:focuscode.agent.sidebar";

function normalizeAgentSessions(sessions: AgentSession[]) {
  return sessions.map((session) => ({
    ...session,
    workspaceId: session.workspaceId ?? workspaceIdForScope(session.scope),
  }));
}

function sameStoreValue(left: unknown, right: unknown) {
  return JSON.stringify(left) === JSON.stringify(right);
}

const problemQuickPrompts = [
  "给我一点思路",
  "生成图文题解",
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

function sessionTimeLabel(timestamp: number) {
  const date = new Date(timestamp);
  const now = new Date();
  if (date.toDateString() === now.toDateString()) {
    return eventTime(timestamp);
  }
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
  }).format(timestamp);
}

function pageIconName(pageId: string): IconName {
  switch (pageId) {
    case "home":
      return "home";
    case "problems":
      return "book";
    case "workspace":
      return "practice";
    case "mock":
      return "mock";
    case "patterns":
      return "patterns";
    case "agent":
      return "spark";
    default:
      return "spark";
  }
}

function contextIconName(context: AgentProblemSnapshot): IconName {
  if (context.kind === "problem") return "code";
  const pageId = context.topicId.startsWith("page:")
    ? context.topicId.slice(5)
    : context.topicId;
  return pageIconName(pageId);
}

function workspaceIconName(workspace: AgentWorkspace): IconName {
  if (workspace.kind === "custom") return "folder";
  if (workspace.kind === "topic") return "code";
  const pageId = workspace.contextKey?.startsWith("page:")
    ? workspace.contextKey.slice(5)
    : workspace.contextKey ?? "";
  return pageIconName(pageId);
}

function turnDiagrams(
  events: AgentSession["events"],
  index: number,
): Array<{ title: string; xml: string }> {
  let start = index - 1;
  while (start >= 0 && events[start].type !== "user") start -= 1;
  let end = index + 1;
  while (end < events.length && events[end].type !== "user") end += 1;
  return events
    .slice(start + 1, end)
    .flatMap((item) =>
      item.type === "diagram" ? [{ title: item.title, xml: item.xml }] : [],
    );
}

type IndexedStoredEvent = {
  event: AgentStoredEvent;
  index: number;
};

type AgentEventGroup = {
  id: string;
  user: IndexedStoredEvent | null;
  items: IndexedStoredEvent[];
  turn: Extract<AgentStoredEvent, { type: "turn" }> | null;
  hasFinalAnswer: boolean;
  hasQuestion: boolean;
};

function groupAgentEvents(events: AgentStoredEvent[]): AgentEventGroup[] {
  const groups: AgentEventGroup[] = [];
  let current: AgentEventGroup | null = null;
  for (let index = 0; index < events.length; index += 1) {
    const event = events[index];
    if (event.type === "user") {
      current = {
        id: event.id,
        user: { event, index },
        items: [],
        turn: null,
        hasFinalAnswer: false,
        hasQuestion: false,
      };
      groups.push(current);
      continue;
    }
    if (!current) {
      current = {
        id: `preamble-${index}`,
        user: null,
        items: [],
        turn: null,
        hasFinalAnswer: false,
        hasQuestion: false,
      };
      groups.push(current);
    }
    current.items.push({ event, index });
    if (event.type === "turn") current.turn = event;
    if (event.type === "question") current.hasQuestion = true;
    if (
      event.type === "assistant" &&
      !event.toolCalls?.length &&
      event.content.trim()
    ) {
      current.hasFinalAnswer = true;
    }
  }
  return groups;
}

function isAssistantFinalAnswer(
  event: AgentStoredEvent,
): event is Extract<AgentStoredEvent, { type: "assistant" }> {
  return (
    event.type === "assistant" &&
    !event.toolCalls?.length &&
    Boolean(event.content.trim())
  );
}

function isProcessItem(event: AgentStoredEvent) {
  if (event.type === "assistant") {
    return Boolean(event.toolCalls?.length) || Boolean(event.reasoning?.trim());
  }
  if (event.type === "tool") {
    if (event.name === "ask_user") return false;
    if (event.name === "draw_diagram" && !event.isError) return false;
    return true;
  }
  return false;
}

function isVisibleOutsideProcess(event: AgentStoredEvent) {
  if (event.type === "assistant") return isAssistantFinalAnswer(event);
  return (
    event.type === "diagram" ||
    event.type === "question" ||
    event.type === "turn"
  );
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
  surface,
  startInNewSession = false,
  onOpenModelSettings,
  onOpenSettings,
  onOpenShortcuts,
  onArchiveNote,
}: AgentPanelProps) {
  const currentContext = surface.getProblem();
  const contextKey = contextKeyForSnapshot(currentContext);
  const contextTitle = currentContext.title;

  const [config, setConfig] = useState<AgentConfigView | null>(null);
  const [modelBusy, setModelBusy] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [sessions, setSessions] = useState<AgentSession[]>([]);
  const [workspaces, setWorkspaces] = useState<AgentWorkspace[]>([]);
  const [hydrated, setHydrated] = useState(false);
  const [activeWorkspaceId, setActiveWorkspaceId] = useState<string | null>(
    null,
  );
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [sidebarOpen, setSidebarOpen] = usePersistentValue(
    "learning",
    SIDEBAR_SETTING_KEY,
    true,
    booleanCodec(),
  );
  const [draft, setDraft] = useState("");
  const [streamingText, setStreamingText] = useState("");
  const [streamingReasoning, setStreamingReasoning] = useState("");
  const [openProcessGroups, setOpenProcessGroups] = useState<
    Record<string, boolean>
  >({});
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);
  const [proposalMessages, setProposalMessages] = useState<
    Record<string, string>
  >({});
  const [archiveDraft, setArchiveDraft] = useState<ArchiveDraft | null>(null);
  const [archiveBusy, setArchiveBusy] = useState(false);
  const [archiveError, setArchiveError] = useState<string | null>(null);
  const [archivedMessageIds, setArchivedMessageIds] = useState<
    Record<string, boolean>
  >({});
  const [archiveNotice, setArchiveNotice] = useState<string | null>(null);
  const [sessionQuery, setSessionQuery] = useState("");
  const [renamingSessionId, setRenamingSessionId] = useState<string | null>(
    null,
  );
  const [sessionTitleDraft, setSessionTitleDraft] = useState("");
  const [confirmDeleteSessionId, setConfirmDeleteSessionId] = useState<
    string | null
  >(null);
  const [workspaceModal, setWorkspaceModal] =
    useState<WorkspaceModalState | null>(null);
  const [workspaceNameDraft, setWorkspaceNameDraft] = useState("");
  const [workspaceBusy, setWorkspaceBusy] = useState(false);
  const controllerRef = useRef<AbortController | null>(null);
  const lastPromptRef = useRef("");
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesRef = useRef<HTMLDivElement | null>(null);
  const liveReasoningRef = useRef<HTMLDivElement | null>(null);
  const lastContextKeyRef = useRef<string | null>(null);
  const activeWorkspaceIdRef = useRef<string | null>(activeWorkspaceId);
  activeWorkspaceIdRef.current = activeWorkspaceId;

  function activateWorkspace(workspaceId: string | null) {
    activeWorkspaceIdRef.current = workspaceId;
    setActiveWorkspaceId(workspaceId);
  }

  const activeWorkspace = useMemo(
    () =>
      workspaces.find((workspace) => workspace.id === activeWorkspaceId) ??
      null,
    [activeWorkspaceId, workspaces],
  );
  const activeSession = useMemo(
    () =>
      activeSessionId
        ? sessions.find((session) => session.id === activeSessionId) ?? null
        : null,
    [activeSessionId, sessions],
  );
  const workspaceSessions = useMemo(
    () =>
      activeWorkspace
        ? sortSessionsForeground(
            sessionsInWorkspace(sessions, activeWorkspace.id),
          )
        : [],
    [activeWorkspace, sessions],
  );
  const filteredSessions = useMemo(() => {
    const query = sessionQuery.trim().toLowerCase();
    if (!query) return workspaceSessions;
    return workspaceSessions.filter((session) =>
      session.title.toLowerCase().includes(query),
    );
  }, [sessionQuery, workspaceSessions]);
  const sortedWorkspaces = useMemo(
    () => sortWorkspacesForDisplay(workspaces, contextKey),
    [contextKey, workspaces],
  );
  const availableModels = useMemo<AgentModelOption[]>(() => {
    if (!config) return [];
    return config.models.length > 0
      ? config.models
      : buildAgentModelCatalog(config.provider, [], config.model);
  }, [config]);
  const modelOptions = useMemo(
    () =>
      availableModels.map((model) => ({
        value: model.id,
        label: model.id,
        description: agentModelSummary(model),
      })),
    [availableModels],
  );
  const selectedModel = useMemo(
    () =>
      availableModels.find((model) => model.id === config?.model) ?? null,
    [availableModels, config?.model],
  );

  useEffect(() => {
    let cancelled = false;
    void Promise.all([
      getAgentConfig(),
      listAgentSessions(),
      listAgentWorkspaces(),
    ])
      .then(([nextConfig, nextSessions, storedWorkspaces]) => {
        if (cancelled) return;
        const normalized = normalizeAgentSessions(nextSessions);
        const merged = mergeWorkspacesWithSessions(
          storedWorkspaces,
          normalized,
        );
        setConfig(nextConfig);
        if (nextConfig.hasApiKey && nextConfig.modelsSyncedAt === null) {
          void discoverAgentModels()
            .then((discovered) => {
              if (!cancelled) setConfig(discovered);
            })
            .catch(() => undefined);
        }
        setSessions(normalized);
        if (startInNewSession) {
          const ensured = ensureContextWorkspace(merged, currentContext);
          setWorkspaces(ensured.workspaces);
          lastContextKeyRef.current = contextKey;
          activateWorkspace(ensured.workspace.id);
          setActiveSessionId(null);
        } else {
          setWorkspaces(merged);
        }
        setHydrated(true);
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
    if (!hydrated) return;
    let cancelled = false;
    function refreshAgentStore() {
      void Promise.all([listAgentSessions(), listAgentWorkspaces()])
        .then(([nextSessions, storedWorkspaces]) => {
          if (cancelled) return;
          const normalized = normalizeAgentSessions(nextSessions);
          const merged = mergeWorkspacesWithSessions(
            storedWorkspaces,
            normalized,
          );
          setSessions((current) =>
            sameStoreValue(current, normalized) ? current : normalized,
          );
          setWorkspaces((current) =>
            sameStoreValue(current, merged) ? current : merged,
          );
        })
        .catch((error) => {
          if (cancelled) return;
          setActionError(
            error instanceof Error ? error.message : String(error),
          );
        });
    }
    window.addEventListener(AGENT_STORE_CHANGED_EVENT, refreshAgentStore);
    return () => {
      cancelled = true;
      window.removeEventListener(
        AGENT_STORE_CHANGED_EVENT,
        refreshAgentStore,
      );
    };
  }, [hydrated]);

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

  useEffect(() => {
    if (!hydrated) return;
    void saveAgentWorkspaces(workspaces).catch((error) => {
      setActionError(error instanceof Error ? error.message : String(error));
    });
  }, [hydrated, workspaces]);

  useEffect(() => {
    if (!hydrated) return;
    const sameContext = lastContextKeyRef.current === contextKey;
    if (sameContext) {
      const ensured = ensureContextWorkspace(workspaces, currentContext);
      if (ensured.workspaces !== workspaces) {
        setWorkspaces(ensured.workspaces);
      }
      return;
    }
    lastContextKeyRef.current = contextKey;
    const ensured = ensureContextWorkspace(workspaces, currentContext);
    setWorkspaces(ensured.workspaces);
    activateWorkspace(ensured.workspace.id);
    const related = sessionsInWorkspace(sessions, ensured.workspace.id);
    const preferred = foregroundSessionForWorkspace(related, ensured.workspace);
    setActiveSessionId(preferred?.id ?? null);
    setConfirmDeleteSessionId(null);
    setRenamingSessionId(null);
    setSessionQuery("");
    setDraft("");
    setArchiveDraft(null);
    // Context changes should bring the related workspace and session forward.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [hydrated, contextKey, contextTitle]);

  useEffect(() => {
    if (!archiveNotice) return;
    const timer = window.setTimeout(() => setArchiveNotice(null), 3200);
    return () => window.clearTimeout(timer);
  }, [archiveNotice]);

  useEffect(() => {
    if (!confirmDeleteSessionId) return;
    const timer = window.setTimeout(
      () => setConfirmDeleteSessionId(null),
      4000,
    );
    return () => window.clearTimeout(timer);
  }, [confirmDeleteSessionId]);

  useEffect(() => {
    const element = messagesRef.current;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
  }, [
    activeSessionId,
    activeWorkspaceId,
    activeSession?.events.length,
    busy,
    streamingText,
    streamingReasoning,
  ]);

  useEffect(() => {
    const element = liveReasoningRef.current;
    if (!element) return;
    element.scrollTop = element.scrollHeight;
  }, [streamingReasoning]);

  useLayoutEffect(() => {
    const textarea = composerRef.current;
    if (!textarea) return;
    const resize = () => {
      textarea.style.height = "auto";
      const styles = window.getComputedStyle(textarea);
      const border =
        (parseFloat(styles.borderTopWidth) || 0) +
        (parseFloat(styles.borderBottomWidth) || 0);
      const contentHeight = textarea.scrollHeight + border;
      textarea.style.height = `${Math.min(contentHeight, COMPOSER_MAX_HEIGHT)}px`;
      textarea.style.overflowY =
        contentHeight > COMPOSER_MAX_HEIGHT ? "auto" : "hidden";
    };
    resize();
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [draft, config?.configured]);

  function applySavedSession(
    saved: AgentSession,
    activate = true,
    forceActivate = false,
  ) {
    const workspaceId = saved.workspaceId ?? workspaceIdForScope(saved.scope);
    const normalized: AgentSession = { ...saved, workspaceId };
    setSessions((current) => replaceSession(current, normalized));
    if (
      activate &&
      (forceActivate || activeWorkspaceIdRef.current === workspaceId)
    ) {
      setActiveSessionId(normalized.id);
    }
    setWorkspaces((current) => {
      if (!current.some((workspace) => workspace.id === workspaceId)) {
        return mergeWorkspacesWithSessions(current, [normalized]);
      }
      return current.map((workspace) =>
        workspace.id === workspaceId
          ? {
              ...workspace,
              lastSessionId: activate
                ? normalized.id
                : workspace.lastSessionId,
              updatedAt: Math.max(workspace.updatedAt, normalized.updatedAt),
            }
          : workspace,
      );
    });
  }

  function updateSession(saved: AgentSession, forceActivate = false) {
    applySavedSession(saved, true, forceActivate);
  }

  function selectWorkspace(workspaceId: string) {
    if (busy || workspaceId === activeWorkspaceId) return;
    const target = workspaces.find((workspace) => workspace.id === workspaceId);
    if (!target) return;
    activateWorkspace(workspaceId);
    const related = sessionsInWorkspace(sessions, workspaceId);
    const preferred = foregroundSessionForWorkspace(related, target);
    setActiveSessionId(preferred?.id ?? null);
    setDraft("");
    setActionError(null);
    setArchiveDraft(null);
    setConfirmDeleteSessionId(null);
    setRenamingSessionId(null);
    setSessionQuery("");
  }

  function selectSession(sessionId: string) {
    if (busy || sessionId === activeSessionId) return;
    setActiveSessionId(sessionId);
    setDraft("");
    setActionError(null);
    setArchiveDraft(null);
    setConfirmDeleteSessionId(null);
    setRenamingSessionId(null);
    if (activeWorkspace) {
      setWorkspaces((current) =>
        current.map((workspace) =>
          workspace.id === activeWorkspace.id
            ? { ...workspace, lastSessionId: sessionId }
            : workspace,
        ),
      );
    }
  }

  function startNewSession() {
    if (busy) return;
    let target = activeWorkspace;
    if (!target) {
      const ensured = ensureContextWorkspace(workspaces, currentContext);
      setWorkspaces(ensured.workspaces);
      target = ensured.workspace;
      activateWorkspace(target.id);
    }
    setActiveSessionId(null);
    setDraft("");
    setActionError(null);
    setArchiveDraft(null);
    setConfirmDeleteSessionId(null);
    setRenamingSessionId(null);
    setSessionQuery("");
  }

  async function removeSession(session: AgentSession) {
    if (busy) return;
    if (confirmDeleteSessionId !== session.id) {
      setConfirmDeleteSessionId(session.id);
      setRenamingSessionId(null);
      return;
    }
    try {
      await deleteAgentSession(session.id);
      const workspaceId = session.workspaceId ?? workspaceIdForScope(session.scope);
      const remaining = sessions.filter((item) => item.id !== session.id);
      const remainingInWorkspace = sortSessionsForeground(
        sessionsInWorkspace(remaining, workspaceId),
      );
      const fallbackId = remainingInWorkspace[0]?.id ?? null;
      setSessions(remaining);
      setConfirmDeleteSessionId(null);
      if (activeSessionId === session.id) {
        setActiveSessionId(fallbackId);
        setDraft("");
        setArchiveDraft(null);
      }
      setWorkspaces((current) =>
        current.map((workspace) =>
          workspace.id === workspaceId &&
          workspace.lastSessionId === session.id
            ? { ...workspace, lastSessionId: fallbackId }
            : workspace,
        ),
      );
      setActionError(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    }
  }

  async function toggleSessionPin(session: AgentSession) {
    if (busy) return;
    try {
      const saved = await saveAgentSession({
        ...session,
        pinned: !session.pinned,
      });
      applySavedSession(saved, false);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    }
  }

  function startRenameSession(session: AgentSession) {
    if (busy) return;
    setRenamingSessionId(session.id);
    setSessionTitleDraft(session.title);
    setConfirmDeleteSessionId(null);
  }

  async function commitRenameSession(session: AgentSession) {
    if (renamingSessionId !== session.id) return;
    setRenamingSessionId(null);
    const title = sessionTitleDraft.replace(/\s+/g, " ").trim().slice(0, 60);
    if (!title || title === session.title) return;
    try {
      const saved = await saveAgentSession({ ...session, title });
      applySavedSession(saved, false);
      setActionError(null);
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    }
  }

  function openCreateWorkspace() {
    if (busy) return;
    setWorkspaceNameDraft("");
    setWorkspaceModal({ type: "create" });
  }

  function openRenameWorkspace(workspace: AgentWorkspace) {
    if (busy) return;
    setWorkspaceNameDraft(workspace.name);
    setWorkspaceModal({ type: "rename", workspaceId: workspace.id });
  }

  function openDeleteWorkspace(workspace: AgentWorkspace) {
    if (busy) return;
    setWorkspaceModal({ type: "delete", workspaceId: workspace.id });
  }

  function closeWorkspaceModal() {
    if (workspaceBusy) return;
    setWorkspaceModal(null);
    setWorkspaceNameDraft("");
  }

  async function deleteWorkspace(target: AgentWorkspace) {
    setWorkspaceBusy(true);
    try {
      const targets = sessionsInWorkspace(sessions, target.id);
      await Promise.all(
        targets.map((session) => deleteAgentSession(session.id)),
      );
      const deletedIds = new Set(targets.map((session) => session.id));
      const remainingSessions = sessions.filter(
        (session) => !deletedIds.has(session.id),
      );
      const remainingWorkspaces = workspaces.filter(
        (workspace) => workspace.id !== target.id,
      );
      setSessions(remainingSessions);
      setWorkspaces(remainingWorkspaces);
      if (activeWorkspaceId === target.id) {
        const nextWorkspace =
          remainingWorkspaces.find(
            (workspace) => workspace.contextKey === contextKey,
          ) ??
          sortWorkspacesForDisplay(remainingWorkspaces, contextKey)[0] ??
          null;
        activateWorkspace(nextWorkspace?.id ?? null);
        const nextSession = nextWorkspace
          ? foregroundSessionForWorkspace(
              sessionsInWorkspace(remainingSessions, nextWorkspace.id),
              nextWorkspace,
            )
          : null;
        setActiveSessionId(nextSession?.id ?? null);
        setDraft("");
        setArchiveDraft(null);
      } else if (activeSessionId && deletedIds.has(activeSessionId)) {
        setActiveSessionId(null);
      }
      setSessionQuery("");
      setConfirmDeleteSessionId(null);
      setRenamingSessionId(null);
      setActionError(null);
      setWorkspaceBusy(false);
      setWorkspaceModal(null);
    } catch (error) {
      setWorkspaceBusy(false);
      setWorkspaceModal(null);
      setActionError(error instanceof Error ? error.message : String(error));
    }
  }

  function submitWorkspaceModal(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!workspaceModal) return;
    if (workspaceModal.type === "delete") {
      const target = workspaces.find(
        (workspace) => workspace.id === workspaceModal.workspaceId,
      );
      if (target) void deleteWorkspace(target);
      return;
    }
    const name = sanitizeWorkspaceName(workspaceNameDraft);
    if (!name) return;
    if (workspaceModal.type === "create") {
      const created = createCustomWorkspace(name);
      setWorkspaces((current) => [...current, created]);
      activateWorkspace(created.id);
      setActiveSessionId(null);
      setDraft("");
      setActionError(null);
      setSessionQuery("");
      setArchiveDraft(null);
      setWorkspaceModal(null);
      setWorkspaceNameDraft("");
      return;
    }
    const targetId = workspaceModal.workspaceId;
    setWorkspaces((current) =>
      current.map((workspace) =>
        workspace.id === targetId
          ? { ...workspace, name, updatedAt: Date.now() }
          : workspace,
      ),
    );
    setWorkspaceModal(null);
    setWorkspaceNameDraft("");
  }

  async function chooseModel(modelId: string) {
    if (!config || !modelId || modelId === config.model || modelBusy) return;
    setModelBusy(true);
    setActionError(null);
    try {
      const next = await saveAgentConfig({
        provider: config.provider,
        baseUrl: config.baseUrl,
        model: modelId,
      });
      setConfig(next);
      window.dispatchEvent(new Event("focuscode:agent-config-changed"));
      if (activeSession && !busy) {
        const saved = await saveAgentSession({
          ...activeSession,
          model: modelId,
        });
        updateSession(saved);
      }
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      setModelBusy(false);
    }
  }

  async function submitPrompt(raw: string) {
    const text = raw.trim();
    if (!text || busy) return;
    if (!config?.configured) {
      setActionError("请先在设置中配置 Agent 模型。");
      return;
    }
    const context = surface.getProblem();
    let workspace = activeWorkspace;
    if (!workspace) {
      const ensured = ensureContextWorkspace(workspaces, context);
      setWorkspaces(ensured.workspaces);
      workspace = ensured.workspace;
      activateWorkspace(workspace.id);
    }
    const base =
      (activeSession ? { ...activeSession, model: config.model } : null) ??
      {
        ...createAgentSession({
          scope: scopeForSnapshot(context),
          model: config.model,
          workspaceId: workspace.id,
        }),
        title: sessionTitleFromPrompt(text, workspace.name),
      };
    if (!activeSession) {
      updateSession(base, true);
    }
    lastPromptRef.current = text;
    setDraft("");
    setActionError(null);
    setStreamingText("");
    setStreamingReasoning("");
    setBusy(true);
    const controller = new AbortController();
    controllerRef.current = controller;
    try {
      await runAgentTurn({
        session: base,
        userText: text,
        surface,
        signal: controller.signal,
        maxOutputTokens: resolveAgentMaxOutputTokens(selectedModel),
        callbacks: {
          onSession: (session) => {
            setStreamingText("");
            setStreamingReasoning("");
            updateSession(session);
          },
          onTextDelta: (delta) =>
            setStreamingText((current) => current + delta),
          onReasoningDelta: (delta) =>
            setStreamingReasoning((current) => current + delta),
          onStepStart: () => {
            setStreamingText("");
            setStreamingReasoning("");
          },
        },
      });
    } catch (error) {
      setActionError(error instanceof Error ? error.message : String(error));
    } finally {
      controllerRef.current = null;
      setBusy(false);
      setStreamingText("");
      setStreamingReasoning("");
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

  const archiveTopic =
    activeSession?.scope.kind === "topic"
      ? {
          topicId: activeSession.scope.topicId,
          title: activeSession.scope.topicTitle,
        }
      : currentContext.kind === "problem"
        ? { topicId: currentContext.topicId, title: currentContext.title }
        : null;

  function openArchiveDialog(
    messageId: string,
    content: string,
    index: number,
  ) {
    if (!onArchiveNote || !archiveTopic) return;
    const diagrams = activeSession
      ? turnDiagrams(activeSession.events, index)
      : [];
    setArchiveError(null);
    setArchiveBusy(false);
    setArchiveDraft({
      messageId,
      title: `${archiveTopic.title} · AI 题解`,
      content,
      diagrams: diagrams.map((diagram) => ({ ...diagram, include: true })),
    });
  }

  async function confirmArchive() {
    if (!archiveDraft || !onArchiveNote || !archiveTopic || archiveBusy) return;
    const rawContent = archiveDraft.content.trim();
    if (!rawContent) return;
    const topicTitle = archiveTopic.title;
    const selectedDiagrams = archiveDraft.diagrams
      .filter((diagram) => diagram.include)
      .map(({ title, xml }) => ({ title, xml }));
    setArchiveBusy(true);
    setArchiveError(null);
    try {
      const result =
        selectedDiagrams.length > 0
          ? await renderSolutionDiagramAssets(selectedDiagrams)
          : { assets: [], failures: [] };
      const content =
        result.assets.length > 0
          ? replaceDiagramSection(rawContent, result.assets)
          : rawContent;
      onArchiveNote({
        topicId: archiveTopic.topicId,
        kind: "ai",
        title: archiveDraft.title.trim() || `${topicTitle} · AI 题解`,
        content,
        diagrams: selectedDiagrams,
        assets: result.assets,
        sessionId: activeSession?.id,
      });
      setArchivedMessageIds((current) => ({
        ...current,
        [archiveDraft.messageId]: true,
      }));
      setArchiveDraft(null);
      const pngCount = result.assets.length;
      if (result.failures.length > 0) {
        setArchiveNotice(
          `已保存《${topicTitle}》的 AI 题解；${result.failures.length} 张图示暂未转为 PNG，可在题解中重试。`,
        );
      } else if (pngCount > 0) {
        setArchiveNotice(
          `已保存《${topicTitle}》的 AI 题解，${pngCount} 张图示已转为 PNG 并嵌入 Markdown。`,
        );
      } else {
        setArchiveNotice(`已保存《${topicTitle}》的 AI 题解`);
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      setArchiveError(`保存题解失败：${message}`);
    } finally {
      setArchiveBusy(false);
    }
  }

  function handleComposerKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void submitPrompt(draft);
    }
  }

  const ready = config?.configured === true;
  function canActOnProposal(proposal: AgentCodeProposal) {
    return proposalBelongsToTopic(proposal, currentContext, activeSession);
  }
  const quickPrompts =
    currentContext.kind === "problem"
      ? problemQuickPrompts
      : pageQuickPrompts;
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const isContextMismatch = Boolean(
    activeWorkspace?.contextKey && activeWorkspace.contextKey !== contextKey,
  );
  const modalWorkspace =
    workspaceModal && workspaceModal.type !== "create"
      ? workspaces.find(
          (workspace) => workspace.id === workspaceModal.workspaceId,
        ) ?? null
      : null;
  const modalSessionCount = modalWorkspace
    ? sessionsInWorkspace(sessions, modalWorkspace.id).length
    : 0;
  const eventGroups = activeSession
    ? groupAgentEvents(activeSession.events)
    : [];
  const lastGroupId = eventGroups.at(-1)?.id ?? null;
  const activeGroup = eventGroups.at(-1) ?? null;
  const showStreamingBubble =
    busy &&
    !(
      activeGroup?.hasFinalAnswer &&
      !streamingText &&
      !streamingReasoning
    );

  function toggleProcessGroup(groupId: string, currentOpen: boolean) {
    setOpenProcessGroups((current) => ({
      ...current,
      [groupId]: !currentOpen,
    }));
  }

  return (
    <main className="page agent-page" aria-label="Agent">
      <div className="agent-layout">
        {sidebarOpen && (
          <aside className="agent-sidebar-panel" aria-label="工作区与会话">
            <header className="agent-sidebar-head">
              <div className="agent-sidebar-brand">
                <span className="agent-sidebar-mark">
                  <Icon name="spark" size={15} />
                </span>
                <div>
                  <strong>Agent</strong>
                  <small>FocusCode 助手</small>
                </div>
              </div>
              <button
                type="button"
                className="agent-head-button"
                onClick={() => setSidebarOpen(false)}
                aria-label="收起侧栏"
                title="收起工作区与会话"
              >
                <Icon name="panel" size={16} />
              </button>
            </header>

            <section
              className="agent-side-section agent-workspace-section"
              aria-label="工作区"
            >
              <div className="agent-side-section-head">
                <span>工作区</span>
                <button
                  type="button"
                  className="agent-side-add"
                  onClick={openCreateWorkspace}
                  disabled={busy}
                  aria-label="新建工作区"
                  title="新建工作区"
                >
                  <Icon name="plus" size={14} />
                </button>
              </div>
              <div className="agent-workspace-list" role="list">
                {sortedWorkspaces.map((workspace) => {
                  const active = workspace.id === activeWorkspaceId;
                  const isCurrent = workspace.contextKey === contextKey;
                  const count = sessionsInWorkspace(
                    sessions,
                    workspace.id,
                  ).length;
                  return (
                    <div
                      key={workspace.id}
                      role="listitem"
                      className={`agent-workspace-item ${
                        active ? "is-active" : ""
                      }`}
                    >
                      <button
                        type="button"
                        className="agent-workspace-main"
                        disabled={busy}
                        onClick={() => selectWorkspace(workspace.id)}
                        title={workspace.name}
                      >
                        <span className="agent-workspace-icon">
                          <Icon
                            name={workspaceIconName(workspace)}
                            size={15}
                          />
                        </span>
                        <span className="agent-workspace-copy">
                          <strong>{workspace.name}</strong>
                          <small>
                            {isCurrent
                              ? "当前页面"
                              : workspace.kind === "custom"
                                ? "自定义工作区"
                                : workspace.contextTitle ?? "上下文工作区"}
                            {" · "}
                            {count} 个会话
                          </small>
                        </span>
                      </button>
                      <div className="agent-workspace-actions">
                        <button
                          type="button"
                          className="agent-mini-button"
                          disabled={busy}
                          onClick={() => openRenameWorkspace(workspace)}
                          aria-label={`重命名工作区 ${workspace.name}`}
                          title="重命名工作区"
                        >
                          <Icon name="edit" size={13} />
                        </button>
                        <button
                          type="button"
                          className="agent-mini-button is-danger"
                          disabled={busy}
                          onClick={() => openDeleteWorkspace(workspace)}
                          aria-label={`删除工作区 ${workspace.name}`}
                          title="删除工作区"
                        >
                          <Icon name="trash" size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
                {sortedWorkspaces.length === 0 && (
                  <p className="agent-side-empty">还没有工作区</p>
                )}
              </div>
            </section>

            <section
              className="agent-side-section agent-session-section"
              aria-label="会话"
            >
              <div className="agent-side-section-head">
                <span>
                  会话{activeWorkspace ? ` · ${workspaceSessions.length}` : ""}
                </span>
                <button
                  type="button"
                  className="agent-side-add"
                  disabled={busy}
                  onClick={startNewSession}
                  aria-label="新建会话"
                  title="新建会话"
                >
                  <Icon name="plus" size={14} />
                </button>
              </div>
              <div className="agent-session-search">
                <Icon name="search" size={13} />
                <input
                  type="text"
                  value={sessionQuery}
                  onChange={(event) => setSessionQuery(event.target.value)}
                  placeholder="搜索会话"
                  aria-label="搜索当前工作区会话"
                />
                {sessionQuery && (
                  <button
                    type="button"
                    onClick={() => setSessionQuery("")}
                    aria-label="清空会话搜索"
                  >
                    <Icon name="close" size={12} />
                  </button>
                )}
              </div>
              <div className="agent-session-list" role="list">
                {activeWorkspace && activeSessionId === null && (
                  <div
                    role="listitem"
                    className="agent-session-item is-active is-draft"
                  >
                    <span className="agent-session-main">
                      <span className="agent-session-copy">
                        <strong>新会话</strong>
                        <small>输入第一条消息后保存</small>
                      </span>
                    </span>
                  </div>
                )}
                {activeWorkspace &&
                  filteredSessions.map((session) => {
                    const active = session.id === activeSessionId;
                    if (renamingSessionId === session.id) {
                      return (
                        <div
                          key={session.id}
                          role="listitem"
                          className="agent-session-item is-active is-renaming"
                        >
                          <input
                            className="agent-session-rename-input"
                            value={sessionTitleDraft}
                            maxLength={60}
                            onChange={(event) =>
                              setSessionTitleDraft(event.target.value)
                            }
                            onBlur={() => void commitRenameSession(session)}
                            onKeyDown={(event) => {
                              if (event.key === "Escape") {
                                event.preventDefault();
                                event.stopPropagation();
                                setRenamingSessionId(null);
                              } else if (event.key === "Enter") {
                                event.preventDefault();
                                event.currentTarget.blur();
                              }
                            }}
                            autoFocus
                            aria-label="会话标题"
                          />
                        </div>
                      );
                    }
                    const confirming = confirmDeleteSessionId === session.id;
                    const turns = session.events.filter(
                      (event) => event.type === "user",
                    ).length;
                    return (
                      <div
                        key={session.id}
                        role="listitem"
                        className={`agent-session-item ${
                          active ? "is-active" : ""
                        } ${confirming ? "is-confirming" : ""}`}
                      >
                        <button
                          type="button"
                          className="agent-session-main"
                          disabled={busy}
                          onClick={() => selectSession(session.id)}
                          title={session.title}
                        >
                          <span className="agent-session-copy">
                            <strong>{session.title}</strong>
                            <small>
                              {turns > 0 ? `${turns} 轮 · ` : ""}
                              {sessionTimeLabel(session.updatedAt)}
                            </small>
                          </span>
                        </button>
                        <div className="agent-session-actions">
                          <button
                            type="button"
                            className={`agent-mini-button ${
                              session.pinned ? "is-pinned" : ""
                            }`}
                            disabled={busy}
                            onClick={() => void toggleSessionPin(session)}
                            aria-label={
                              session.pinned
                                ? `取消置顶 ${session.title}`
                                : `置顶 ${session.title}`
                            }
                            title={session.pinned ? "取消置顶" : "置顶会话"}
                            aria-pressed={Boolean(session.pinned)}
                          >
                            <Icon name="pin" size={13} />
                          </button>
                          <button
                            type="button"
                            className="agent-mini-button"
                            disabled={busy}
                            onClick={() => startRenameSession(session)}
                            aria-label={`重命名会话 ${session.title}`}
                            title="重命名会话"
                          >
                            <Icon name="edit" size={13} />
                          </button>
                          {confirming ? (
                            <button
                              type="button"
                              className="agent-mini-button is-danger is-confirm"
                              disabled={busy}
                              onClick={() => void removeSession(session)}
                              aria-label={`确认删除会话 ${session.title}`}
                              title="再次点击确认删除"
                            >
                              确认
                            </button>
                          ) : (
                            <button
                              type="button"
                              className="agent-mini-button is-danger"
                              disabled={busy}
                              onClick={() => void removeSession(session)}
                              aria-label={`删除会话 ${session.title}`}
                              title="删除会话"
                            >
                              <Icon name="trash" size={13} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                {activeWorkspace &&
                  filteredSessions.length === 0 &&
                  sessionQuery.trim() && (
                    <p className="agent-side-empty">没有匹配的会话</p>
                  )}
                {activeWorkspace &&
                  workspaceSessions.length === 0 &&
                  activeSessionId === null && (
                    <p className="agent-side-empty">
                      输入第一条消息即可创建会话
                    </p>
                  )}
                {!activeWorkspace && (
                  <p className="agent-side-empty">选择或新建一个工作区</p>
                )}
              </div>
            </section>
          </aside>
        )}

        <section className="agent-chat">
          <header className="agent-chat-head">
            <button
              type="button"
              className="agent-head-button"
              onClick={() => setSidebarOpen((current) => !current)}
              aria-label={sidebarOpen ? "收起侧栏" : "展开侧栏"}
              title={sidebarOpen ? "收起工作区与会话" : "展开工作区与会话"}
            >
              <Icon name="panel" size={16} />
            </button>
            <div className="agent-chat-title">
              {activeWorkspace && (
                <>
                  <span
                    className="agent-chat-workspace"
                    title={activeWorkspace.name}
                  >
                    {activeWorkspace.name}
                  </span>
                  <Icon
                    name="chevron"
                    size={12}
                    className="agent-chat-sep"
                  />
                </>
              )}
              <strong title={activeSession?.title ?? "新会话"}>
                {activeSession?.title ?? "新会话"}
              </strong>
              <span
                className={`agent-context-chip is-${currentContext.kind}`}
                title={`当前上下文：${currentContext.title}`}
              >
                <Icon name={contextIconName(currentContext)} size={12} />
                <span>{currentContext.title}</span>
              </span>
            </div>
            <div className="agent-chat-actions">
              <button
                type="button"
                className="agent-head-button"
                onClick={startNewSession}
                disabled={busy}
                aria-label="新建会话"
                title="新建会话"
              >
                <Icon name="plus" size={16} />
              </button>
              <button
                type="button"
                className="agent-head-button"
                onClick={onOpenShortcuts}
                aria-label="快捷键"
                title={`快捷键 (${isMac ? "⌘/" : "Ctrl+/"})`}
              >
                <Icon name="keyboard" size={16} />
              </button>
              <button
                type="button"
                className="agent-head-button"
                onClick={onOpenSettings}
                aria-label="打开设置"
                title={`设置 (${isMac ? "⌘," : "Ctrl+,"})`}
              >
                <Icon name="settings" size={16} />
              </button>
            </div>
          </header>

          <div className="agent-thread">
            {isContextMismatch && (
              <div className="agent-context-mismatch" role="status">
                <Icon name="spark" size={12} />
                正在查看「{activeWorkspace?.name}」工作区；新提问会继续使用当前页面「
                {currentContext.title}」的上下文。
              </div>
            )}
            <div className="agent-messages" ref={messagesRef} aria-live="polite">
              {loadError && (
                <div className="agent-notice is-error">{loadError}</div>
              )}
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
              {(!activeSession ||
                activeSession.events.length === 0) &&
                ready && (
                  <section className="agent-empty">
                    <div className="agent-empty-mark">
                      <Icon name="spark" size={20} />
                    </div>
                    <strong>
                      {currentContext.kind === "problem"
                        ? `围绕「${currentContext.title}」开始`
                        : `从「${currentContext.title}」开始`}
                    </strong>
                    <p>
                      {currentContext.kind === "problem"
                        ? "让 Agent 帮你理清思路、检查代码或生成图文题解。"
                        : "结合学习目标、训练记录与页面上下文直接提问。"}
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
              {eventGroups.map((group) => {
                const userEvent =
                  group.user?.event.type === "user" ? group.user.event : null;
                const processItems = group.items.filter(({ event }) =>
                  isProcessItem(event),
                );
                const visibleItems = group.items.filter(({ event }) =>
                  isVisibleOutsideProcess(event),
                );
                const toolCount = processItems.filter(
                  ({ event }) => event.type === "tool",
                ).length;
                const isRunningGroup =
                  busy &&
                  group.id === lastGroupId &&
                  !group.turn &&
                  !group.hasFinalAnswer;
                const completedWithoutAnswer =
                  group.turn?.status === "completed" &&
                  !group.hasFinalAnswer &&
                  !group.hasQuestion;
                const isSettled =
                  !completedWithoutAnswer &&
                  (group.hasFinalAnswer ||
                    group.hasQuestion ||
                    group.turn?.status === "completed" ||
                    group.turn?.status === "waiting");
                const processOpen =
                  openProcessGroups[group.id] ??
                  (isRunningGroup || !isSettled);
                const retryPrompt = userEvent?.content || lastPromptRef.current;
                const showInterruptedNotice =
                  !busy &&
                  !isRunningGroup &&
                  !group.hasFinalAnswer &&
                  !group.hasQuestion &&
                  (!group.turn || completedWithoutAnswer);
                return (
                  <div className="agent-turn-group" key={group.id}>
                    {userEvent && (
                      <div className="agent-message is-user">
                        <div>{userEvent.content}</div>
                        <small>{eventTime(userEvent.at)}</small>
                      </div>
                    )}
                    {processItems.length > 0 && (
                      <section
                        className={`agent-process ${
                          processOpen ? "is-open" : ""
                        } ${isRunningGroup ? "is-active" : ""}`}
                      >
                        <button
                          type="button"
                          className="agent-process-toggle"
                          aria-expanded={processOpen}
                          onClick={() =>
                            toggleProcessGroup(group.id, processOpen)
                          }
                        >
                          <span className="agent-process-title">
                            {isRunningGroup ? (
                              <span
                                className="agent-process-dot"
                                aria-hidden="true"
                              />
                            ) : (
                              <Icon name="spark" size={12} />
                            )}
                            <span>
                              执行过程 ·{" "}
                              {toolCount > 0
                                ? `${toolCount} 次工具调用`
                                : "思考过程"}
                              {isRunningGroup ? " · 进行中" : ""}
                            </span>
                          </span>
                          <Icon
                            name="chevron"
                            size={14}
                            className="agent-process-chevron"
                          />
                        </button>
                        {processOpen && (
                          <div className="agent-process-body">
                            {processItems.map(({ event }) => {
                              if (event.type === "assistant") {
                                const showContent =
                                  Boolean(event.toolCalls?.length) &&
                                  Boolean(event.content.trim());
                                if (
                                  !event.reasoning?.trim() &&
                                  !showContent
                                ) {
                                  return null;
                                }
                                return (
                                  <div
                                    className="agent-process-step"
                                    key={event.id}
                                  >
                                    {event.reasoning?.trim() && (
                                      <div className="agent-reasoning-block">
                                        <span className="agent-process-label">
                                          思考过程
                                        </span>
                                        <div className="agent-reasoning-text">
                                          {event.reasoning}
                                        </div>
                                      </div>
                                    )}
                                    {showContent && (
                                      <div className="agent-process-reply is-markdown">
                                        <span className="agent-process-label">
                                          中间回复
                                        </span>
                                        <AgentMarkdown
                                          content={event.content}
                                        />
                                      </div>
                                    )}
                                  </div>
                                );
                              }
                              if (event.type === "tool") {
                                return (
                                  <details
                                    className={`agent-tool-card ${
                                      event.isError ? "is-error" : ""
                                    }`}
                                    key={event.id}
                                  >
                                    <summary>
                                      <span>
                                        {event.isError
                                          ? "工具失败"
                                          : "使用工具"}
                                      </span>
                                      <code>{event.name}</code>
                                    </summary>
                                    <pre>{event.content}</pre>
                                  </details>
                                );
                              }
                              return null;
                            })}
                          </div>
                        )}
                      </section>
                    )}
                    {visibleItems.map(({ event, index }) => {
                      if (event.type === "assistant") {
                        if (!isAssistantFinalAnswer(event)) return null;
                        const canArchive =
                          Boolean(onArchiveNote) && Boolean(archiveTopic);
                        const archived = Boolean(
                          archivedMessageIds[event.id],
                        );
                        return (
                          <div
                            className="agent-message is-assistant is-markdown"
                            key={event.id}
                          >
                            <AgentMarkdown content={event.content} />
                            <div className="agent-message-meta">
                              <small>{eventTime(event.at)}</small>
                              {canArchive && (
                                <button
                                  type="button"
                                  className={`agent-archive-button ${
                                    archived ? "is-archived" : ""
                                  }`}
                                  disabled={archived}
                                  onClick={() =>
                                    openArchiveDialog(
                                      event.id,
                                      event.content,
                                      index,
                                    )
                                  }
                                  title={
                                    archived
                                      ? "已保存为这道题的 AI 题解"
                                      : "把这条回答保存为 Markdown AI 题解"
                                  }
                                >
                                  <Icon
                                    name={archived ? "check" : "note"}
                                    size={12}
                                  />
                                  {archived ? "已保存题解" : "保存为 AI 题解"}
                                </button>
                              )}
                            </div>
                          </div>
                        );
                      }
                      if (event.type === "diagram") {
                        return (
                          <DrawioDiagram
                            key={event.id}
                            title={event.title}
                            xml={event.xml}
                          />
                        );
                      }
                      if (event.type === "question") {
                        return (
                          <section
                            className="agent-question-card"
                            key={event.id}
                          >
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
                            <div
                              className="agent-turn-notice is-error"
                              key={event.id}
                            >
                              <span>{event.error ?? "本轮生成失败"}</span>
                              {retryPrompt && (
                                <button
                                  type="button"
                                  disabled={busy}
                                  onClick={() => void submitPrompt(retryPrompt)}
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
                    {showInterruptedNotice && (
                      <div className="agent-turn-notice is-error">
                        <span>
                          {completedWithoutAnswer
                            ? "本轮没有生成最终回答，可能是输出被中断。"
                            : "上一轮执行中断，未生成最终回答。"}
                        </span>
                        {retryPrompt && (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void submitPrompt(retryPrompt)}
                          >
                            重新发送
                          </button>
                        )}
                      </div>
                    )}
                  </div>
                );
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
                      <span
                        className={`agent-proposal-status is-${proposal.status}`}
                      >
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
                        <span
                          className={`is-${line.kind}`}
                          key={`${index}-${line.text}`}
                        >
                          {line.kind === "add"
                            ? "+"
                            : line.kind === "remove"
                              ? "−"
                              : " "}{" "}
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
                            void submitPrompt(
                              "代码已经变化，请基于当前代码重新检查。",
                            )
                          }
                        >
                          {canApply ? "基于新代码重新检查" : "返回原题后重试"}
                        </button>
                      )}
                    </footer>
                  </section>
                );
              })}

              {showStreamingBubble && (
                <div className="agent-message is-assistant is-streaming is-markdown">
                  {streamingReasoning && (
                    <div className="agent-live-reasoning">
                      <div className="agent-live-reasoning-head">
                        <span
                          className="agent-process-dot"
                          aria-hidden="true"
                        />
                        <span>思考中…</span>
                      </div>
                      <div
                        className="agent-reasoning-text"
                        ref={liveReasoningRef}
                      >
                        {streamingReasoning}
                      </div>
                    </div>
                  )}
                  {streamingText ? (
                    <AgentMarkdown content={streamingText} />
                  ) : (
                    <div className="agent-stream-placeholder">
                      {streamingReasoning
                        ? "正在生成回答…"
                        : "正在分析当前页面与训练上下文..."}
                    </div>
                  )}
                  <button type="button" onClick={stopTurn}>
                    停止生成
                  </button>
                </div>
              )}
            </div>

            <div className="agent-chat-bottom">
              {actionError && (
                <div className="agent-inline-error" role="alert">
                  {actionError}
                </div>
              )}
              {archiveNotice && (
                <div className="agent-archive-notice" role="status">
                  <Icon name="check" size={13} />
                  <span>{archiveNotice}</span>
                  <button
                    type="button"
                    onClick={() => setArchiveNotice(null)}
                    aria-label="关闭提示"
                  >
                    <Icon name="close" size={12} />
                  </button>
                </div>
              )}

              <footer className="agent-composer">
                <div className="agent-composer-card">
                  <textarea
                    ref={composerRef}
                    value={draft}
                    onChange={(event) => setDraft(event.target.value)}
                    onKeyDown={handleComposerKeyDown}
                    placeholder={
                      ready
                        ? currentContext.kind === "problem"
                          ? "描述你的思路，或让 Agent 检查代码…"
                          : "输入问题，或选择上面的提示…"
                        : "先配置模型后开始对话"
                    }
                    disabled={!ready || busy}
                    rows={2}
                    aria-label="给 Agent 发送消息"
                  />
                  <div className="agent-composer-bar">
                    <span
                      className={`agent-composer-context is-${currentContext.kind}`}
                      title={`当前上下文：${currentContext.title}`}
                    >
                      <Icon name={contextIconName(currentContext)} size={12} />
                      <span>{currentContext.title}</span>
                    </span>
                    <div className="agent-composer-actions">
                      {ready && config ? (
                        <CodexSelect
                          compact
                          className="agent-model-select"
                          menuClassName="agent-model-menu"
                          menuMinWidth={320}
                          value={config.model}
                          options={modelOptions}
                          onChange={(value) => void chooseModel(value)}
                          disabled={busy || modelBusy}
                          ariaLabel="选择模型"
                          title={
                            selectedModel
                              ? `选择模型 · ${agentModelSummary(selectedModel)}`
                              : "选择模型"
                          }
                        />
                      ) : (
                        <button
                          type="button"
                          className="agent-model-button"
                          onClick={onOpenModelSettings}
                          title="配置模型"
                        >
                          配置模型
                        </button>
                      )}
                      {busy ? (
                        <button
                          type="button"
                          className="agent-send-button is-stop"
                          onClick={stopTurn}
                          aria-label="停止生成"
                          title="停止生成"
                        >
                          <span />
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="agent-send-button"
                          disabled={!ready || !draft.trim()}
                          onClick={() => void submitPrompt(draft)}
                          aria-label="发送消息"
                          title="发送消息 (Enter)"
                        >
                          <Icon name="send" size={16} />
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </footer>
            </div>
          </div>
        </section>
      </div>

      {archiveDraft && archiveTopic && (
        <div
          className="agent-archive-modal"
          role="presentation"
          onMouseDown={() => {
            if (!archiveBusy) setArchiveDraft(null);
          }}
        >
          <section
            className="agent-archive-dialog"
            role="dialog"
            aria-modal="true"
            aria-label="保存 AI 题解"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header>
              <div>
                <span>AI 题解 · Markdown + PNG</span>
                <strong>保存到题目：{archiveTopic.title}</strong>
              </div>
              <button
                type="button"
                className="icon-button"
                disabled={archiveBusy}
                onClick={() => setArchiveDraft(null)}
                aria-label="关闭保存题解"
              >
                <Icon name="close" size={15} />
              </button>
            </header>
            <label>
              <span>题解标题</span>
              <input
                type="text"
                value={archiveDraft.title}
                maxLength={120}
                disabled={archiveBusy}
                onChange={(event) =>
                  setArchiveDraft((current) =>
                    current
                      ? { ...current, title: event.target.value }
                      : current,
                  )
                }
              />
            </label>
            <label className="agent-archive-content">
              <span>题解正文（Markdown）</span>
              <textarea
                value={archiveDraft.content}
                rows={10}
                disabled={archiveBusy}
                onChange={(event) =>
                  setArchiveDraft((current) =>
                    current
                      ? { ...current, content: event.target.value }
                      : current,
                  )
                }
              />
            </label>
            {archiveDraft.diagrams.length > 0 && (
              <fieldset className="agent-archive-diagrams">
                <legend>附带图示（保存时转为 PNG 并嵌入 Markdown）</legend>
                {archiveDraft.diagrams.map((diagram, index) => (
                  <label key={`${diagram.title}-${index}`}>
                    <input
                      type="checkbox"
                      checked={diagram.include}
                      disabled={archiveBusy}
                      onChange={(event) =>
                        setArchiveDraft((current) =>
                          current
                            ? {
                                ...current,
                                diagrams: current.diagrams.map(
                                  (item, itemIndex) =>
                                    itemIndex === index
                                      ? {
                                          ...item,
                                          include: event.target.checked,
                                        }
                                      : item,
                                ),
                              }
                            : current,
                        )
                      }
                    />
                    <span>{diagram.title}</span>
                  </label>
                ))}
              </fieldset>
            )}
            {archiveError && (
              <p className="agent-archive-error" role="alert">
                {archiveError}
              </p>
            )}
            <footer>
              <button
                type="button"
                className="button secondary-button"
                disabled={archiveBusy}
                onClick={() => setArchiveDraft(null)}
              >
                取消
              </button>
              <button
                type="button"
                className="button primary-button"
                disabled={!archiveDraft.content.trim() || archiveBusy}
                onClick={() => void confirmArchive()}
              >
                {archiveBusy ? "正在转换 PNG..." : "保存 AI 题解"}
              </button>
            </footer>
          </section>
        </div>
      )}

      {workspaceModal && (
        <div
          className="agent-modal-backdrop"
          role="presentation"
          onMouseDown={closeWorkspaceModal}
        >
          <form
            className="agent-modal-card"
            role="dialog"
            aria-modal="true"
            aria-label={
              workspaceModal.type === "create"
                ? "新建工作区"
                : workspaceModal.type === "rename"
                  ? "重命名工作区"
                  : "删除工作区"
            }
            onMouseDown={(event) => event.stopPropagation()}
            onSubmit={submitWorkspaceModal}
          >
            {workspaceModal.type === "delete" ? (
              <>
                <header>
                  <div>
                    <span className="eyebrow">删除工作区</span>
                    <strong>{modalWorkspace?.name ?? "工作区"}</strong>
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={closeWorkspaceModal}
                    aria-label="关闭"
                  >
                    <Icon name="close" size={15} />
                  </button>
                </header>
                <p className="agent-modal-text">
                  删除后会同时移除其中的 {modalSessionCount}{" "}
                  个会话，且无法恢复。
                </p>
                <footer>
                  <button
                    type="button"
                    className="button secondary-button"
                    onClick={closeWorkspaceModal}
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="button agent-danger-button"
                    disabled={workspaceBusy}
                  >
                    {workspaceBusy ? "正在删除..." : "删除工作区"}
                  </button>
                </footer>
              </>
            ) : (
              <>
                <header>
                  <div>
                    <span className="eyebrow">
                      {workspaceModal.type === "create"
                        ? "新建工作区"
                        : "重命名工作区"}
                    </span>
                    <strong>
                      {workspaceModal.type === "create"
                        ? "创建一个自定义工作区"
                        : modalWorkspace?.name ?? "重命名工作区"}
                    </strong>
                  </div>
                  <button
                    type="button"
                    className="icon-button"
                    onClick={closeWorkspaceModal}
                    aria-label="关闭"
                  >
                    <Icon name="close" size={15} />
                  </button>
                </header>
                <label>
                  <span>工作区名称</span>
                  <input
                    type="text"
                    value={workspaceNameDraft}
                    maxLength={WORKSPACE_NAME_MAX_LENGTH}
                    onChange={(event) =>
                      setWorkspaceNameDraft(event.target.value)
                    }
                    placeholder="例如：面试冲刺、动态规划专项"
                    autoFocus
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.preventDefault();
                        event.stopPropagation();
                        closeWorkspaceModal();
                      }
                    }}
                  />
                </label>
                {workspaceModal.type === "create" && (
                  <p className="agent-modal-hint">
                    自定义工作区用于手动归组会话；新会话仍会读取当前 Focus
                    页面作为上下文。
                  </p>
                )}
                <footer>
                  <button
                    type="button"
                    className="button secondary-button"
                    onClick={closeWorkspaceModal}
                  >
                    取消
                  </button>
                  <button
                    type="submit"
                    className="button primary-button"
                    disabled={!sanitizeWorkspaceName(workspaceNameDraft)}
                  >
                    {workspaceModal.type === "create"
                      ? "创建工作区"
                      : "保存名称"}
                  </button>
                </footer>
              </>
            )}
          </form>
        </div>
      )}
    </main>
  );
}
