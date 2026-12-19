import {
  deleteDocument,
  preloadArea,
  saveDocument,
} from "../lib/persistence";
import type { AgentSession, AgentSessionMode } from "./types";
import type { AgentSessionScope } from "./types";

const SESSION_PREFIX = "session:";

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

export function createAgentSession(input: {
  scope: AgentSessionScope;
  model: string;
  mode?: AgentSessionMode;
}): AgentSession {
  const now = Date.now();
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${now}-${Math.random().toString(36).slice(2)}`;
  return {
    schemaVersion: 1,
    id: random,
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
    .map(([, value]) => value as AgentSession)
    .sort((left, right) => right.updatedAt - left.updatedAt);
}

export async function saveAgentSession(session: AgentSession) {
  const updated = { ...session, updatedAt: Date.now() };
  await saveDocument("agent", sessionDocumentName(session.id), updated);
  return updated;
}

export async function deleteAgentSession(sessionId: string) {
  await deleteDocument("agent", sessionDocumentName(sessionId));
}
