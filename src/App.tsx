import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentProps,
} from "react";
import type { AgentSurface } from "./agent/surface";
import { AgentPanel } from "./components/AgentPanel";
import { BrandMark } from "./components/BrandMark";
import { topics } from "./data/topics";
import { CommandPalette } from "./components/CommandPalette";
import { HomeView } from "./components/HomeView";
import { LeetCodePage } from "./components/LeetCodePage";
import { LeetCodeWorkspace } from "./components/LeetCodeWorkspace";
import { MockSetup } from "./components/MockSetup";
import { NowCoderPage } from "./components/NowCoderPage";
import { NowCoderWorkspace } from "./components/NowCoderWorkspace";
import { PatternsView } from "./components/PatternsView";
import { ProblemsView } from "./components/ProblemsView";
import {
  RecentPagesModal,
  type RecentPageItem,
} from "./components/RecentPagesModal";
import {
  SettingsModal,
  type SettingsCategory,
} from "./components/SettingsModal";
import { Sidebar } from "./components/Sidebar";
import { ShortcutModal } from "./components/ShortcutModal";
import { StatusBar } from "./components/StatusBar";
import { useAutoHideScrollbars } from "./lib/use-auto-hide-scrollbars";
import { StorageNotice } from "./components/StorageNotice";
import {
  TrainingWorkspace,
  type TrainingStep,
} from "./components/TrainingWorkspace";
import { WindowTabs } from "./components/WindowTabs";
import {
  activateTab as activateTabInCollection,
  canGoBackInTabs,
  canGoForwardInTabs,
  closeTab as closeTabInCollection,
  contextTabForAgent,
  createTabCollection,
  mostRecentAgentTabId,
  navigateTabsBack,
  navigateTabsForward,
  openNewAgentTab as openNewAgentTabInCollection,
  openRecentPage as openRecentPageInCollection,
  openTab as openTabInCollection,
  tabTitleForLocation,
  updateActiveTabLocation,
  updateTabLocation,
  type AppLocation,
  type AppTab,
  type TabCollection,
} from "./lib/app-tabs";
import { loadStoredAppData, useSnapshot } from "./lib/storage";
import { preloadArea } from "./lib/persistence";
import {
  beginLeetCodeLogin,
  cancelLeetCodeLogin,
  disconnectedLeetCodeAccount,
  getLeetCodeAccount,
  getLeetCodeLoginState,
  logoutLeetCode,
  restoreLeetCodeAccount,
  type LeetCodeAccount,
} from "./lib/leetcode-account";
import type { NowCoderProblemTarget } from "./lib/nowcoder-client";
import {
  fetchDailyChallenge,
  type LeetCodeDailyChallenge,
} from "./lib/leetcode-client";
import {
  beginNowCoderLogin,
  cancelNowCoderLogin,
  disconnectedNowCoderAccount,
  getNowCoderAccount,
  getNowCoderLoginState,
  logoutNowCoder,
  restoreNowCoderAccount,
  type NowCoderAccount,
} from "./lib/nowcoder-account";
import { isTauriRuntime } from "./lib/runtime";
import {
  generateAiSolution,
  type SolutionGenerationContext,
  type SolutionGenerationOptions,
} from "./lib/solution-generator";
import {
  booleanCodec,
  createJsonCodec,
  usePersistentValue,
} from "./lib/persistent-value";
import {
  DEFAULT_THEME,
  THEME_STORAGE_KEY,
  applyTheme,
  cacheTheme,
  normalizeTheme,
} from "./lib/theme";
import { useLeetCodeSync } from "./lib/use-leetcode-sync";
import {
  getDueTopics,
  getLocalSolvedCount,
  getReadiness,
  getRecommendation,
  getTodayPlan,
  getTopicProgress,
} from "./lib/training";
import {
  canonicalProblemIdForTopic,
  leetcodeProblemId,
  leetcodeSlugFromProblemId,
  localTopicForProblemId,
  normalizeProblemId,
  nowcoderProblemId,
} from "./lib/problem-identity";
import {
  invalidateSessionQueries,
  useSessionQuery,
} from "./lib/query-cache";
import type { CommandAction } from "./lib/command-search";
import type {
  AppView,
  LeetCodeTarget,
  ProblemSource,
} from "./types";

const SIDEBAR_STORAGE_KEY = "focuscode.navRail.collapsed";
const themeCodec = createJsonCodec(normalizeTheme);
const topicTitleById = new Map<string, string>();
for (const topic of topics) {
  topicTitleById.set(topic.id, topic.title);
  topicTitleById.set(canonicalProblemIdForTopic(topic), topic.title);
}

function resolveTopicTitle(topicId: string) {
  return topicTitleById.get(topicId) ?? topicId;
}

function createInitialLocation(): AppLocation {
  const firstTopic = topics[0];
  return {
    view: "home",
    problemSource: "leetcode",
    workspace: {
      problemId: canonicalProblemIdForTopic(firstTopic),
      topicId: firstTopic.id,
      mode: "guided",
      sessionKind: "focused",
      initialStep: "understand",
      key: 0,
    },
    mockActive: false,
    mockDuration: 45,
  };
}

type ScopedTrainingWorkspaceProps = ComponentProps<typeof TrainingWorkspace> & {
  tabId: string;
  onRegisterAgentSurface: (
    tabId: string,
    surface: AgentSurface | null,
  ) => void;
};

function ScopedTrainingWorkspace({
  tabId,
  onRegisterAgentSurface,
  ...props
}: ScopedTrainingWorkspaceProps) {
  const handleAgentSurfaceChange = useCallback(
    (surface: AgentSurface | null) => {
      onRegisterAgentSurface(tabId, surface);
    },
    [onRegisterAgentSurface, tabId],
  );
  return (
    <TrainingWorkspace
      {...props}
      onAgentSurfaceChange={handleAgentSurfaceChange}
    />
  );
}

export default function App() {
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void loadStoredAppData()
      .then(() => preloadArea("learning"))
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setReady(true);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (!ready) {
    return (
      <div className="app-boot-screen" role="status">
        <BrandMark size={46} />
        <strong>FocusCode</strong>
        <small>正在准备本地数据...</small>
      </div>
    );
  }
  return <AppContent />;
}

