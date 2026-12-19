import assert from "node:assert/strict";
import test from "node:test";
import {
  activateTab,
  canGoBackInTabs,
  canGoForwardInTabs,
  closeTab,
  contextTabForAgent,
  createTabCollection,
  mostRecentAgentTabId,
  navigateTabsBack,
  navigateTabsForward,
  openNewAgentTab,
  openRecentPage,
  openTab,
  tabIdForLocation,
  tabTitleForLocation,
  updateActiveTabLocation,
  updateTabLocation,
  type AppLocation,
  type WorkspaceSession,
} from "./app-tabs";

const baseWorkspace: WorkspaceSession = {
  problemId: "leetcode:two-sum",
  topicId: "two-sum",
  mode: "guided",
  sessionKind: "focused",
  initialStep: "understand",
  key: 0,
};

function location(
  overrides: Partial<AppLocation> = {},
): AppLocation {
  return {
    view: "home",
    workspace: { ...baseWorkspace },
    mockActive: false,
    mockDuration: 45,
    ...overrides,
  };
}

function workspaceLocation(
  changes: Partial<WorkspaceSession> = {},
  overrides: Partial<AppLocation> = {},
): AppLocation {
  return location({
    view: "workspace",
    workspace: { ...baseWorkspace, ...changes },
    ...overrides,
  });
}

function activeTabId(collection: ReturnType<typeof createTabCollection>) {
  return collection.activeTabId;
}

test("tab ids separate problem sources, canonical problems, and patterns", () => {
  const leetcodeProblems = location({
    view: "problems",
    problemSource: "leetcode",
  });
  const nowCoderProblems = location({
    view: "problems",
    problemSource: "nowcoder",
  });
  const leetcodeProblem = workspaceLocation({
    problemId: "leetcode:two-sum",
    topicId: "two-sum",
    mode: "leetcode",
  });
  const nowCoderProblem = workspaceLocation({
    problemId: "nowcoder:question-uuid",
    topicId: "question-uuid",
    mode: "nowcoder",
  });
  const anotherProblem = workspaceLocation({
    problemId: "leetcode:longest-substring",
    topicId: "longest-substring",
  });
  const patternsList = location({ view: "patterns" });
  const patternOne = location({
    view: "patterns",
    patternSelection: "hash",
  });

  assert.equal(tabIdForLocation(leetcodeProblems), "problems:leetcode");
  assert.equal(tabIdForLocation(nowCoderProblems), "problems:nowcoder");
  assert.notEqual(
    tabIdForLocation(leetcodeProblems),
    tabIdForLocation(nowCoderProblems),
  );
  assert.equal(
    tabIdForLocation(leetcodeProblem),
    "problem:leetcode:two-sum",
  );
  assert.equal(
    tabIdForLocation(nowCoderProblem),
    "problem:nowcoder:question-uuid",
  );
  assert.notEqual(
    tabIdForLocation(leetcodeProblem),
    tabIdForLocation(anotherProblem),
  );
  assert.notEqual(
    tabIdForLocation(patternsList),
    tabIdForLocation(patternOne),
  );
  assert.equal(tabIdForLocation(location({ view: "agent" })), "view:agent");
  assert.equal(
    tabIdForLocation(
      location({ view: "agent", agentInstanceId: "new-1" }),
    ),
    "agent:new-1",
  );
});

test("one canonical problem reuses the same tab across practice modes", () => {
  const guided = workspaceLocation({ mode: "guided" });
  const leetcode = workspaceLocation(
    { mode: "leetcode" },
    { leetcodeTarget: { slug: "two-sum", title: "两数之和" } },
  );
  const nowcoderMode = workspaceLocation({ mode: "nowcoder" });

  assert.equal(tabIdForLocation(guided), "problem:leetcode:two-sum");
  assert.equal(tabIdForLocation(leetcode), "problem:leetcode:two-sum");
  assert.equal(tabIdForLocation(nowcoderMode), "problem:leetcode:two-sum");

  let tabs = createTabCollection(location());
  tabs = openTab(tabs, guided);
  tabs = openTab(tabs, leetcode);

  assert.deepEqual(
    tabs.tabs.map((tab) => tab.id),
    ["view:home", "problem:leetcode:two-sum"],
  );
  assert.equal(
    tabs.tabs.find((tab) => tab.id === "problem:leetcode:two-sum")
      ?.location.workspace.mode,
    "leetcode",
  );
});

