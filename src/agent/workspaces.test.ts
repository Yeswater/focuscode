import assert from "node:assert/strict";
import { test } from "node:test";
import type { AgentProblemSnapshot } from "./surface";
import type { AgentSession } from "./types";
import {
  contextKeyForScope,
  contextKeyForSnapshot,
  createContextWorkspace,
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
  workspaceIdForContextKey,
  workspaceIdForScope,
} from "./workspaces";

function problemSnapshot(
  topicId: string,
  title: string,
): AgentProblemSnapshot {
  return {
    kind: "problem",
    platform: "local",
    topicId,
    title,
    difficulty: "Easy",
    pattern: "哈希表",
    prompt: "题面",
    clarifyQuestions: [],
    starterCode: "",
    code: "",
    revision: 0,
    lastRun: null,
    capabilities: {
      localRun: true,
      applyEdit: true,
      referenceSolution: true,
    },
  };
}

function pageSnapshot(pageId: string, title: string): AgentProblemSnapshot {
  return {
    kind: "page",
    platform: "local",
    topicId: pageId,
    title,
    difficulty: "",
    pattern: "应用页面",
    prompt: "页面概况",
    clarifyQuestions: [],
    starterCode: "",
    code: "",
    revision: 0,
    lastRun: null,
    capabilities: {
      localRun: false,
      applyEdit: false,
      referenceSolution: false,
    },
  };
}

function session(
  id: string,
  overrides: Partial<AgentSession> = {},
): AgentSession {
  return {
    schemaVersion: 1,
    id,
    title: id,
    mode: "coach",
    scope: {
      kind: "topic",
      topicId: "two-sum",
      topicTitle: "两数之和",
    },
    model: "deepseek-flash",
    createdAt: 100,
    updatedAt: 100,
    events: [],
    proposals: [],
    ...overrides,
  };
}

test("问题与页面会生成稳定且互不冲突的上下标识", () => {
  const problem = problemSnapshot("two-sum", "两数之和");
  const page = pageSnapshot("page:home", "今日计划");
  const rawPage = pageSnapshot("patterns", "速查手册");

  assert.equal(contextKeyForSnapshot(problem), "topic:two-sum");
  assert.equal(contextKeyForSnapshot(page), "page:home");
  assert.equal(contextKeyForSnapshot(rawPage), "page:patterns");
  assert.equal(workspaceIdForContextKey("topic:two-sum"), "context:topic:two-sum");

  const scope = scopeForSnapshot(problem);
  assert.equal(contextKeyForScope(scope), "topic:two-sum");
  assert.equal(workspaceIdForScope(scope), "context:topic:two-sum");
});

test("上下文工作区自动创建、复用，并保留用户手动改过的名称", () => {
  const problem = problemSnapshot("two-sum", "两数之和");
  const created = createContextWorkspace(problem, 10);
  assert.equal(created.id, "context:topic:two-sum");
  assert.equal(created.kind, "topic");
  assert.equal(created.name, "两数之和");

  const first = ensureContextWorkspace([], problem, 20);
  assert.equal(first.created, true);
  assert.equal(first.workspaces.length, 1);

  const reused = ensureContextWorkspace(first.workspaces, problem, 30);
  assert.equal(reused.created, false);
  assert.equal(reused.workspaces, first.workspaces);

  const renamed = reused.workspaces.map((workspace) => ({
    ...workspace,
    name: "面试冲刺",
  }));
  const movedTitle = ensureContextWorkspace(
    renamed,
    problemSnapshot("two-sum", "两数之和 II"),
    40,
  );
  assert.equal(movedTitle.workspace.name, "面试冲刺");
  assert.equal(movedTitle.workspace.contextTitle, "两数之和 II");

  const autoNamed = ensureContextWorkspace(
    first.workspaces,
    problemSnapshot("two-sum", "两数之和 II"),
    40,
  );
  assert.equal(autoNamed.workspace.name, "两数之和 II");
  assert.equal(autoNamed.workspace.contextTitle, "两数之和 II");
});