function AppContent() {
  const {
    snapshot,
    storage,
    recordSubmission,
    saveReflectionNote,
    saveVideo,
    updateProfile,
    completeTraining,
    archiveSolutionNote,
    updateArchivedNote,
    deleteArchivedNote,
  } = useSnapshot();
  const [tabState, setTabState] = useState<TabCollection>(() =>
    createTabCollection(createInitialLocation()),
  );
  const tabStateRef = useRef(tabState);
  tabStateRef.current = tabState;
  const activeTab =
    tabState.tabs.find((tab) => tab.id === tabState.activeTabId) ??
    tabState.tabs[0];
  const location = activeTab.location;
  const locationRef = useRef(location);
  useAutoHideScrollbars();
  locationRef.current = location;
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistentValue(
    "learning",
    `setting:${SIDEBAR_STORAGE_KEY}`,
    true,
    booleanCodec(),
  );
  const [theme, setTheme] = usePersistentValue(
    "learning",
    `setting:${THEME_STORAGE_KEY}`,
    DEFAULT_THEME,
    themeCodec,
  );
  const [agentSurfaces, setAgentSurfaces] = useState<
    Record<string, AgentSurface>
  >({});
  const registerAgentSurface = useCallback(
    (tabId: string, surface: AgentSurface | null) => {
      setAgentSurfaces((current) => {
        if (surface) {
          if (current[tabId] === surface) return current;
          return { ...current, [tabId]: surface };
        }
        if (!(tabId in current)) return current;
        const next = { ...current };
        delete next[tabId];
        return next;
      });
    },
    [],
  );
  const generateSolution = useCallback(
    async (
      context: SolutionGenerationContext,
      options?: SolutionGenerationOptions,
    ) => {
      const generated = await generateAiSolution(context, options);
      const note = archiveSolutionNote({
        topicId: context.topicId,
        kind: "ai",
        title: generated.title,
        content: generated.content,
        diagrams: generated.diagrams,
        assets: generated.assets,
        sessionId: generated.sessionId,
      });
      return { ...generated, note };
    },
    [archiveSolutionNote],
  );
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsCategory, setSettingsCategory] =
    useState<SettingsCategory>("agent");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchOpenRef = useRef(false);
  const [recentPagesOpen, setRecentPagesOpen] = useState(false);
  const recentPagesOpenRef = useRef(false);
  const agentTabSeqRef = useRef(0);
  const [leetcodeAccount, setLeetcodeAccount] = useState<LeetCodeAccount>(
    disconnectedLeetCodeAccount,
  );
  const [leetcodeLoginBusy, setLeetcodeLoginBusy] = useState(false);
  const [leetcodeLoginMessage, setLeetcodeLoginMessage] = useState<
    string | null
  >(null);
  const [leetcodeRestoreBusy, setLeetcodeRestoreBusy] = useState(false);
  const [nowCoderAccount, setNowCoderAccount] = useState<NowCoderAccount>(
    disconnectedNowCoderAccount,
  );
  const [nowCoderLoginBusy, setNowCoderLoginBusy] = useState(false);
  const [nowCoderLoginMessage, setNowCoderLoginMessage] = useState<
    string | null
  >(null);
  const [nowCoderRestoreBusy, setNowCoderRestoreBusy] = useState(false);
  const leetcodeScope = leetcodeAccount.connected
    ? leetcodeAccount.userSlug ?? leetcodeAccount.username ?? "connected"
    : "anonymous";
  const nowCoderScope = nowCoderAccount.connected
    ? String(nowCoderAccount.userId ?? nowCoderAccount.username ?? "connected")
    : "anonymous";
  const previousLeetcodeScopeRef = useRef(leetcodeScope);
  const previousNowCoderScopeRef = useRef(nowCoderScope);

  useEffect(() => {
    applyTheme(theme);
    cacheTheme(theme);
  }, [theme]);

  function openSettings(category?: SettingsCategory) {
    if (category) setSettingsCategory(category);
    setSettingsOpen(true);
  }

  useEffect(() => {
    const previous = previousLeetcodeScopeRef.current;
    if (previous === leetcodeScope) return;
    if (previous !== "anonymous") {
      invalidateSessionQueries(`leetcode:${previous}:`);
    }
    previousLeetcodeScopeRef.current = leetcodeScope;
  }, [leetcodeScope]);

  useEffect(() => {
    const previous = previousNowCoderScopeRef.current;
    if (previous === nowCoderScope) return;
    if (previous !== "anonymous") {
      invalidateSessionQueries(`nowcoder:${previous}:`);
    }
    previousNowCoderScopeRef.current = nowCoderScope;
  }, [nowCoderScope]);

  const leetcodeSync = useLeetCodeSync(leetcodeAccount);
  const dailyQuery = useSessionQuery<LeetCodeDailyChallenge | null>(
    `leetcode:${leetcodeScope}:daily`,
    () => fetchDailyChallenge(),
    { staleTimeMs: 10 * 60_000 },
  );
  const daily = dailyQuery.data ?? null;
  const loginPollRef = useRef<number | null>(null);
  const loginRunRef = useRef(0);
  const nowCoderLoginPollRef = useRef<number | null>(null);
  const nowCoderLoginRunRef = useRef(0);
  const { view, workspace } = location;

  const recommendation = useMemo(
    () => getRecommendation(snapshot, topics),
    [snapshot],
  );
  const readiness = useMemo(
    () => getReadiness(snapshot, topics),
    [snapshot],
  );
  const plan = useMemo(
    () => getTodayPlan(snapshot, topics, Date.now(), daily),
    [snapshot, daily],
  );
  const dueTopics = useMemo(
    () => getDueTopics(snapshot, topics),
    [snapshot],
  );
  const activeTopic =
    localTopicForProblemId(workspace.problemId) ??
    topics.find(
      (topic) =>
        topic.id === workspace.topicId || topic.slug === workspace.topicId,
    ) ??
    topics[0];

  function applyTabState(next: TabCollection) {
    if (next === tabStateRef.current) return;
    tabStateRef.current = next;
    const nextActive =
      next.tabs.find((tab) => tab.id === next.activeTabId) ?? next.tabs[0];
    locationRef.current = nextActive.location;
    setTabState(next);
  }

  function openLocation(next: AppLocation) {
    applyTabState(openTabInCollection(tabStateRef.current, next));
  }

  function replaceActiveLocation(next: AppLocation) {
    applyTabState(updateActiveTabLocation(tabStateRef.current, next));
  }

  function activateTab(tabId: string) {
    applyTabState(activateTabInCollection(tabStateRef.current, tabId));
  }

  function closeTab(tabId: string) {
    applyTabState(
      closeTabInCollection(
        tabStateRef.current,
        tabId,
        createInitialLocation(),
      ),
    );
  }

  function openNewAgentTab() {
    agentTabSeqRef.current += 1;
    applyTabState(
      openNewAgentTabInCollection(
        tabStateRef.current,
        locationRef.current,
        `new-${agentTabSeqRef.current}`,
      ),
    );
  }

  function openRecentPage(tabId: string) {
    setRecentPagesOpen(false);
    applyTabState(openRecentPageInCollection(tabStateRef.current, tabId));
  }

  function syncPracticeStepForTab(tabId: string, nextStep: TrainingStep) {
    const collection = tabStateRef.current;
    const tab = collection.tabs.find((item) => item.id === tabId);
    if (!tab || tab.location.workspace.initialStep === nextStep) return;
    applyTabState(
      updateTabLocation(collection, tabId, {
        ...tab.location,
        workspace: {
          ...tab.location.workspace,
          initialStep: nextStep,
        },
      }),
    );
  }

  function goBack() {
    applyTabState(navigateTabsBack(tabStateRef.current));
  }

  function goForward() {
    applyTabState(navigateTabsForward(tabStateRef.current));
  }

  function sourceForLocation(target: AppLocation): ProblemSource {
    if (
      target.view === "workspace" &&
      target.workspace.mode === "nowcoder"
    ) {
      return "nowcoder";
    }
    return target.problemSource ?? "leetcode";
  }

  function openProblems(source: ProblemSource = "leetcode") {
    const current = locationRef.current;
    if (
      current.view === "problems" &&
      (current.problemSource ?? "leetcode") === source
    ) {
      return;
    }
    openLocation({
      ...current,
      view: "problems",
      problemSource: source,
      mockActive: false,
      leetcodeTarget: undefined,
      nowcoderTarget: undefined,
    });
  }

  function startTopic(
    topicId: string,
    kind: "focused" | "review" | "mock",
    initialStep: TrainingStep = "understand",
  ) {
    const topic =
      topics.find(
        (item) =>
          item.id === topicId ||
          item.slug === topicId ||
          canonicalProblemIdForTopic(item) === topicId,
      ) ?? topics[0];
    const problemId = canonicalProblemIdForTopic(topic);
    const current = locationRef.current;
    openLocation({
      ...current,
      view: "workspace",
      mockActive: false,
      problemSource: undefined,
      leetcodeTarget: undefined,
      nowcoderTarget: undefined,
      workspace: {
        problemId,
        topicId: topic.id,
        mode: "guided",
        sessionKind: kind === "review" ? "review" : "focused",
        initialStep,
        key: current.workspace.key + 1,
      },
    });
  }

  function navigate(nextView: AppView) {
    const current = locationRef.current;
    if (nextView === "problems") {
      openProblems(sourceForLocation(current));
      return;
    }
    openLocation({
      ...current,
      view: nextView,
      mockActive: false,
      leetcodeTarget: undefined,
      nowcoderTarget: undefined,
      patternSelection:
        nextView === "patterns" ? undefined : current.patternSelection,
    });
  }

  function openPatterns(patternId?: string) {
    openLocation({
      ...locationRef.current,
      view: "patterns",
      patternSelection: patternId,
      mockActive: false,
      leetcodeTarget: undefined,
      nowcoderTarget: undefined,
    });
  }

  function openLeetCodeProblem(target: LeetCodeTarget) {
    const current = locationRef.current;
    const problemId = leetcodeProblemId(target.slug);
    const localTopic = localTopicForProblemId(problemId);
    openLocation({
      ...current,
      view: "workspace",
      mockActive: false,
      problemSource: undefined,
      leetcodeTarget: target,
      nowcoderTarget: undefined,
      workspace: {
        problemId,
        topicId: localTopic?.id ?? target.slug,
        mode: "leetcode",
        sessionKind: "focused",
        initialStep: "understand",
        key: current.workspace.key + 1,
      },
    });
  }

  function openPlatformForTopic(topic: (typeof topics)[number]) {
    const slug = topic.slug ?? topic.id;
    if (!topic.slug) return;
    openLeetCodeProblem({
      slug,
      title: topic.title,
      difficulty: topic.difficulty,
      paidOnly: topic.paidOnly,
      questionNumber: topic.questionNumber
        ? String(topic.questionNumber)
        : undefined,
      source: "list",
    });
  }

  function switchToGuided(problemId: string) {
    const localTopic = localTopicForProblemId(problemId);
    if (!localTopic) return;
    const current = locationRef.current;
    openLocation({
      ...current,
      view: "workspace",
      mockActive: false,
      problemSource: undefined,
      leetcodeTarget: undefined,
      nowcoderTarget: undefined,
      workspace: {
        problemId: canonicalProblemIdForTopic(localTopic),
        topicId: localTopic.id,
        mode: "guided",
        sessionKind: "focused",
        initialStep: "understand",
        key: current.workspace.key + 1,
      },
    });
  }

  function openNowCoderProblem(target: NowCoderProblemTarget) {
    const current = locationRef.current;
    const problemId = nowcoderProblemId(target.uuid);
    openLocation({
      ...current,
      view: "workspace",
      mockActive: false,
      problemSource: undefined,
      leetcodeTarget: undefined,
      nowcoderTarget: target,
      workspace: {
        problemId,
        topicId: target.uuid,
        mode: "nowcoder",
        sessionKind: "focused",
        initialStep: "understand",
        key: current.workspace.key + 1,
      },
    });
  }

  function startMock(topicId: string, durationMinutes: number) {
    const topic = topics.find((item) => item.id === topicId) ?? topics[0];
    const current = locationRef.current;
    openLocation({
      ...current,
      view: "mock",
      mockDuration: durationMinutes,
      mockActive: true,
      problemSource: undefined,
      leetcodeTarget: undefined,
      nowcoderTarget: undefined,
      workspace: {
        problemId: canonicalProblemIdForTopic(topic),
        topicId: topic.id,
        mode: "mock",
        initialStep: "understand",
        key: current.workspace.key + 1,
      },
    });
  }

  function leaveMockWorkspace() {
    replaceActiveLocation({
      ...locationRef.current,
      mockActive: false,
    });
  }

  function handleCommandAction(action: CommandAction) {
    setSearchOpen(false);
    switch (action.type) {
      case "navigate":
        navigate(action.view);
        break;
      case "practice-topic":
        startTopic(action.topicId, "focused", "understand");
        break;
      case "open-pattern":
        openPatterns(action.patternId);
        break;
      case "open-leetcode":
        openLeetCodeProblem(action.target);
        break;
      case "open-settings":
        openSettings();
        break;
      case "open-shortcuts":
        setShortcutsOpen(true);
        break;
      case "new-agent":
        openNewAgentTab();
        break;
      case "toggle-sidebar":
        setSidebarCollapsed((current) => !current);
        break;
    }
  }

  function nextTopic(currentTopicId = activeTopic.id) {
    const currentIndex = topics.findIndex(
      (topic) =>
        topic.id === currentTopicId ||
        canonicalProblemIdForTopic(topic) === currentTopicId,
    );
    const safeIndex = currentIndex >= 0 ? currentIndex : 0;
    const currentTopic = topics[safeIndex];
    const candidates = [
      ...topics.slice(safeIndex + 1),
      ...topics.slice(0, safeIndex),
    ];
    const next =
      candidates.find(
        (topic) =>
          getTopicProgress(snapshot, topic).status !== "mastered" &&
          topic.id !== currentTopic.id,
      ) ?? candidates[0];
    startTopic(next.id, "focused", "understand");
  }

  function stopLoginPolling() {
    loginRunRef.current += 1;
    if (loginPollRef.current !== null) {
      window.clearTimeout(loginPollRef.current);
      loginPollRef.current = null;
    }
  }

  function stopNowCoderLoginPolling() {
    nowCoderLoginRunRef.current += 1;
    if (nowCoderLoginPollRef.current !== null) {
      window.clearTimeout(nowCoderLoginPollRef.current);
      nowCoderLoginPollRef.current = null;
    }
  }

  const refreshLeetcodeAccount = useCallback(async () => {
    try {
      const account = await getLeetCodeAccount();
      setLeetcodeAccount(account);
    } catch (error) {
      setLeetcodeAccount(
        disconnectedLeetCodeAccount(
          error instanceof Error ? error.message : String(error),
        ),
      );
    }
  }, []);

  const refreshNowCoderAccount = useCallback(async () => {
    try {
      setNowCoderAccount(await getNowCoderAccount());
    } catch (error) {
      setNowCoderAccount(
        disconnectedNowCoderAccount(
          error instanceof Error ? error.message : String(error),
        ),
      );
    }
  }, []);

  async function handleLoginLeetcode() {
    setLeetcodeLoginMessage(null);
    if (!isTauriRuntime()) {
      setLeetcodeLoginMessage("浏览器预览请在设置中粘贴 Cookie 连接。");
      return;
    }
    stopLoginPolling();
    const runId = loginRunRef.current;
    setLeetcodeLoginBusy(true);
    setLeetcodeLoginMessage("正在打开 LeetCode 官方登录窗口...");
    try {
      await beginLeetCodeLogin();
    } catch (error) {
      if (loginRunRef.current !== runId) return;
      setLeetcodeLoginBusy(false);
      setLeetcodeLoginMessage(
        error instanceof Error ? error.message : String(error),
      );
      return;
    }

    const poll = async () => {
      if (loginRunRef.current !== runId) return;
      try {
        const state = await getLeetCodeLoginState();
        if (loginRunRef.current !== runId) return;
        setLeetcodeAccount(state.account);
        if (state.account.connected) {
          setLeetcodeLoginBusy(false);
          setLeetcodeLoginMessage("登录成功，会话已保存到本机凭据文件。");
          loginPollRef.current = null;
          return;
        }
        if (!state.windowOpen) {
          setLeetcodeLoginBusy(false);
          setLeetcodeLoginMessage("登录窗口已关闭，未完成登录。");
          loginPollRef.current = null;
          return;
        }
        setLeetcodeLoginMessage("请在新窗口完成扫码或短信认证...");
        loginPollRef.current = window.setTimeout(() => {
          void poll();
        }, 800);
      } catch (error) {
        if (loginRunRef.current !== runId) return;
        setLeetcodeLoginBusy(false);
        setLeetcodeLoginMessage(
          error instanceof Error ? error.message : String(error),
        );
        loginPollRef.current = null;
      }
    };
    loginPollRef.current = window.setTimeout(() => {
      void poll();
    }, 700);
  }

  async function handleRestoreLeetcode() {
    if (leetcodeRestoreBusy) return;
    setLeetcodeRestoreBusy(true);
    setLeetcodeLoginMessage("正在等待系统确认已保存的 LeetCode 凭据...");
    try {
      const account = await restoreLeetCodeAccount();
      setLeetcodeAccount(account);
      setLeetcodeLoginMessage(
        account.connected
          ? "已恢复已保存的 LeetCode 登录。"
          : (account.message ?? null),
      );
    } catch (error) {
      setLeetcodeLoginMessage(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setLeetcodeRestoreBusy(false);
    }
  }

  async function handleCancelLeetcodeLogin() {
    stopLoginPolling();
    setLeetcodeLoginBusy(false);
    setLeetcodeLoginMessage(null);
    try {
      await cancelLeetCodeLogin();
    } catch (error) {
      setLeetcodeLoginMessage(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  async function handleLogoutLeetcode() {
    stopLoginPolling();
    setLeetcodeLoginBusy(true);
    setLeetcodeLoginMessage(null);
    try {
      const account = await logoutLeetCode();
      setLeetcodeAccount(account);
      setLeetcodeLoginMessage("已退出 LeetCode。");
    } catch (error) {
      setLeetcodeLoginMessage(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setLeetcodeLoginBusy(false);
    }
  }

  async function handleLoginNowCoder() {
    setNowCoderLoginMessage(null);
    if (!isTauriRuntime()) {
      setNowCoderLoginMessage(
        "请在桌面端完成牛客登录；浏览器会实时复用共享会话。",
      );
      return;
    }
    stopNowCoderLoginPolling();
    const runId = nowCoderLoginRunRef.current;
    setNowCoderLoginBusy(true);
    setNowCoderLoginMessage("正在打开牛客官方登录窗口...");
    try {
      await beginNowCoderLogin();
    } catch (error) {
      if (nowCoderLoginRunRef.current !== runId) return;
      setNowCoderLoginBusy(false);
      setNowCoderLoginMessage(
        error instanceof Error ? error.message : String(error),
      );
      return;
    }

    const poll = async () => {
      if (nowCoderLoginRunRef.current !== runId) return;
      try {
        const state = await getNowCoderLoginState();
        if (nowCoderLoginRunRef.current !== runId) return;
        setNowCoderAccount(state.account);
        if (state.account.connected) {
          setNowCoderLoginBusy(false);
          setNowCoderLoginMessage("登录成功，会话已保存到本机凭据文件。");
          nowCoderLoginPollRef.current = null;
          return;
        }
        if (!state.windowOpen) {
          setNowCoderLoginBusy(false);
          setNowCoderLoginMessage("登录窗口已关闭，未完成登录。");
          nowCoderLoginPollRef.current = null;
          return;
        }
        setNowCoderLoginMessage("请在新窗口完成扫码或短信认证...");
        nowCoderLoginPollRef.current = window.setTimeout(() => {
          void poll();
        }, 800);
      } catch (error) {
        if (nowCoderLoginRunRef.current !== runId) return;
        setNowCoderLoginBusy(false);
        setNowCoderLoginMessage(
          error instanceof Error ? error.message : String(error),
        );
        nowCoderLoginPollRef.current = null;
      }
    };
    nowCoderLoginPollRef.current = window.setTimeout(() => {
      void poll();
    }, 700);
  }

  async function handleRestoreNowCoder() {
    if (nowCoderRestoreBusy) return;
    setNowCoderRestoreBusy(true);
    setNowCoderLoginMessage("正在等待系统确认已保存的牛客凭据...");
    try {
      const account = await restoreNowCoderAccount();
      setNowCoderAccount(account);
      setNowCoderLoginMessage(
        account.connected
          ? "已恢复已保存的牛客登录。"
          : (account.message ?? null),
      );
    } catch (error) {
      setNowCoderLoginMessage(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setNowCoderRestoreBusy(false);
    }
  }

  async function handleCancelNowCoderLogin() {
    stopNowCoderLoginPolling();
    setNowCoderLoginBusy(false);
    setNowCoderLoginMessage(null);
    try {
      await cancelNowCoderLogin();
    } catch (error) {
      setNowCoderLoginMessage(
        error instanceof Error ? error.message : String(error),
      );
    }
  }

  async function handleLogoutNowCoder() {
    stopNowCoderLoginPolling();
    setNowCoderLoginBusy(true);
    setNowCoderLoginMessage(null);
    try {
      setNowCoderAccount(await logoutNowCoder());
      setNowCoderLoginMessage("已退出牛客。");
    } catch (error) {
      setNowCoderLoginMessage(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      setNowCoderLoginBusy(false);
    }
  }

  useEffect(() => {
    void refreshLeetcodeAccount();
    void refreshNowCoderAccount();
    const refreshOnFocus = () => {
      if (document.visibilityState !== "visible") return;
      void refreshLeetcodeAccount();
      void refreshNowCoderAccount();
    };
    window.addEventListener("focus", refreshOnFocus);
    document.addEventListener("visibilitychange", refreshOnFocus);
    return () => {
      window.removeEventListener("focus", refreshOnFocus);
      document.removeEventListener("visibilitychange", refreshOnFocus);
      stopLoginPolling();
      stopNowCoderLoginPolling();
    };
  }, [refreshLeetcodeAccount, refreshNowCoderAccount]);

  useEffect(() => {
    function handleContextMenu(event: MouseEvent) {
      event.preventDefault();
    }

    window.addEventListener("contextmenu", handleContextMenu);
    return () => window.removeEventListener("contextmenu", handleContextMenu);
  }, []);

  useEffect(() => {
    searchOpenRef.current = searchOpen;
  }, [searchOpen]);

  useEffect(() => {
    recentPagesOpenRef.current = recentPagesOpen;
  }, [recentPagesOpen]);

  useEffect(() => {
    function handleGlobalShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
      const modifier = event.metaKey || event.ctrlKey;
      const singlePrimaryModifier = event.metaKey !== event.ctrlKey;
      if (
        modifier &&
        !event.altKey &&
        !event.shiftKey &&
        (event.code === "KeyK" || event.key.toLowerCase() === "k")
      ) {
        event.preventDefault();
        if (event.repeat) return;
        if (searchOpenRef.current) {
          setSearchOpen(false);
        } else {
          setSettingsOpen(false);
          setShortcutsOpen(false);
          setRecentPagesOpen(false);
          setSearchOpen(true);
        }
        return;
      }
      if (
        singlePrimaryModifier &&
        !event.altKey &&
        !event.shiftKey &&
        (event.code === "KeyE" || event.key.toLowerCase() === "e")
      ) {
        event.preventDefault();
        if (event.repeat) return;
        if (recentPagesOpenRef.current) {
          setRecentPagesOpen(false);
          return;
        }
        if (
          document.querySelector('[aria-modal="true"]') &&
          !searchOpenRef.current
        ) {
          return;
        }
        setSettingsOpen(false);
        setShortcutsOpen(false);
        setSearchOpen(false);
        setRecentPagesOpen(true);
        return;
      }
      if (
        singlePrimaryModifier &&
        !event.altKey &&
        !event.shiftKey &&
        (event.code === "KeyN" || event.key.toLowerCase() === "n")
      ) {
        event.preventDefault();
        if (event.repeat) return;
        if (document.querySelector('[aria-modal="true"]')) return;
        openNewAgentTab();
        return;
      }
      if (searchOpenRef.current) return;
      if (
        singlePrimaryModifier &&
        !event.altKey &&
        !event.shiftKey &&
        !event.repeat &&
        (event.code === "KeyB" || event.key.toLowerCase() === "b")
      ) {
        event.preventDefault();
        setSidebarCollapsed((current) => !current);
        return;
      }
      const agentPageShortcut = isMac
        ? event.metaKey && event.ctrlKey && !event.altKey
        : event.ctrlKey && event.altKey && !event.metaKey;
      if (
        agentPageShortcut &&
        !event.shiftKey &&
        !event.repeat &&
        (event.code === "KeyB" || event.key.toLowerCase() === "b")
      ) {
        if (document.querySelector('[aria-modal="true"]')) return;
        event.preventDefault();
        if (locationRef.current.view === "agent") {
          applyTabState(navigateTabsBack(tabStateRef.current));
          return;
        }
        const recentAgentTabId = mostRecentAgentTabId(tabStateRef.current);
        if (recentAgentTabId) {
          applyTabState(
            activateTabInCollection(
              tabStateRef.current,
              recentAgentTabId,
            ),
          );
        } else {
          applyTabState(
            openTabInCollection(tabStateRef.current, {
              ...locationRef.current,
              view: "agent",
              leetcodeTarget: undefined,
              nowcoderTarget: undefined,
            }),
          );
        }
        return;
      }
      if (
        modifier &&
        !event.altKey &&
        !event.shiftKey &&
        (event.code === "Comma" || event.key === ",")
      ) {
        event.preventDefault();
        if (event.repeat) return;
        setSettingsOpen((current) => {
          if (current) return false;
          if (document.querySelector('[aria-modal="true"]')) return current;
          return true;
        });
        return;
      }
      if (
        modifier &&
        !event.altKey &&
        !event.shiftKey &&
        (event.code === "Slash" || event.key === "/")
      ) {
        event.preventDefault();
        if (event.repeat) return;
        const shortcutDialogOpen = Boolean(
          document.getElementById("shortcut-title"),
        );
        if (
          !shortcutDialogOpen &&
          document.querySelector('[aria-modal="true"]')
        ) {
          return;
        }
        setShortcutsOpen((current) => !current);
        return;
      }
      if (document.querySelector('[aria-modal="true"]')) return;
      if (
        modifier &&
        !event.altKey &&
        !event.shiftKey &&
        (event.code === "BracketLeft" || event.key === "[")
      ) {
        event.preventDefault();
        if (!event.repeat) goBack();
        return;
      }
      if (
        modifier &&
        !event.altKey &&
        !event.shiftKey &&
        (event.code === "BracketRight" || event.key === "]")
      ) {
        event.preventDefault();
        if (!event.repeat) goForward();
        return;
      }
      if (event.altKey && !modifier && !event.shiftKey) {
        const target = event.target;
        const editable =
          target instanceof Element &&
          Boolean(
            target.closest(
              "input, textarea, select, [contenteditable='true']",
            ),
          );
        if (editable) return;
        if (event.code === "ArrowLeft") {
          event.preventDefault();
          if (!event.repeat) goBack();
        } else if (event.code === "ArrowRight") {
          event.preventDefault();
          if (!event.repeat) goForward();
        }
      }
    }
    window.addEventListener("keydown", handleGlobalShortcut);
    return () => window.removeEventListener("keydown", handleGlobalShortcut);
  }, []);

  const contextTab = contextTabForAgent(tabState);
  const contextLocation = contextTab?.location ?? location;
  const contextView = contextLocation.view;
  const pageTitle = tabTitleForLocation(contextLocation, resolveTopicTitle);
  const attemptedCount = topics.filter(
    (topic) => getTopicProgress(snapshot, topic).attempts > 0,
  ).length;
  const masteredCount = topics.filter(
    (topic) => getTopicProgress(snapshot, topic).status === "mastered",
  ).length;
  const localSolvedCount = getLocalSolvedCount(snapshot, topics);
  const contextPlatform: ProblemSource | null =
    contextView === "problems"
      ? (contextLocation.problemSource ?? "leetcode")
      : contextView === "workspace"
        ? contextLocation.workspace.mode === "nowcoder"
          ? "nowcoder"
          : "leetcode"
        : null;
  const pageSummary = [
    `当前 tab：${pageTitle}`,
    `学习目标：${snapshot.profile.targetDays} 天，每天 ${snapshot.profile.dailyMinutes} 分钟，当前阶段 ${snapshot.profile.level}`,
    `学习概况：已练习 ${attemptedCount}/${topics.length} 题，通过 ${localSolvedCount} 题，掌握 ${masteredCount} 题，到期复习 ${dueTopics.length} 题，面试就绪度 ${readiness.score}`,
    `训练记录：完成 ${snapshot.sessions.length} 次训练，连续学习 ${snapshot.streakDays} 天，累计专注 ${Math.round(snapshot.totalFocusSeconds / 60)} 分钟`,
    contextPlatform === "leetcode"
      ? `LeetCode：${leetcodeAccount.connected ? `已连接 ${leetcodeAccount.username ?? "账号"}` : "未连接"}，同步已解决 ${leetcodeSync.solved.size} 题，尝试过 ${leetcodeSync.attempted.size} 题`
      : contextPlatform === "nowcoder"
        ? `牛客：${nowCoderAccount.connected ? `已连接 ${nowCoderAccount.username ?? "账号"}` : "未连接"}`
        : "",
  ]
    .filter(Boolean)
    .join("\n");
  const isTrainingContext =
    (contextView === "workspace" &&
      contextLocation.workspace.mode === "guided") ||
    (contextView === "mock" && contextLocation.mockActive);
  const fallbackTrainingTopic = isTrainingContext
    ? (localTopicForProblemId(contextLocation.workspace.problemId) ??
      topics.find(
        (topic) => topic.id === contextLocation.workspace.topicId,
      ) ??
      topics[0])
    : null;
  const fallbackAgentSurface: AgentSurface = {
    getProblem: () =>
      fallbackTrainingTopic
        ? {
            kind: "problem",
            platform: "local",
            topicId: canonicalProblemIdForTopic(fallbackTrainingTopic),
            title: fallbackTrainingTopic.title,
            difficulty: fallbackTrainingTopic.difficulty,
            pattern: fallbackTrainingTopic.pattern,
            prompt: fallbackTrainingTopic.prompt,
            clarifyQuestions: fallbackTrainingTopic.clarifyQuestions,
            starterCode: fallbackTrainingTopic.starterCode,
            code: "",
            revision: 0,
            lastRun: null,
            capabilities: {
              localRun: false,
              applyEdit: false,
              referenceSolution: false,
            },
          }
        : {
            kind: "page",
            platform: "local",
            topicId: `page:${contextView}`,
            title: pageTitle,
            difficulty: "",
            pattern: "应用页面",
            prompt: pageSummary,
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
          },
    runSamples: async () => {
      throw new Error("当前页面没有可运行的本地题目代码。");
    },
    getHistory: () => ({
      progress: null,
      recentSessions: [...snapshot.sessions]
        .sort((left, right) => right.completedAt - left.completedAt)
        .slice(0, 5)
        .map((session) => ({
          kind: session.kind,
          passed: session.passed,
          durationSeconds: session.durationSeconds,
          rating: session.rating,
          completedAt: session.completedAt,
        })),
      needsReview: snapshot.failedReviewIds.length > 0,
      note: null,
    }),
    getReference: () => null,
    applyProposal: () => ({
      status: "error",
      message: "请返回对应题目训练页后再应用这份代码提案。",
    }),
    undoProposal: () => ({
      status: "error",
      message: "请返回对应题目训练页后再撤销这次修改。",
    }),
  };
  const activeContextSurface = contextTab
    ? agentSurfaces[contextTab.id] ?? null
    : null;
  const resolvedAgentSurface =
    contextTab &&
    isTrainingContext &&
    activeContextSurface
      ? activeContextSurface
      : fallbackAgentSurface;
  let agentTabOrdinal = 0;
  const windowTabs = tabState.tabs.map((tab) => {
    let title = tabTitleForLocation(tab.location, resolveTopicTitle);
    if (tab.location.view === "agent") {
      agentTabOrdinal += 1;
      if (agentTabOrdinal > 1) title = `${title} ${agentTabOrdinal}`;
    }
    return {
      id: tab.id,
      title,
      view: tab.location.view,
    };
  });
  const windowTabTitleById = new Map(
    windowTabs.map((tab) => [tab.id, tab.title] as const),
  );
  const openTabIds = new Set(tabState.tabs.map((tab) => tab.id));
  const recentPageItems: RecentPageItem[] = tabState.recentPages.map(
    (entry) => ({
      tabId: entry.tabId,
      title:
        windowTabTitleById.get(entry.tabId) ??
        tabTitleForLocation(entry.location, resolveTopicTitle),
      view: entry.location.view,
      isOpen: openTabIds.has(entry.tabId),
      isActive: entry.tabId === tabState.activeTabId,
    }),
  );

  function renderTabView(tab: AppTab, active: boolean) {
    const {
      view: tabView,
      workspace: tabWorkspace,
      mockActive: tabMockActive,
      mockDuration: tabMockDuration,
      leetcodeTarget: tabLeetCodeTarget,
      nowcoderTarget: tabNowCoderTarget,
      patternSelection: tabPatternSelection,
      agentStartNewSession: tabAgentStartNewSession,
    } = tab.location;
    const workspaceLocalTopic = localTopicForProblemId(
      tabWorkspace.problemId,
    );
    const tabTopic =
      workspaceLocalTopic ??
      topics.find(
        (topic) =>
          topic.id === tabWorkspace.topicId ||
          topic.slug === tabWorkspace.topicId,
      ) ??
      topics[0];
    const tabNotes =
      snapshot.notes[normalizeProblemId(tabWorkspace.problemId)] ??
      snapshot.notes[tabWorkspace.problemId] ??
      [];

    switch (tabView) {
      case "home":
        return (
          <HomeView
            snapshot={snapshot}
            readiness={readiness}
            recommendation={recommendation}
            plan={plan}
            dueTopics={dueTopics}
            solvedCount={localSolvedCount}
            daily={daily}
            onOpenDailyProblem={openLeetCodeProblem}
            onStartTopic={startTopic}
            onOpenPatterns={openPatterns}
            onOpenGoal={() => openSettings("learning")}
          />
        );
      case "problems":
        return (
          <ProblemsView
            source={tab.location.problemSource ?? "leetcode"}
            onSourceChange={openProblems}
            leetcode={
              <LeetCodePage
                leetcodeAccount={leetcodeAccount}
                leetcodeSync={leetcodeSync}
                archivedNotes={snapshot.notes}
                onOpenProblem={openLeetCodeProblem}
                onOpenSettings={() => openSettings("accounts")}
                onDeleteArchivedNote={deleteArchivedNote}
                onUpdateArchivedNote={updateArchivedNote}
                onGenerateSolution={generateSolution}
              />
            }
            nowcoder={
              <NowCoderPage
                account={nowCoderAccount}
                loginBusy={nowCoderLoginBusy}
                restoreBusy={nowCoderRestoreBusy}
                loginMessage={nowCoderLoginMessage}
                archivedNotes={snapshot.notes}
                onOpenProblem={openNowCoderProblem}
                onLogin={() => void handleLoginNowCoder()}
                onRestore={() => void handleRestoreNowCoder()}
                onCancelLogin={() => void handleCancelNowCoderLogin()}
                onLogout={() => void handleLogoutNowCoder()}
                onDeleteArchivedNote={deleteArchivedNote}
                onUpdateArchivedNote={updateArchivedNote}
                onGenerateSolution={generateSolution}
              />
            }
          />
        );
      case "workspace": {
        if (tabWorkspace.mode === "leetcode") {
          const slug =
            tabLeetCodeTarget?.slug ??
            leetcodeSlugFromProblemId(tabWorkspace.problemId);
          const target: LeetCodeTarget | undefined =
            tabLeetCodeTarget ??
            (slug
              ? {
                  slug,
                  title:
                    workspaceLocalTopic?.title ??
                    resolveTopicTitle(tabWorkspace.topicId),
                  difficulty: workspaceLocalTopic?.difficulty,
                  paidOnly: workspaceLocalTopic?.paidOnly,
                  questionNumber: workspaceLocalTopic?.questionNumber
                    ? String(workspaceLocalTopic.questionNumber)
                    : undefined,
                  source: "list",
                }
              : undefined);
          if (!target) {
            return (
              <LeetCodePage
                leetcodeAccount={leetcodeAccount}
                leetcodeSync={leetcodeSync}
                archivedNotes={snapshot.notes}
                onOpenProblem={openLeetCodeProblem}
                onOpenSettings={() => openSettings("accounts")}
                onDeleteArchivedNote={deleteArchivedNote}
                onUpdateArchivedNote={updateArchivedNote}
                onGenerateSolution={generateSolution}
              />
            );
          }
          return (
            <LeetCodeWorkspace
              key={`${target.slug}-${target.source ?? "list"}`}
              target={target}
              leetcodeAccount={leetcodeAccount}
              leetcodeStatus={
                leetcodeSync.solved.has(target.slug)
                  ? "solved"
                  : leetcodeSync.attempted.has(target.slug)
                    ? "attempted"
                    : "none"
              }
              active={active}
              onSubmission={recordSubmission}
              onRefreshSync={leetcodeSync.refresh}
              notes={tabNotes}
              localTopic={workspaceLocalTopic}
              video={
                workspaceLocalTopic
                  ? snapshot.videos[workspaceLocalTopic.id]
                  : undefined
              }
              onSaveVideo={saveVideo}
              onSaveReflection={saveReflectionNote}
              onDeleteNote={deleteArchivedNote}
              onUpdateNote={updateArchivedNote}
              onGenerateSolution={generateSolution}
              onSwitchToLocal={() =>
                switchToGuided(tabWorkspace.problemId)
              }
            />
          );
        }
        if (tabWorkspace.mode === "nowcoder") {
          if (!tabNowCoderTarget) {
            return (
              <NowCoderPage
                account={nowCoderAccount}
                loginBusy={nowCoderLoginBusy}
                restoreBusy={nowCoderRestoreBusy}
                loginMessage={nowCoderLoginMessage}
                archivedNotes={snapshot.notes}
                onOpenProblem={openNowCoderProblem}
                onLogin={() => void handleLoginNowCoder()}
                onRestore={() => void handleRestoreNowCoder()}
                onCancelLogin={() => void handleCancelNowCoderLogin()}
                onLogout={() => void handleLogoutNowCoder()}
                onDeleteArchivedNote={deleteArchivedNote}
                onUpdateArchivedNote={updateArchivedNote}
                onGenerateSolution={generateSolution}
              />
            );
          }
          return (
            <NowCoderWorkspace
              key={`${tabNowCoderTarget.uuid}-${tabNowCoderTarget.tqId ?? ""}`}
              target={tabNowCoderTarget}
              account={nowCoderAccount}
              active={active}
              onSubmission={recordSubmission}
              notes={tabNotes}
              topic={workspaceLocalTopic}
              video={
                workspaceLocalTopic
                  ? snapshot.videos[workspaceLocalTopic.id]
                  : undefined
              }
              onSaveVideo={saveVideo}
              onSaveReflection={saveReflectionNote}
              onDeleteNote={deleteArchivedNote}
              onUpdateNote={updateArchivedNote}
              onGenerateSolution={generateSolution}
            />
          );
        }
        return (
          <ScopedTrainingWorkspace
            key={`${tabWorkspace.mode}-${tabWorkspace.problemId}-${tabWorkspace.key}`}
            tabId={tab.id}
            onRegisterAgentSurface={registerAgentSurface}
            active={active}
            topic={workspaceLocalTopic ?? tabTopic}
            snapshot={snapshot}
            mode="practice"
            sessionKind={tabWorkspace.sessionKind ?? "focused"}
            initialStep={tabWorkspace.initialStep}
            onBack={() => navigate("home")}
            onStepChange={(nextStep) =>
              syncPracticeStepForTab(tab.id, nextStep)
            }
            onSubmission={(result, code) => {
              recordSubmission({
                topicId: tabWorkspace.problemId,
                code,
                passed: result.passed,
                passedCount: result.passedCount,
                totalCount: result.totalCount,
                durationMs: result.durationMs,
                output: result.output,
              });
            }}
            onComplete={completeTraining}
            onSaveVideo={saveVideo}
            onSaveReflection={saveReflectionNote}
            onOpenPatterns={openPatterns}
            onNextTopic={() => nextTopic(workspaceLocalTopic?.id ?? tabTopic.id)}
            onSwitchToPlatform={
              workspaceLocalTopic
                ? () => openPlatformForTopic(workspaceLocalTopic)
                : undefined
            }
            onDeleteArchivedNote={deleteArchivedNote}
            onUpdateArchivedNote={updateArchivedNote}
            onGenerateSolution={generateSolution}
          />
        );
      }
      case "mock":
        return tabMockActive ? (
          <ScopedTrainingWorkspace
            key={`mock-${tabWorkspace.problemId}-${tabWorkspace.key}`}
            tabId={tab.id}
            onRegisterAgentSurface={registerAgentSurface}
            active={active}
            topic={tabTopic}
            snapshot={snapshot}
            mode="mock"
            sessionKind="mock"
            mockDurationMinutes={tabMockDuration}
            initialStep="understand"
            onBack={leaveMockWorkspace}
            onSubmission={(result, code) => {
              recordSubmission({
                topicId: tabWorkspace.problemId,
                code,
                passed: result.passed,
                passedCount: result.passedCount,
                totalCount: result.totalCount,
                durationMs: result.durationMs,
                output: result.output,
              });
            }}
            onComplete={completeTraining}
            onSaveVideo={saveVideo}
            onSaveReflection={saveReflectionNote}
            onOpenPatterns={openPatterns}
            onDeleteArchivedNote={deleteArchivedNote}
            onUpdateArchivedNote={updateArchivedNote}
            onGenerateSolution={generateSolution}
          />
        ) : (
          <MockSetup
            topics={topics}
            recommended={recommendation.topic}
            onStart={startMock}
          />
        );
      case "patterns":
        return (
          <PatternsView
            key={tabPatternSelection ?? "all"}
            topics={topics}
            initialPatternId={tabPatternSelection}
            archivedNotes={snapshot.notes}
            onPractice={(topicId) =>
              startTopic(topicId, "focused", "understand")
            }
            onUpdateArchivedNote={updateArchivedNote}
            onDeleteArchivedNote={deleteArchivedNote}
            onGenerateSolution={generateSolution}
          />
        );
      case "agent":
        return (
          <AgentPanel
            surface={resolvedAgentSurface}
            startInNewSession={tabAgentStartNewSession}
            onOpenModelSettings={() => openSettings("agent")}
            onOpenSettings={() => openSettings()}
            onOpenShortcuts={() => setShortcutsOpen(true)}
            onArchiveNote={(note) => {
              archiveSolutionNote(note);
            }}
          />
        );
    }
  }

  return (
    <>
      <div className="app-frame">
        <WindowTabs
          tabs={windowTabs}
          activeTabId={tabState.activeTabId}
          canGoBack={canGoBackInTabs(tabState)}
          canGoForward={canGoForwardInTabs(tabState)}
          onBack={goBack}
          onForward={goForward}
          onActivate={activateTab}
          onClose={closeTab}
          onOpenView={navigate}
        />
        <div
          className={`app-shell ${
            sidebarCollapsed ? "is-sidebar-collapsed" : ""
          }`}
        >
          <Sidebar
            view={view}
            collapsed={sidebarCollapsed}
            profile={snapshot.profile}
            leetcodeAccount={leetcodeAccount}
            nowCoderAccount={nowCoderAccount}
            readiness={readiness.score}
            onToggleCollapsed={() =>
              setSidebarCollapsed((current) => !current)
            }
            onNavigate={navigate}
            onOpenLearningSettings={() => openSettings("learning")}
            onOpenAccountSettings={() => openSettings("accounts")}
          />

          <div className="app-workspace">
            <div className="app-content">
              <div className="app-main-view">
                {tabState.tabs.map((tab) => {
                  const active = tab.id === tabState.activeTabId;
                  return (
                    <div
                      key={tab.id}
                      className={`app-tab-panel ${
                        active ? "is-active" : ""
                      }`}
                      aria-hidden={!active}
                      inert={!active}
                    >
                      {renderTabView(tab, active)}
                    </div>
                  );
                })}
              </div>

            </div>
            <StatusBar
              readiness={readiness.score}
              focusMinutes={Math.round(snapshot.totalFocusSeconds / 60)}
              onOpenShortcuts={() => setShortcutsOpen(true)}
            />
          </div>
        </div>
      </div>

      {settingsOpen && (
        <SettingsModal
          category={settingsCategory}
          onCategoryChange={setSettingsCategory}
          theme={theme}
          onThemeChange={setTheme}
          profile={snapshot.profile}
          leetcodeAccount={leetcodeAccount}
          nowCoderAccount={nowCoderAccount}
          leetcodeLoginBusy={leetcodeLoginBusy}
          leetcodeLoginMessage={leetcodeLoginMessage}
          leetcodeRestoreBusy={leetcodeRestoreBusy}
          nowCoderLoginBusy={nowCoderLoginBusy}
          nowCoderLoginMessage={nowCoderLoginMessage}
          nowCoderRestoreBusy={nowCoderRestoreBusy}
          generatedAssetCount={storage.generatedAssetCount}
          onClose={() => setSettingsOpen(false)}
          onSave={updateProfile}
          onOpenShortcuts={() => {
            setSettingsOpen(false);
            setShortcutsOpen(true);
          }}
          onRefreshLeetcodeAccount={refreshLeetcodeAccount}
          onRestoreLeetcode={() => void handleRestoreLeetcode()}
          onLoginLeetcode={() => void handleLoginLeetcode()}
          onCancelLeetcodeLogin={() => void handleCancelLeetcodeLogin()}
          onLogoutLeetcode={() => void handleLogoutLeetcode()}
          onLoginNowCoder={() => void handleLoginNowCoder()}
          onRestoreNowCoder={() => void handleRestoreNowCoder()}
          onCancelNowCoderLogin={() => void handleCancelNowCoderLogin()}
          onLogoutNowCoder={() => void handleLogoutNowCoder()}
          onClearGeneratedCache={storage.clearGeneratedCache}
        />
      )}
      {shortcutsOpen && (
        <ShortcutModal onClose={() => setShortcutsOpen(false)} />
      )}
      {searchOpen && (
        <CommandPalette
          topics={topics}
          snapshot={snapshot}
          onSelect={handleCommandAction}
          onClose={() => setSearchOpen(false)}
        />
      )}
      {recentPagesOpen && (
        <RecentPagesModal
          items={recentPageItems}
          onSelect={openRecentPage}
          onClose={() => setRecentPagesOpen(false)}
        />
      )}
      <StorageNotice storage={storage} />
    </>
  );
}
