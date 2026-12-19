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
} from "./app-tabs";

function location(
  overrides: Partial<AppLocation> = {},
): AppLocation {
  return {
    view: "home",
    workspace: {
      topicId: "two-sum",
      kind: "focused",
      initialStep: "understand",
      key: 0,
    },
    mockActive: false,
    mockDuration: 45,
    ...overrides,
  };
}

function activeTabId(collection: ReturnType<typeof createTabCollection>) {
  return collection.activeTabId;
}

test("tab ids separate platform lists, problem pages, practice topics, and patterns", () => {
  const leetcodeList = location({ view: "leetcode" });
  const leetcodeProblem = location({
    view: "leetcode",
    leetcodeTarget: { slug: "two-sum", title: "两数之和" },
  });
  const nowCoderList = location({ view: "nowcoder" });
  const nowCoderProblem = location({
    view: "nowcoder",
    nowcoderTarget: {
      uuid: "question-uuid",
      questionId: 1,
      title: "反转链表",
    },
  });
  const practiceOne = location({ view: "practice" });
  const practiceTwo = location({
    view: "practice",
    workspace: {
      topicId: "longest-substring",
      kind: "focused",
      initialStep: "understand",
      key: 0,
    },
  });
  const patternsList = location({ view: "patterns" });
  const patternOne = location({
    view: "patterns",
    patternSelection: "hash",
  });

  assert.equal(tabIdForLocation(leetcodeList), "leetcode:list");
  assert.equal(tabIdForLocation(leetcodeProblem), "leetcode:problem:two-sum");
  assert.notEqual(
    tabIdForLocation(leetcodeList),
    tabIdForLocation(leetcodeProblem),
  );
  assert.equal(tabIdForLocation(nowCoderList), "nowcoder:list");
  assert.equal(
    tabIdForLocation(nowCoderProblem),
    "nowcoder:problem:question-uuid",
  );
  assert.notEqual(
    tabIdForLocation(nowCoderList),
    tabIdForLocation(nowCoderProblem),
  );
  assert.notEqual(
    tabIdForLocation(practiceOne),
    tabIdForLocation(practiceTwo),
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

test("opening pages creates tabs, reuses existing pages, and keeps tab history", () => {
  const home = location();
  const list = location({ view: "leetcode" });
  const problem = location({
    view: "leetcode",
    leetcodeTarget: { slug: "two-sum", title: "两数之和" },
  });

  let tabs = createTabCollection(home);
  assert.equal(activeTabId(tabs), "view:home");
  assert.equal(canGoBackInTabs(tabs), false);

  tabs = openTab(tabs, list);
  tabs = openTab(tabs, problem);
  assert.deepEqual(
    tabs.tabs.map((tab) => tab.id),
    ["view:home", "leetcode:list", "leetcode:problem:two-sum"],
  );
  assert.equal(activeTabId(tabs), "leetcode:problem:two-sum");
  assert.equal(canGoBackInTabs(tabs), true);

  tabs = openTab(tabs, list);
  assert.equal(tabs.tabs.length, 3);
  assert.equal(activeTabId(tabs), "leetcode:list");

  tabs = navigateTabsBack(tabs);
  assert.equal(activeTabId(tabs), "leetcode:problem:two-sum");
  assert.equal(canGoForwardInTabs(tabs), true);

  tabs = navigateTabsForward(tabs);
  assert.equal(activeTabId(tabs), "leetcode:list");
});

test("activating and updating a tab do not duplicate history entries", () => {
  const home = location();
  const list = location({ view: "leetcode" });
  const practice = location({ view: "practice" });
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
  const list = location({ view: "leetcode" });
  const practiceOne = location({ view: "practice" });
  const practiceTwo = location({
    view: "practice",
    workspace: {
      topicId: "longest-substring",
      kind: "focused",
      initialStep: "understand",
      key: 0,
    },
  });
  let tabs = createTabCollection(home);
  tabs = openTab(tabs, list);
  tabs = openTab(tabs, practiceOne);
  tabs = openTab(tabs, practiceTwo);
  tabs = activateTab(tabs, tabIdForLocation(list));

  const updated = updateTabLocation(
    tabs,
    tabIdForLocation(practiceTwo),
    {
      ...practiceTwo,
      workspace: { ...practiceTwo.workspace, initialStep: "code" },
    },
  );
  assert.notEqual(updated, tabs);
  assert.equal(updated.activeTabId, "leetcode:list");
  assert.deepEqual(updated.history, tabs.history);
  assert.equal(updated.historyIndex, tabs.historyIndex);
  assert.equal(
    updated.tabs.find((tab) => tab.id === tabIdForLocation(practiceTwo))
      ?.location.workspace.initialStep,
    "code",
  );
  assert.equal(
    updateTabLocation(updated, tabIdForLocation(practiceTwo), home),
    updated,
  );
});

test("closing tabs chooses a neighbor, preserves inactive tabs, and falls back to home", () => {
  const home = location();
  const list = location({ view: "leetcode" });
  const problem = location({
    view: "leetcode",
    leetcodeTarget: { slug: "two-sum", title: "两数之和" },
  });
  let tabs = createTabCollection(home);
  tabs = openTab(tabs, list);
  tabs = openTab(tabs, problem);

  const closeInactive = closeTab(tabs, "leetcode:list", home);
  assert.deepEqual(
    closeInactive.tabs.map((tab) => tab.id),
    ["view:home", "leetcode:problem:two-sum"],
  );
  assert.equal(closeInactive.activeTabId, "leetcode:problem:two-sum");
  assert.equal(closeInactive.historyIndex, 1);

  const closeActive = closeTab(closeInactive, "leetcode:problem:two-sum", home);
  assert.deepEqual(closeActive.tabs.map((tab) => tab.id), ["view:home"]);
  assert.equal(closeActive.activeTabId, "view:home");

  const fallback = closeTab(
    createTabCollection(problem),
    "leetcode:problem:two-sum",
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
    "今日计划",
  );
  assert.equal(
    tabTitleForLocation(
      location({
        view: "leetcode",
        leetcodeTarget: { slug: "two-sum", title: "两数之和" },
      }),
      resolveTopic,
    ),
    "两数之和",
  );
  assert.equal(
    tabTitleForLocation(location({ view: "practice" }), resolveTopic),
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
  const practice = location({
    view: "practice",
    workspace: {
      topicId: "longest-substring",
      kind: "focused",
      initialStep: "understand",
      key: 0,
    },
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
    "practice:focused:longest-substring",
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
  const list = location({ view: "leetcode" });
  const problem = location({
    view: "leetcode",
    leetcodeTarget: { slug: "two-sum", title: "两数之和" },
  });

  let tabs = createTabCollection(home);
  tabs = openTab(tabs, list);
  tabs = openTab(tabs, problem);
  assert.deepEqual(
    tabs.recentPages.map((item) => item.tabId),
    ["leetcode:problem:two-sum", "leetcode:list", "view:home"],
  );

  tabs = activateTab(tabs, "view:home");
  assert.deepEqual(
    tabs.recentPages.map((item) => item.tabId),
    ["view:home", "leetcode:problem:two-sum", "leetcode:list"],
  );

  tabs = navigateTabsBack(tabs);
  assert.equal(tabs.activeTabId, "leetcode:problem:two-sum");
  assert.deepEqual(
    tabs.recentPages.map((item) => item.tabId),
    ["leetcode:problem:two-sum", "view:home", "leetcode:list"],
  );

  tabs = closeTab(tabs, "leetcode:list", home);
  assert.equal(
    tabs.recentPages.some((item) => item.tabId === "leetcode:list"),
    true,
  );
  assert.equal(
    tabs.tabs.some((tab) => tab.id === "leetcode:list"),
    false,
  );

  tabs = openRecentPage(tabs, "leetcode:list");
  assert.equal(tabs.activeTabId, "leetcode:list");
  assert.equal(
    tabs.tabs.some((tab) => tab.id === "leetcode:list"),
    true,
  );
  assert.equal(tabs.recentPages[0]?.tabId, "leetcode:list");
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
