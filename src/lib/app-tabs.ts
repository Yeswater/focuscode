import type { TrainingStep } from "../components/TrainingWorkspace";
import type { NowCoderProblemTarget } from "./nowcoder-client";
import type {
  AppView,
  LeetCodeTarget,
  ProblemSource,
  WorkspaceMode,
} from "../types";
import { normalizeProblemId } from "./problem-identity";

export type WorkspaceSession = {
  problemId: string;
  topicId: string;
  mode: WorkspaceMode;
  sessionKind?: "focused" | "review";
  initialStep: TrainingStep;
  key: number;
};

export type AppLocation = {
  view: AppView;
  patternSelection?: string;
  workspace: WorkspaceSession;
  mockActive: boolean;
  mockDuration: number;
  problemSource?: ProblemSource;
  leetcodeTarget?: LeetCodeTarget;
  nowcoderTarget?: NowCoderProblemTarget;
  agentInstanceId?: string;
  agentStartNewSession?: boolean;
};

export type AppTab = {
  id: string;
  location: AppLocation;
};

export type RecentPage = {
  tabId: string;
  location: AppLocation;
};

export type TabCollection = {
  tabs: AppTab[];
  activeTabId: string;
  history: string[];
  historyIndex: number;
  recentPages: RecentPage[];
};

const MAX_RECENT_PAGES = 24;

export function sameLeetCodeTarget(
  left: LeetCodeTarget | undefined,
  right: LeetCodeTarget | undefined,
) {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    left.slug === right.slug &&
    left.source === right.source &&
    left.title === right.title &&
    left.difficulty === right.difficulty &&
    left.paidOnly === right.paidOnly &&
    left.questionNumber === right.questionNumber &&
    left.isFavorite === right.isFavorite
  );
}

export function sameNowCoderTarget(
  left: NowCoderProblemTarget | undefined,
  right: NowCoderProblemTarget | undefined,
) {
  if (left === right) return true;
  if (!left || !right) return false;
  return (
    left.uuid === right.uuid &&
    left.questionId === right.questionId &&
    left.title === right.title &&
    left.number === right.number &&
    left.difficulty === right.difficulty &&
    left.memberOnly === right.memberOnly &&
    left.tpId === right.tpId &&
    left.tqId === right.tqId &&
    left.codingProblemId === right.codingProblemId
  );
}

export function sameLocation(left: AppLocation, right: AppLocation) {
  return (
    left.view === right.view &&
    left.patternSelection === right.patternSelection &&
    left.mockActive === right.mockActive &&
    left.mockDuration === right.mockDuration &&
    left.problemSource === right.problemSource &&
    sameLeetCodeTarget(left.leetcodeTarget, right.leetcodeTarget) &&
    sameNowCoderTarget(left.nowcoderTarget, right.nowcoderTarget) &&
    left.workspace.problemId === right.workspace.problemId &&
    left.workspace.topicId === right.workspace.topicId &&
    left.workspace.mode === right.workspace.mode &&
    left.workspace.sessionKind === right.workspace.sessionKind &&
    left.workspace.initialStep === right.workspace.initialStep &&
    left.workspace.key === right.workspace.key &&
    left.agentInstanceId === right.agentInstanceId &&
    left.agentStartNewSession === right.agentStartNewSession
  );
}

export function tabIdForLocation(location: AppLocation) {
  switch (location.view) {
    case "home":
      return "view:home";
    case "problems":
      return `problems:${location.problemSource ?? "leetcode"}`;
    case "workspace":
      return `problem:${normalizeProblemId(location.workspace.problemId)}`;
    case "mock":
      return "mock";
    case "patterns":
      return `patterns:${location.patternSelection ?? "all"}`;
    case "agent":
      return location.agentInstanceId
        ? `agent:${location.agentInstanceId}`
        : "view:agent";
  }
}

export function tabTitleForLocation(
  location: AppLocation,
  resolveTopicTitle: (topicId: string) => string,
) {
  const topicTitle =
    resolveTopicTitle(location.workspace.topicId) ||
    resolveTopicTitle(location.workspace.problemId) ||
    location.workspace.topicId;
  switch (location.view) {
    case "home":
      return "今日";
    case "problems":
      return location.problemSource === "nowcoder"
        ? "牛客题库"
        : "LeetCode 题库";
    case "workspace":
      return (
        location.leetcodeTarget?.title?.trim() ||
        location.nowcoderTarget?.title?.trim() ||
        topicTitle ||
        "题目"
      );
    case "mock":
      return location.mockActive ? `模拟面试 · ${topicTitle}` : "模拟面试";
    case "patterns":
      return location.patternSelection
        ? `题型速查 · ${location.patternSelection}`
        : "题型速查";
    case "agent":
      return "Agent";
  }
}