test("opening pages creates tabs, reuses existing pages, and keeps tab history", () => {
  const home = location();
  const list = location({
    view: "problems",
    problemSource: "leetcode",
  });
  const problem = workspaceLocation(
    { mode: "leetcode" },
    { leetcodeTarget: { slug: "two-sum", title: "两数之和" } },
  );

  let tabs = createTabCollection(home);
  assert.equal(activeTabId(tabs), "view:home");
  assert.equal(canGoBackInTabs(tabs), false);

  tabs = openTab(tabs, list);
  tabs = openTab(tabs, problem);
  assert.deepEqual(
    tabs.tabs.map((tab) => tab.id),
    ["view:home", "problems:leetcode", "problem:leetcode:two-sum"],
  );
  assert.equal(activeTabId(tabs), "problem:leetcode:two-sum");
  assert.equal(canGoBackInTabs(tabs), true);

  tabs = openTab(tabs, list);
  assert.equal(tabs.tabs.length, 3);
  assert.equal(activeTabId(tabs), "problems:leetcode");

  tabs = navigateTabsBack(tabs);
  assert.equal(activeTabId(tabs), "problem:leetcode:two-sum");
  assert.equal(canGoForwardInTabs(tabs), true);

  tabs = navigateTabsForward(tabs);
  assert.equal(activeTabId(tabs), "problems:leetcode");
});

test("activating and updating a tab do not duplicate history entries", () => {
  const home = location();
  const list = location({
    view: "problems",
    problemSource: "leetcode",
  });
  const practice = workspaceLocation();
  let tabs = createTabCollection(home);
  tabs = openTab(tabs, list);
  tabs = openTab(tabs, practice);

  const updated = updateActiveTabLocation(tabs, {
    ...practice,
    workspace: { ...practice.workspace, initialStep: "code", key: 1 },
  });
  assert.deepEqual(updated.history, tabs.history);
  assert.equal(updated.historyIndex, tabs.historyIndex);
  assert.equal(updated.tabs.at(-1)?.location.workspace.initialStep, "code");

  const reactivated = activateTab(updated, "view:home");
  assert.equal(reactivated.activeTabId, "view:home");
  assert.equal(reactivated.history.at(-1), "view:home");
});

test("updating a background tab keeps the active tab and history unchanged", () => {
  const home = location();
  const list = location({
    view: "problems",
    problemSource: "leetcode",
  });
  const practiceOne = workspaceLocation();
  const practiceTwo = workspaceLocation({
    problemId: "leetcode:longest-substring",
    topicId: "longest-substring",
  });
  let tabs = createTabCollection(home);
  tabs = openTab(tabs, list);
  tabs = openTab(tabs, practiceOne);
  tabs = openTab(tabs, practiceTwo);
  tabs = activateTab(tabs, tabIdForLocation(list));

  const secondId = tabIdForLocation(practiceTwo);
  const updated = updateTabLocation(tabs, secondId, {
    ...practiceTwo,
    workspace: { ...practiceTwo.workspace, initialStep: "code" },
  });
  assert.notEqual(updated, tabs);
  assert.equal(updated.activeTabId, "problems:leetcode");
  assert.deepEqual(updated.history, tabs.history);
  assert.equal(updated.historyIndex, tabs.historyIndex);
  assert.equal(
    updated.tabs.find((tab) => tab.id === secondId)?.location.workspace
      .initialStep,
    "code",
  );
  assert.equal(updateTabLocation(updated, secondId, home), updated);
});

test("closing tabs chooses a neighbor, preserves inactive tabs, and falls back to home", () => {
  const home = location();
  const list = location({
    view: "problems",
    problemSource: "leetcode",
  });
  const problem = workspaceLocation(
    { mode: "leetcode" },
    { leetcodeTarget: { slug: "two-sum", title: "两数之和" } },
  );
  let tabs = createTabCollection(home);
  tabs = openTab(tabs, list);
  tabs = openTab(tabs, problem);

  const closeInactive = closeTab(tabs, "problems:leetcode", home);
  assert.deepEqual(
    closeInactive.tabs.map((tab) => tab.id),
    ["view:home", "problem:leetcode:two-sum"],
  );
  assert.equal(closeInactive.activeTabId, "problem:leetcode:two-sum");
  assert.equal(closeInactive.historyIndex, 1);

  const closeActive = closeTab(
    closeInactive,
    "problem:leetcode:two-sum",
    home,
  );
  assert.deepEqual(closeActive.tabs.map((tab) => tab.id), ["view:home"]);
  assert.equal(closeActive.activeTabId, "view:home");

  const fallback = closeTab(
    createTabCollection(problem),
    "problem:leetcode:two-sum",
    home,
  );
  assert.equal(fallback.activeTabId, "view:home");
  assert.equal(fallback.tabs.length, 1);
});