test("自定义工作区会清理名称，并生成独立标识", () => {
  assert.equal(sanitizeWorkspaceName("  动态规划   专项  "), "动态规划 专项");
  assert.equal(sanitizeWorkspaceName("题".repeat(80)).length, 48);

  const first = createCustomWorkspace("  面试冲刺  ", 100);
  const second = createCustomWorkspace("  ", 100);
  assert.equal(first.kind, "custom");
  assert.equal(first.name, "面试冲刺");
  assert.equal(first.contextKey, null);
  assert.match(first.id, /^custom:/);
  assert.notEqual(first.id, second.id);
  assert.equal(second.name, "新工作区");

  assert.equal(sessionTitleFromPrompt("  请帮我   分析这道题  ", "题目"), "请帮我 分析这道题");
  assert.equal(sessionTitleFromPrompt("", "两数之和"), "两数之和");
  assert.equal(
    sessionTitleFromPrompt("一".repeat(40), "题目").length,
    31,
  );
});

test("置顶会话优先，其余按最近更新时间排序", () => {
  const sessions = [
    session("older-pinned", { pinned: true, updatedAt: 100 }),
    session("latest", { updatedAt: 400 }),
    session("newer-pinned", { pinned: true, updatedAt: 300 }),
    session("middle", { updatedAt: 200 }),
  ];

  assert.deepEqual(
    sortSessionsForeground(sessions).map((item) => item.id),
    ["newer-pinned", "older-pinned", "latest", "middle"],
  );
});

test("关联工作区优先展示最后一次使用的会话，否则展示最近会话", () => {
  const older = session("older", { updatedAt: 100 });
  const latest = session("latest", { updatedAt: 300 });

  assert.equal(
    foregroundSessionForWorkspace([older, latest], {
      lastSessionId: "older",
    })?.id,
    "older",
  );
  assert.equal(
    foregroundSessionForWorkspace([older, latest], {
      lastSessionId: "missing",
    })?.id,
    "latest",
  );
  assert.equal(
    foregroundSessionForWorkspace([], { lastSessionId: null }),
    null,
  );
});

test("旧会话没有 workspaceId 时会自动归入上下文工作区并修复 lastSessionId", () => {
  const legacyTopics = [
    session("legacy-one", {
      scope: {
        kind: "topic",
        topicId: "two-sum",
        topicTitle: "两数之和",
      },
      updatedAt: 100,
    }),
    session("legacy-two", {
      scope: {
        kind: "topic",
        topicId: "two-sum",
        topicTitle: "两数之和",
      },
      updatedAt: 300,
    }),
    session("legacy-page", {
      id: "legacy-page-1234",
      scope: {
        kind: "page",
        pageId: "page:home",
        pageTitle: "今日计划",
      },
      updatedAt: 200,
    }),
  ];

  const workspaces = mergeWorkspacesWithSessions([], legacyTopics);
  assert.equal(workspaces.length, 2);
  const topicWorkspace = workspaces.find(
    (workspace) => workspace.id === "context:topic:two-sum",
  );
  assert.ok(topicWorkspace);
  assert.equal(topicWorkspace.kind, "topic");
  assert.equal(topicWorkspace.name, "两数之和");
  assert.equal(topicWorkspace.lastSessionId, "legacy-two");
  assert.equal(topicWorkspace.updatedAt, 300);
  assert.equal(
    sessionsInWorkspace(legacyTopics, "context:page:home")[0]?.id,
    "legacy-page-1234",
  );

  const withStalePointer = mergeWorkspacesWithSessions(
    [{ ...topicWorkspace, lastSessionId: "deleted-session" }],
    legacyTopics,
  );
  assert.equal(
    withStalePointer.find(
      (workspace) => workspace.id === "context:topic:two-sum",
    )?.lastSessionId,
    "legacy-two",
  );
});

test("工作区列表把当前上下文置顶，其余按更新时间倒序", () => {
  const workspaces = [
    createCustomWorkspace("较旧", 100),
    {
      ...createContextWorkspace(problemSnapshot("two-sum", "两数之和"), 50),
      updatedAt: 50,
    },
    {
      ...createContextWorkspace(pageSnapshot("page:home", "今日计划"), 200),
      updatedAt: 200,
    },
    createCustomWorkspace("较新", 300),
  ];

  assert.deepEqual(
    sortWorkspacesForDisplay(workspaces, "topic:two-sum").map(
      (workspace) => workspace.name,
    ),
    ["两数之和", "较新", "今日计划", "较旧"],
  );
});
