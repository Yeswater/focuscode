import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  resetPersistenceQueueForTests,
  saveDocument,
} from "../lib/persistence";
import {
  createAgentSession,
  deleteAgentSession,
  listAgentSessions,
  listAgentWorkspaces,
  saveAgentSession,
  saveAgentWorkspaces,
} from "./store";
import type { AgentWorkspace } from "./types";

function deleteDatabase(name: string) {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error(`数据库 ${name} 被占用`));
  });
}

beforeEach(async () => {
  resetPersistenceQueueForTests();
  await deleteDatabase("focuscode-agent");
});

test("Agent 会话会持久化 workspaceId，并兼容旧会话自动补全", async () => {
  const created = createAgentSession({
    scope: {
      kind: "topic",
      topicId: "two-sum",
      topicTitle: "两数之和",
    },
    model: "deepseek-flash",
    workspaceId: "custom:interview",
  });
  created.id = "session-created-1234";
  await saveAgentSession(created);

  await saveDocument("agent", "session:legacy-session", {
    schemaVersion: 1,
    id: "legacy-session",
    title: "旧会话",
    mode: "coach",
    scope: {
      kind: "page",
      pageId: "page:home",
      pageTitle: "今日计划",
    },
    model: "deepseek-flash",
    createdAt: 1,
    updatedAt: 2,
    events: [],
    proposals: [],
  });

  const sessions = await listAgentSessions();
  assert.equal(sessions.length, 2);
  assert.equal(
    sessions.find((item) => item.id === "session-created-1234")?.workspaceId,
    "custom:interview",
  );
  assert.equal(
    sessions.find((item) => item.id === "legacy-session")?.workspaceId,
    "context:page:home",
  );

  await deleteAgentSession("session-created-1234");
  assert.equal(
    (await listAgentSessions()).some(
      (item) => item.id === "session-created-1234",
    ),
    false,
  );
});

test("Agent 工作区注册表可持久化，并过滤损坏条目", async () => {
  const workspace: AgentWorkspace = {
    schemaVersion: 1,
    id: "custom:workspace",
    name: "面试冲刺",
    kind: "custom",
    contextKey: null,
    contextTitle: null,
    createdAt: 10,
    updatedAt: 20,
    lastSessionId: null,
  };
  await saveAgentWorkspaces([workspace, workspace]);
  assert.deepEqual(await listAgentWorkspaces(), [workspace]);

  await saveDocument("agent", "workspaces", {
    schemaVersion: 1,
    workspaces: [
      workspace,
      { ...workspace, id: "broken", kind: "unknown" },
      { ...workspace, id: "custom:workspace", name: "重复项" },
    ],
  });
  assert.deepEqual(await listAgentWorkspaces(), [workspace]);
});