test("tab titles reflect the current page and workspace", () => {
  const resolveTopic = (topicId: string) =>
    topicId === "two-sum" ? "两数之和" : topicId;

  assert.equal(
    tabTitleForLocation(location({ view: "home" }), resolveTopic),
    "今日",
  );
  assert.equal(
    tabTitleForLocation(
      location({ view: "problems", problemSource: "leetcode" }),
      resolveTopic,
    ),
    "LeetCode 题库",
  );
  assert.equal(
    tabTitleForLocation(
      location({ view: "problems", problemSource: "nowcoder" }),
      resolveTopic,
    ),
    "牛客题库",
  );
  assert.equal(
    tabTitleForLocation(
      workspaceLocation(
        { mode: "leetcode" },
        { leetcodeTarget: { slug: "two-sum", title: "两数之和" } },
      ),
      resolveTopic,
    ),
    "两数之和",
  );
  assert.equal(
    tabTitleForLocation(workspaceLocation(), resolveTopic),
    "两数之和",
  );
  assert.equal(
    tabTitleForLocation(
      location({ view: "mock", mockActive: true }),
      resolveTopic,
    ),
    "模拟面试 · 两数之和",
  );
  assert.equal(
    tabTitleForLocation(
      location({ view: "patterns", patternSelection: "hash" }),
      resolveTopic,
    ),
    "题型速查 · hash",
  );
  assert.equal(
    tabTitleForLocation(location({ view: "agent" }), resolveTopic),
    "Agent",
  );
});

test("agent page shares one tab and keeps the most recent non-agent page as context", () => {
  const home = location();
  const practice = workspaceLocation({
    problemId: "leetcode:longest-substring",
    topicId: "longest-substring",
  });
  const agent = location({ view: "agent" });

  let tabs = createTabCollection(agent);
  assert.equal(contextTabForAgent(tabs), null);

  tabs = openTab(tabs, home);
  assert.equal(contextTabForAgent(tabs)?.id, "view:home");

  tabs = openTab(tabs, practice);
  tabs = openTab(tabs, agent);
  assert.equal(activeTabId(tabs), "view:agent");
  assert.equal(
    contextTabForAgent(tabs)?.id,
    "problem:leetcode:longest-substring",
  );

  tabs = openTab(tabs, agent);
  assert.equal(
    tabs.tabs.filter((tab) => tab.id === "view:agent").length,
    1,
  );

  tabs = activateTab(tabs, "view:home");
  assert.equal(contextTabForAgent(tabs)?.id, "view:home");

  tabs = activateTab(tabs, "view:agent");
  assert.equal(contextTabForAgent(tabs)?.id, "view:home");
});

test("recent pages keep MRU order, retain closed pages, and can reopen them", () => {
  const home = location();
  const list = location({
    view: "problems",
    problemSource: "leetcode",
  });
  const problem = workspaceLocation(
    { mode: "leetcode" },
    { leetcodeTarget: { slug: "two-sum", title: "两数之和" } },
  );

  let tabs = createTabCollection(home);
  tabs = openTab(tabs, list);
  tabs = openTab(tabs, problem);
  assert.deepEqual(
    tabs.recentPages.map((item) => item.tabId),
    ["problem:leetcode:two-sum", "problems:leetcode", "view:home"],
  );

  tabs = activateTab(tabs, "view:home");
  assert.deepEqual(
    tabs.recentPages.map((item) => item.tabId),
    ["view:home", "problem:leetcode:two-sum", "problems:leetcode"],
  );

  tabs = navigateTabsBack(tabs);
  assert.equal(tabs.activeTabId, "problem:leetcode:two-sum");
  assert.deepEqual(
    tabs.recentPages.map((item) => item.tabId),
    ["problem:leetcode:two-sum", "view:home", "problems:leetcode"],
  );

  tabs = closeTab(tabs, "problems:leetcode", home);
  assert.equal(
    tabs.recentPages.some((item) => item.tabId === "problems:leetcode"),
    true,
  );
  assert.equal(
    tabs.tabs.some((tab) => tab.id === "problems:leetcode"),
    false,
  );

  tabs = openRecentPage(tabs, "problems:leetcode");
  assert.equal(tabs.activeTabId, "problems:leetcode");
  assert.equal(
    tabs.tabs.some((tab) => tab.id === "problems:leetcode"),
    true,
  );
  assert.equal(tabs.recentPages[0]?.tabId, "problems:leetcode");
});

test("Cmd+N creates independent fresh Agent tabs and Cmd+B can return to the latest", () => {
  const home = location();
  let tabs = createTabCollection(home);
  tabs = openNewAgentTab(tabs, home, "new-1");
  tabs = openNewAgentTab(tabs, home, "new-2");

  assert.deepEqual(
    tabs.tabs.map((tab) => tab.id),
    ["view:home", "agent:new-1", "agent:new-2"],
  );
  assert.equal(tabs.activeTabId, "agent:new-2");
  assert.equal(
    tabs.tabs.find((tab) => tab.id === "agent:new-2")?.location
      .agentStartNewSession,
    true,
  );

  tabs = openTab(tabs, home);
  assert.equal(mostRecentAgentTabId(tabs), "agent:new-2");
  assert.equal(contextTabForAgent(tabs)?.id, "view:home");
});
