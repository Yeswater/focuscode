import type { AgentProblemSnapshot } from "./surface";
import type {
  AgentSession,
  AgentSessionScope,
  AgentWorkspace,
} from "./types";

export const WORKSPACE_NAME_MAX_LENGTH = 48;
export const SESSION_TITLE_MAX_LENGTH = 30;

function randomWorkspaceId(now: number) {
  const value =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${now}-${Math.random().toString(36).slice(2)}`;
  return `custom:${value}`;
}

export function contextKeyForScope(scope: AgentSessionScope) {
  return scope.kind === "topic" ? `topic:${scope.topicId}` : scope.pageId;
}

export function contextKeyForSnapshot(
  snapshot: Pick<AgentProblemSnapshot, "kind" | "topicId">,
) {
  if (snapshot.kind === "problem") return `topic:${snapshot.topicId}`;
  return snapshot.topicId.startsWith("page:")
    ? snapshot.topicId
    : `page:${snapshot.topicId}`;
}

export function workspaceIdForContextKey(contextKey: string) {
  return `context:${contextKey}`;
}

export function workspaceIdForScope(scope: AgentSessionScope) {
  return workspaceIdForContextKey(contextKeyForScope(scope));
}

export function scopeForSnapshot(
  snapshot: AgentProblemSnapshot,
): AgentSessionScope {
  return snapshot.kind === "problem"
    ? {
        kind: "topic",
        topicId: snapshot.topicId,
        topicTitle: snapshot.title,
      }
    : {
        kind: "page",
        pageId: snapshot.topicId,
        pageTitle: snapshot.title,
      };
}

export function sanitizeWorkspaceName(name: string) {
  return Array.from(name.replace(/\s+/g, " ").trim())
    .slice(0, WORKSPACE_NAME_MAX_LENGTH)
    .join("");
}

export function sessionTitleFromPrompt(text: string, fallback: string) {
  const value = text.replace(/\s+/g, " ").trim();
  if (!value) return fallback.trim() || "新会话";
  const chars = Array.from(value);
  return chars.length > SESSION_TITLE_MAX_LENGTH
    ? `${chars.slice(0, SESSION_TITLE_MAX_LENGTH).join("")}…`
    : value;
}

export function createContextWorkspace(
  snapshot: AgentProblemSnapshot,
  now = Date.now(),
): AgentWorkspace {
  const contextKey = contextKeyForSnapshot(snapshot);
  const title = snapshot.title.trim() || "未命名工作区";
  return {
    schemaVersion: 1,
    id: workspaceIdForContextKey(contextKey),
    name: title,
    kind: snapshot.kind === "problem" ? "topic" : "page",
    contextKey,
    contextTitle: title,
    createdAt: now,
    updatedAt: now,
    lastSessionId: null,
  };
}

export function createCustomWorkspace(
  name: string,
  now = Date.now(),
): AgentWorkspace {
  return {
    schemaVersion: 1,
    id: randomWorkspaceId(now),
    name: sanitizeWorkspaceName(name) || "新工作区",
    kind: "custom",
    contextKey: null,
    contextTitle: null,
    createdAt: now,
    updatedAt: now,
    lastSessionId: null,
  };
}

export function normalizeSessionWorkspaceId(session: AgentSession) {
  return session.workspaceId || workspaceIdForScope(session.scope);
}

export function sessionsInWorkspace(
  sessions: AgentSession[],
  workspaceId: string,
) {
  return sessions.filter(
    (session) => normalizeSessionWorkspaceId(session) === workspaceId,
  );
}

export function sortSessionsForeground(sessions: AgentSession[]) {
  return [...sessions].sort((left, right) => {
    const pinDelta = Number(Boolean(right.pinned)) - Number(Boolean(left.pinned));
    if (pinDelta !== 0) return pinDelta;
    if (right.updatedAt !== left.updatedAt) {
      return right.updatedAt - left.updatedAt;
    }
    return right.createdAt - left.createdAt;
  });
}

export function foregroundSessionForWorkspace(
  sessions: AgentSession[],
  workspace: Pick<AgentWorkspace, "lastSessionId">,
) {
  const sorted = sortSessionsForeground(sessions);
  if (sorted.length === 0) return null;
  return (
    sorted.find((session) => session.id === workspace.lastSessionId) ??
    sorted[0]
  );
}

export function mergeWorkspacesWithSessions(
  stored: AgentWorkspace[],
  sessions: AgentSession[],
) {
  const map = new Map<string, AgentWorkspace>();
  for (const workspace of stored) {
    if (!map.has(workspace.id)) map.set(workspace.id, { ...workspace });
  }
  for (const session of sessions) {
    const workspaceId = normalizeSessionWorkspaceId(session);
    if (map.has(workspaceId)) continue;
    const contextKey = contextKeyForScope(session.scope);
    const title =
      session.scope.kind === "topic"
        ? session.scope.topicTitle
        : session.scope.pageTitle;
    map.set(workspaceId, {
      schemaVersion: 1,
      id: workspaceId,
      name: title.trim() || "未命名工作区",
      kind: session.scope.kind,
      contextKey,
      contextTitle: title.trim() || null,
      createdAt: session.createdAt,
      updatedAt: session.updatedAt,
      lastSessionId: null,
    });
  }
  for (const workspace of map.values()) {
    const workspaceSessions = sessionsInWorkspace(sessions, workspace.id);
    if (workspaceSessions.length === 0) {
      workspace.lastSessionId = null;
      continue;
    }
    if (
      !workspace.lastSessionId ||
      !workspaceSessions.some(
        (session) => session.id === workspace.lastSessionId,
      )
    ) {
      const latest = [...workspaceSessions].sort(
        (left, right) => right.updatedAt - left.updatedAt,
      )[0];
      workspace.lastSessionId = latest?.id ?? null;
    }
    workspace.updatedAt = Math.max(
      workspace.updatedAt,
      ...workspaceSessions.map((session) => session.updatedAt),
    );
  }
  return [...map.values()];
}

export function ensureContextWorkspace(
  workspaces: AgentWorkspace[],
  snapshot: AgentProblemSnapshot,
  now = Date.now(),
) {
  const contextKey = contextKeyForSnapshot(snapshot);
  const id = workspaceIdForContextKey(contextKey);
  const title = snapshot.title.trim() || "未命名工作区";
  const existing = workspaces.find((workspace) => workspace.id === id);
  if (existing) {
    if (existing.contextTitle === title) {
      return { workspaces, workspace: existing, created: false };
    }
    const next: AgentWorkspace = {
      ...existing,
      name:
        !existing.name || existing.name === existing.contextTitle
          ? title
          : existing.name,
      contextTitle: title,
    };
    return {
      workspaces: workspaces.map((workspace) =>
        workspace.id === id ? next : workspace,
      ),
      workspace: next,
      created: false,
    };
  }
  const created = createContextWorkspace(snapshot, now);
  return {
    workspaces: [...workspaces, created],
    workspace: created,
    created: true,
  };
}

export function sortWorkspacesForDisplay(
  workspaces: AgentWorkspace[],
  currentContextKey: string | null,
) {
  return [...workspaces].sort((left, right) => {
    const leftCurrent =
      left.contextKey !== null && left.contextKey === currentContextKey ? 1 : 0;
    const rightCurrent =
      right.contextKey !== null && right.contextKey === currentContextKey
        ? 1
        : 0;
    if (leftCurrent !== rightCurrent) return rightCurrent - leftCurrent;
    if (right.updatedAt !== left.updatedAt) {
      return right.updatedAt - left.updatedAt;
    }
    return left.name.localeCompare(right.name, "zh-CN");
  });
}