export function contextTabForAgent(collection: TabCollection): AppTab | null {
  const active = collection.tabs.find(
    (tab) => tab.id === collection.activeTabId,
  );
  if (active && active.location.view !== "agent") return active;
  for (let index = collection.historyIndex - 1; index >= 0; index -= 1) {
    const candidate = collection.tabs.find(
      (tab) =>
        tab.id === collection.history[index] && tab.location.view !== "agent",
    );
    if (candidate) return candidate;
  }
  for (let index = collection.tabs.length - 1; index >= 0; index -= 1) {
    const candidate = collection.tabs[index];
    if (candidate.location.view !== "agent") return candidate;
  }
  return null;
}

function recordRecentPage(
  collection: TabCollection,
  tabId: string,
): TabCollection {
  const tab = collection.tabs.find((item) => item.id === tabId);
  if (!tab) return collection;
  const head = collection.recentPages[0];
  if (head?.tabId === tabId && sameLocation(head.location, tab.location)) {
    return collection;
  }
  return {
    ...collection,
    recentPages: [
      { tabId, location: tab.location },
      ...collection.recentPages.filter((item) => item.tabId !== tabId),
    ].slice(0, MAX_RECENT_PAGES),
  };
}

function updateRecentLocation(
  collection: TabCollection,
  tabId: string,
  location: AppLocation,
): TabCollection {
  let changed = false;
  const recentPages = collection.recentPages.map((item) => {
    if (item.tabId !== tabId || sameLocation(item.location, location)) {
      return item;
    }
    changed = true;
    return { ...item, location };
  });
  return changed ? { ...collection, recentPages } : collection;
}

function recordVisit(collection: TabCollection, tabId: string): TabCollection {
  const historyUnchanged =
    collection.history[collection.historyIndex] === tabId;
  const next = historyUnchanged
    ? collection
    : {
        ...collection,
        history: [
          ...collection.history.slice(0, collection.historyIndex + 1),
          tabId,
        ],
        historyIndex:
          collection.history.slice(0, collection.historyIndex + 1).length,
      };
  return recordRecentPage(next, tabId);
}

export function createTabCollection(initialLocation: AppLocation): TabCollection {
  const id = tabIdForLocation(initialLocation);
  return {
    tabs: [{ id, location: initialLocation }],
    activeTabId: id,
    history: [id],
    historyIndex: 0,
    recentPages: [{ tabId: id, location: initialLocation }],
  };
}

export function openTab(
  collection: TabCollection,
  location: AppLocation,
): TabCollection {
  const tabId = tabIdForLocation(location);
  const existing = collection.tabs.find((tab) => tab.id === tabId);
  const tabs = existing
    ? sameLocation(existing.location, location)
      ? collection.tabs
      : collection.tabs.map((tab) =>
          tab.id === tabId ? { ...tab, location } : tab,
        )
    : [...collection.tabs, { id: tabId, location }];
  const next: TabCollection = {
    ...collection,
    tabs,
    activeTabId: tabId,
  };
  return recordVisit(next, tabId);
}

export function updateActiveTabLocation(
  collection: TabCollection,
  location: AppLocation,
): TabCollection {
  const targetId = tabIdForLocation(location);
  if (targetId !== collection.activeTabId) {
    return openTab(collection, location);
  }
  const updated = {
    ...collection,
    tabs: collection.tabs.map((tab) =>
      tab.id === collection.activeTabId
        ? { ...tab, location }
        : tab,
    ),
  };
  return recordRecentPage(updated, collection.activeTabId);
}

export function updateTabLocation(
  collection: TabCollection,
  tabId: string,
  location: AppLocation,
): TabCollection {
  const existing = collection.tabs.find((tab) => tab.id === tabId);
  if (!existing || sameLocation(existing.location, location)) {
    return collection;
  }
  if (tabIdForLocation(location) !== tabId) {
    return collection;
  }
  const updated = {
    ...collection,
    tabs: collection.tabs.map((tab) =>
      tab.id === tabId ? { ...tab, location } : tab,
    ),
  };
  return updateRecentLocation(updated, tabId, location);
}

export function activateTab(
  collection: TabCollection,
  tabId: string,
): TabCollection {
  if (
    tabId === collection.activeTabId ||
    !collection.tabs.some((tab) => tab.id === tabId)
  ) {
    return collection;
  }
  return recordVisit(
    {
      ...collection,
      activeTabId: tabId,
    },
    tabId,
  );
}

