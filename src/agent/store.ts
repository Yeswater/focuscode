import {
  deleteDocument,
  preloadArea,
  saveDocument,
} from "../lib/persistence";
import type {
  AgentSession,
  AgentSessionMode,
  AgentSessionScope,
  AgentWorkspace,
} from "./types";
import {
  normalizeSessionWorkspaceId,
  workspaceIdForScope,
} from "./workspaces";

const SESSION_PREFIX = "session:";
const WORKSPACE_REGISTRY = "workspaces";
export const AGENT_STORE_CHANGED_EVENT = "focuscode:agent-store-changed";

function notifyAgentStoreChanged() {
  if (typeof window !== "undefined") {
    window.dispatchEvent(new Event(AGENT_STORE_CHANGED_EVENT));
  }
}

function sessionDocumentName(id: string) {
  if (!/^[a-zA-Z0-9_-]{8,80}$/.test(id)) {
    throw new Error("Agent 会话编号无效。");
  }
  return `${SESSION_PREFIX}${id}`;
}

function isAgentSession(value: unknown): value is AgentSession {
  if (!value || typeof value !== "object") return false;
  const session = value as Partial<AgentSession>;
  return (
    session.schemaVersion === 1 &&
    typeof session.id === "string" &&
    (session.workspaceId === undefined ||
      typeof session.workspaceId === "string") &&
    (session.pinned === undefined || typeof session.pinned === "boolean") &&
    typeof session.title === "string" &&
    (session.mode === "coach" || session.mode === "solution") &&
    ((session.scope?.kind === "topic" &&
      typeof session.scope.topicId === "string" &&
      typeof session.scope.topicTitle === "string") ||
      (session.scope?.kind === "page" &&
        typeof session.scope.pageId === "string" &&
        typeof session.scope.pageTitle === "string")) &&
    Array.isArray(session.events) &&
    Array.isArray(session.proposals)
  );
}

function isAgentWorkspace(value: unknown): value is AgentWorkspace {
  if (!value || typeof value !== "object") return false;
  const workspace = value as Partial<AgentWorkspace>;
  return (
    workspace.schemaVersion === 1 &&
    typeof workspace.id === "string" &&
    workspace.id.length > 0 &&
    typeof workspace.name === "string" &&
    workspace.name.length > 0 &&
    (workspace.kind === "topic" ||
      workspace.kind === "page" ||
      workspace.kind === "custom") &&
    (workspace.contextKey === null ||
      typeof workspace.contextKey === "string") &&
    (workspace.contextTitle === null ||
      typeof workspace.contextTitle === "string") &&
    typeof workspace.createdAt === "number" &&
    typeof workspace.updatedAt === "number" &&
    (workspace.lastSessionId === null ||
      typeof workspace.lastSessionId === "string")
  );
}

function normalizeAgentSession(session: AgentSession): AgentSession {
  return {
    ...session,
    workspaceId: normalizeSessionWorkspaceId(session),
  };
}

export function createAgentSession(input: {
  scope: AgentSessionScope;
  model: string;
  mode?: AgentSessionMode;
  workspaceId?: string;
}): AgentSession {
  const now = Date.now();
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${now}-${Math.random().toString(36).slice(2)}`;
  return {
    schemaVersion: 1,
    id: random,
    workspaceId: input.workspaceId ?? workspaceIdForScope(input.scope),
    title:
      input.scope.kind === "topic"
        ? input.scope.topicTitle
        : input.scope.pageTitle,
    mode: input.mode ?? "coach",
    scope: input.scope,
    model: input.model,
    createdAt: now,
    updatedAt: now,
    events: [],
    proposals: [],
  };
}

export async function listAgentSessions() {
  const area = await preloadArea("agent");
  return Object.entries(area.documents)
    .filter(
      ([name, value]) =>
        name.startsWith(SESSION_PREFIX) && isAgentSession(value),
    )
    .map(([, value]) => normalizeAgentSession(value as AgentSession))
    .sort((left, right) => right.updatedAt - left.updatedAt);
}

export async function saveAgentSession(session: AgentSession) {
  const updated: AgentSession = {
    ...session,
    workspaceId: normalizeSessionWorkspaceId(session),
    updatedAt: Date.now(),
  };
  await saveDocument("agent", sessionDocumentName(session.id), updated);
  notifyAgentStoreChanged();
  return updated;
}

export async function deleteAgentSession(sessionId: string) {
  await deleteDocument("agent", sessionDocumentName(sessionId));
  notifyAgentStoreChanged();
}

export async function listAgentWorkspaces(): Promise<AgentWorkspace[]> {
  const area = await preloadArea("agent");
  const raw = area.documents[WORKSPACE_REGISTRY];
  if (!raw || typeof raw !== "object") return [];
  const registry = raw as { schemaVersion?: unknown; workspaces?: unknown };
  if (registry.schemaVersion !== 1 || !Array.isArray(registry.workspaces)) {
    return [];
  }
  const seen = new Set<string>();
  const workspaces: AgentWorkspace[] = [];
  for (const item of registry.workspaces) {
    if (!isAgentWorkspace(item) || seen.has(item.id)) continue;
    seen.add(item.id);
    workspaces.push(item);
  }
  return workspaces;
}

export async function saveAgentWorkspaces(workspaces: AgentWorkspace[]) {
  await saveDocument("agent", WORKSPACE_REGISTRY, {
    schemaVersion: 1,
    workspaces,
  });
  notifyAgentStoreChanged();
}