export function closeTab(
  collection: TabCollection,
  tabId: string,
  fallbackLocation: AppLocation,
): TabCollection {
  const closingIndex = collection.tabs.findIndex((tab) => tab.id === tabId);
  if (closingIndex < 0) return collection;

  const remaining = collection.tabs.filter((tab) => tab.id !== tabId);
  if (remaining.length === 0) {
    const fallback = createTabCollection(fallbackLocation);
    return {
      ...fallback,
      recentPages: [
        { tabId: fallback.activeTabId, location: fallbackLocation },
        ...collection.recentPages.filter(
          (item) => item.tabId !== fallback.activeTabId,
        ),
      ].slice(0, MAX_RECENT_PAGES),
    };
  }

  const closingActive = collection.activeTabId === tabId;
  const validIds = new Set(remaining.map((tab) => tab.id));
  if (!closingActive) {
    const history = collection.history.filter((id) => validIds.has(id));
    let validBeforeCurrent = 0;
    for (let index = 0; index <= collection.historyIndex; index += 1) {
      if (validIds.has(collection.history[index])) validBeforeCurrent += 1;
    }
    return {
      ...collection,
      tabs: remaining,
      history: history.length > 0 ? history : [collection.activeTabId],
      historyIndex: Math.min(
        Math.max(0, validBeforeCurrent - 1),
        Math.max(0, history.length - 1),
      ),
    };
  }

  const nextActive =
    remaining[Math.min(closingIndex, remaining.length - 1)];
  const history: string[] = [];
  for (let index = 0; index < collection.historyIndex; index += 1) {
    const id = collection.history[index];
    if (validIds.has(id)) history.push(id);
  }
  if (history[history.length - 1] !== nextActive.id) {
    history.push(nextActive.id);
  }
  const next = {
    ...collection,
    tabs: remaining,
    activeTabId: nextActive.id,
    history: history.length > 0 ? history : [nextActive.id],
    historyIndex: history.length > 0 ? history.length - 1 : 0,
  };
  return recordRecentPage(next, nextActive.id);
}

export function canGoBackInTabs(collection: TabCollection) {
  const validIds = new Set(collection.tabs.map((tab) => tab.id));
  for (let index = collection.historyIndex - 1; index >= 0; index -= 1) {
    if (validIds.has(collection.history[index])) return true;
  }
  return false;
}

export function canGoForwardInTabs(collection: TabCollection) {
  const validIds = new Set(collection.tabs.map((tab) => tab.id));
  for (
    let index = collection.historyIndex + 1;
    index < collection.history.length;
    index += 1
  ) {
    if (validIds.has(collection.history[index])) return true;
  }
  return false;
}

export function navigateTabsBack(
  collection: TabCollection,
): TabCollection {
  const validIds = new Set(collection.tabs.map((tab) => tab.id));
  for (let index = collection.historyIndex - 1; index >= 0; index -= 1) {
    const id = collection.history[index];
    if (!validIds.has(id)) continue;
    return recordRecentPage({
      ...collection,
      activeTabId: id,
      historyIndex: index,
    }, id);
  }
  return collection;
}

export function navigateTabsForward(
  collection: TabCollection,
): TabCollection {
  const validIds = new Set(collection.tabs.map((tab) => tab.id));
  for (
    let index = collection.historyIndex + 1;
    index < collection.history.length;
    index += 1
  ) {
    const id = collection.history[index];
    if (!validIds.has(id)) continue;
    return recordRecentPage({
      ...collection,
      activeTabId: id,
      historyIndex: index,
    }, id);
  }
  return collection;
}

export function openRecentPage(
  collection: TabCollection,
  tabId: string,
): TabCollection {
  const recent = collection.recentPages.find((item) => item.tabId === tabId);
  if (!recent) return collection;
  if (collection.tabs.some((tab) => tab.id === tabId)) {
    return activateTab(collection, tabId);
  }
  return openTab(collection, recent.location);
}

export function mostRecentAgentTabId(
  collection: TabCollection,
): string | null {
  const openIds = new Set(collection.tabs.map((tab) => tab.id));
  for (const item of collection.recentPages) {
    if (item.location.view === "agent" && openIds.has(item.tabId)) {
      return item.tabId;
    }
  }
  const fallback = [...collection.tabs]
    .reverse()
    .find((tab) => tab.location.view === "agent");
  return fallback?.id ?? null;
}

export function openNewAgentTab(
  collection: TabCollection,
  baseLocation: AppLocation,
  instanceId: string,
): TabCollection {
  return openTab(collection, {
    ...baseLocation,
    view: "agent",
    leetcodeTarget: undefined,
    nowcoderTarget: undefined,
    agentInstanceId: instanceId,
    agentStartNewSession: true,
  });
}
