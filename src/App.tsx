import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { AgentSurface } from "./agent/surface";
import { AgentPanel } from "./components/AgentPanel";
import { BrandMark } from "./components/BrandMark";
import { topics } from "./data/topics";
import { CommandPalette } from "./components/CommandPalette";
import { HomeView } from "./components/HomeView";
import { Hot200View } from "./components/Hot200View";
import { LeetCodePage } from "./components/LeetCodePage";
import { LeetCodeWorkspace } from "./components/LeetCodeWorkspace";
import { MockSetup } from "./components/MockSetup";
import { NowCoderPage } from "./components/NowCoderPage";
import { NowCoderWorkspace } from "./components/NowCoderWorkspace";
import { PatternsView } from "./components/PatternsView";
import { PlatformView } from "./components/PlatformView";
import {
  SettingsModal,
  type SettingsCategory,
} from "./components/SettingsModal";
import { Sidebar } from "./components/Sidebar";
import { ShortcutModal } from "./components/ShortcutModal";
import { StatusBar } from "./components/StatusBar";
import { StorageNotice } from "./components/StorageNotice";
import {
  TrainingWorkspace,
  type TrainingStep,
} from "./components/TrainingWorkspace";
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
  getReadiness,
  getRecommendation,
  getTodayPlan,
} from "./lib/training";
import { invalidateSessionQueries } from "./lib/query-cache";
import type { CommandAction } from "./lib/command-search";
import type {
  AppView,
  LeetCodeTarget,
  TrainingSession,
} from "./types";

type WorkspaceSession = {
  topicId: string;
  kind: TrainingSession["kind"];
  initialStep: TrainingStep;
  key: number;
};

type AppLocation = {
  view: AppView;
  patternSelection?: string;
  workspace: WorkspaceSession;
  mockActive: boolean;
  mockDuration: number;
  leetcodeTarget?: LeetCodeTarget;
  nowcoderTarget?: NowCoderProblemTarget;
};

const SIDEBAR_STORAGE_KEY = "focuscode.navRail.collapsed";
const themeCodec = createJsonCodec(normalizeTheme);

function createInitialLocation(): AppLocation {
  return {
    view: "home",
    workspace: {
      topicId: topics[0].id,
      kind: "focused",
      initialStep: "understand",
      key: 0,
    },
    mockActive: false,
    mockDuration: 45,
  };
}

function sameLocation(left: AppLocation, right: AppLocation) {
  return (
    left.view === right.view &&
    left.patternSelection === right.patternSelection &&
    left.mockActive === right.mockActive &&
    left.mockDuration === right.mockDuration &&
    sameLeetCodeTarget(left.leetcodeTarget, right.leetcodeTarget) &&
    sameNowCoderTarget(left.nowcoderTarget, right.nowcoderTarget) &&
    left.workspace.topicId === right.workspace.topicId &&
    left.workspace.kind === right.workspace.kind &&
    left.workspace.initialStep === right.workspace.initialStep &&
    left.workspace.key === right.workspace.key
  );
}

function sameLeetCodeTarget(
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

function sameNowCoderTarget(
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
    saveVideo,
    updateProfile,
    completeTraining,
    setHot200Status,
    archiveSolutionNote,
    deleteArchivedNote,
  } = useSnapshot();
  const [location, setLocation] = useState<AppLocation>(createInitialLocation);
  const locationRef = useRef(location);
  const historyRef = useRef<{ entries: AppLocation[]; index: number }>({
    entries: [location],
    index: 0,
  });
  const [sidebarCollapsed, setSidebarCollapsed] = usePersistentValue(
    "learning",
    `setting:${SIDEBAR_STORAGE_KEY}`,
    true,
    booleanCodec(),
  );
  const [agentCollapsed, setAgentCollapsed] = usePersistentValue(
    "learning",
    "setting:focuscode.agentPanel.collapsed",
    false,
    booleanCodec(),
  );
  const [theme, setTheme] = usePersistentValue(
    "learning",
    `setting:${THEME_STORAGE_KEY}`,
    DEFAULT_THEME,
    themeCodec,
  );
  const [activeAgentSurface, setActiveAgentSurface] =
    useState<AgentSurface | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsCategory, setSettingsCategory] =
    useState<SettingsCategory>("agent");
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const searchOpenRef = useRef(false);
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
  const loginPollRef = useRef<number | null>(null);
  const loginRunRef = useRef(0);
  const nowCoderLoginPollRef = useRef<number | null>(null);
  const nowCoderLoginRunRef = useRef(0);
  const {
    view,
    patternSelection,
    workspace,
    mockActive,
    mockDuration,
    leetcodeTarget,
    nowcoderTarget,
  } = location;

  const recommendation = useMemo(
    () => getRecommendation(snapshot, topics),
    [snapshot],
  );
  const readiness = useMemo(
    () => getReadiness(snapshot, topics),
    [snapshot],
  );
  const plan = useMemo(
    () => getTodayPlan(snapshot, topics),
    [snapshot],
  );
  const dueTopics = useMemo(
    () => getDueTopics(snapshot, topics),
    [snapshot],
  );
  const activeTopic =
    topics.find((topic) => topic.id === workspace.topicId) ?? topics[0];

  function scrollTop() {
    window.scrollTo(0, 0);
    document
      .querySelectorAll<HTMLElement>(".page, .workspace-page")
      .forEach((element) => {
        element.scrollTop = 0;
      });
  }

  function applyLocation(next: AppLocation) {
    locationRef.current = next;
    setLocation(next);
  }

  function commitLocation(next: AppLocation) {
    if (sameLocation(locationRef.current, next)) return;
    const history = historyRef.current;
    const entries = [...history.entries.slice(0, history.index + 1), next];
    historyRef.current = { entries, index: entries.length - 1 };
    applyLocation(next);
    scrollTop();
  }

  function goBack() {
    const history = historyRef.current;
    if (history.index <= 0) return;
    const index = history.index - 1;
    historyRef.current = { entries: history.entries, index };
    applyLocation(history.entries[index]);
    scrollTop();
  }

  function goForward() {
    const history = historyRef.current;
    if (history.index >= history.entries.length - 1) return;
    const index = history.index + 1;
    historyRef.current = { entries: history.entries, index };
    applyLocation(history.entries[index]);
    scrollTop();
  }

  function startTopic(
    topicId: string,
    kind: "focused" | "review" | "mock",
    initialStep: TrainingStep = "understand",
  ) {
    const current = locationRef.current;
    commitLocation({
      ...current,
      view: "practice",
      mockActive: false,
      leetcodeTarget: undefined,
      nowcoderTarget: undefined,
      workspace: {
        topicId,
        kind,
        initialStep,
        key: current.workspace.key + 1,
      },
    });
  }

  function navigate(nextView: AppView) {
    const current = locationRef.current;
    if (nextView === "practice" && current.view !== "practice") {
      startTopic(
        recommendation.topic.id,
        recommendation.kind,
        "understand",
      );
      return;
    }
    commitLocation({
      ...current,
      view: nextView,
      mockActive: nextView === "mock" ? false : current.mockActive,
      leetcodeTarget: undefined,
      nowcoderTarget: undefined,
      patternSelection:
        nextView === "patterns" ? undefined : current.patternSelection,
    });
  }

  function openPatterns(patternId?: string) {
    commitLocation({
      ...locationRef.current,
      view: "patterns",
      patternSelection: patternId,
      leetcodeTarget: undefined,
      nowcoderTarget: undefined,
    });
  }

  function openLeetCodeList() {
    const current = locationRef.current;
    if (current.view === "leetcode" && !current.leetcodeTarget) return;
    commitLocation({
      ...current,
      view: "leetcode",
      mockActive: false,
      leetcodeTarget: undefined,
      nowcoderTarget: undefined,
    });
  }

  function openLeetCodeProblem(target: LeetCodeTarget) {
    const current = locationRef.current;
    commitLocation({
      ...current,
      view: "leetcode",
      mockActive: false,
      leetcodeTarget: target,
      nowcoderTarget: undefined,
    });
  }

  function closeLeetCodeWorkspace() {
    const current = locationRef.current;
    if (current.leetcodeTarget?.source === "hot200") {
      navigate("hot200");
      return;
    }
    openLeetCodeList();
  }

  function openNowCoderList() {
    const current = locationRef.current;
    if (current.view === "nowcoder" && !current.nowcoderTarget) return;
    commitLocation({
      ...current,
      view: "nowcoder",
      mockActive: false,
      leetcodeTarget: undefined,
      nowcoderTarget: undefined,
    });
  }

  function openNowCoderProblem(target: NowCoderProblemTarget) {
    const current = locationRef.current;
    commitLocation({
      ...current,
      view: "nowcoder",
      mockActive: false,
      leetcodeTarget: undefined,
      nowcoderTarget: target,
    });
  }

  function closeNowCoderWorkspace() {
    openNowCoderList();
  }

  function startMock(topicId: string, durationMinutes: number) {
    const current = locationRef.current;
    commitLocation({
      ...current,
      view: "mock",
      mockDuration: durationMinutes,
      mockActive: true,
      leetcodeTarget: undefined,
      nowcoderTarget: undefined,
      workspace: {
        topicId,
        kind: "mock",
        initialStep: "understand",
        key: current.workspace.key + 1,
      },
    });
  }

  function leaveMockWorkspace() {
    commitLocation({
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
      case "toggle-sidebar":
        setSidebarCollapsed((current) => !current);
        break;
    }
  }

  function syncPracticeStep(nextStep: TrainingStep) {
    const current = locationRef.current;
    if (current.workspace.initialStep === nextStep) return;
    const updated: AppLocation = {
      ...current,
      workspace: { ...current.workspace, initialStep: nextStep },
    };
    locationRef.current = updated;
    const history = historyRef.current;
    const entries = [...history.entries];
    entries[history.index] = updated;
    historyRef.current = { entries, index: history.index };
    setLocation(updated);
  }

  function nextTopic() {
    const currentIndex = topics.findIndex(
      (topic) => topic.id === activeTopic.id,
    );
    const candidates = [...topics.slice(currentIndex + 1), ...topics.slice(0, currentIndex)];
    const next =
      candidates.find(
        (topic) =>
          snapshot.progress[topic.id]?.status !== "mastered" &&
          topic.id !== activeTopic.id,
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
          setSearchOpen(true);
        }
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
      const rightPanelShortcut = isMac
        ? event.metaKey && event.ctrlKey && !event.altKey
        : event.ctrlKey && event.altKey && !event.metaKey;
      if (
        rightPanelShortcut &&
        !event.shiftKey &&
        !event.repeat &&
        (event.code === "KeyB" || event.key.toLowerCase() === "b")
      ) {
        if (document.querySelector('[aria-modal="true"]')) return;
        event.preventDefault();
        setAgentCollapsed((current) => !current);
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

  const pageTitle =
    view === "home"
      ? "今日计划"
      : view === "hot200"
        ? "Hot 200"
        : view === "leetcode"
          ? leetcodeTarget?.title ?? "LeetCode 题库"
          : view === "nowcoder"
            ? nowcoderTarget?.title ?? "牛客题库"
            : view === "practice" || view === "mock"
              ? activeTopic.title
              : view === "patterns"
                ? patternSelection
                  ? `题型速查 · ${patternSelection}`
                  : "题型速查"
                : "讲解工坊";
  const progressItems = Object.values(snapshot.progress);
  const attemptedCount = progressItems.filter((item) => item.attempts > 0).length;
  const masteredCount = progressItems.filter(
    (item) => item.status === "mastered",
  ).length;
  const pageSummary = [
    `当前 tab：${pageTitle}`,
    `学习目标：${snapshot.profile.targetDays} 天，每天 ${snapshot.profile.dailyMinutes} 分钟，当前阶段 ${snapshot.profile.level}`,
    `学习概况：已练习 ${attemptedCount}/${topics.length} 题，掌握 ${masteredCount} 题，到期复习 ${dueTopics.length} 题，面试就绪度 ${readiness.score}`,
    `训练记录：完成 ${snapshot.sessions.length} 次训练，连续学习 ${snapshot.streakDays} 天，累计专注 ${Math.round(snapshot.totalFocusSeconds / 60)} 分钟`,
    view === "leetcode"
      ? `LeetCode：${leetcodeAccount.connected ? `已连接 ${leetcodeAccount.username ?? "账号"}` : "未连接"}，同步已解决 ${leetcodeSync.solved.size} 题，尝试过 ${leetcodeSync.attempted.size} 题`
      : view === "nowcoder"
        ? `牛客：${nowCoderAccount.connected ? `已连接 ${nowCoderAccount.username ?? "账号"}` : "未连接"}`
        : view === "hot200"
          ? `Hot 200：已完成 ${Object.values(snapshot.hot200Progress).filter((status) => status === "done").length} 题`
          : "",
  ]
    .filter(Boolean)
    .join("\n");
  const fallbackAgentSurface: AgentSurface = {
    getProblem: () => ({
      kind: "page",
      platform: "local",
      topicId: `page:${view}`,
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
    }),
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
  const resolvedAgentSurface =
    (view === "practice" || (view === "mock" && mockActive)) &&
    activeAgentSurface
      ? activeAgentSurface
      : fallbackAgentSurface;

  return (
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
        onToggleCollapsed={() => setSidebarCollapsed((current) => !current)}
        onNavigate={navigate}
        onOpenLearningSettings={() => openSettings("learning")}
        onOpenAccountSettings={() => openSettings("accounts")}
      />

      <div className="app-workspace">
        <div className="app-content">
          <div className="app-main-view">
        {view === "home" && (
          <HomeView
            snapshot={snapshot}
            readiness={readiness}
            recommendation={recommendation}
            plan={plan}
            dueTopics={dueTopics}
            onStartTopic={startTopic}
            onOpenPatterns={openPatterns}
            onOpenGoal={() => openSettings("learning")}
          />
        )}

        {view === "hot200" && (
          <Hot200View
            snapshot={snapshot}
            topics={topics}
            leetcodeAccount={leetcodeAccount}
            leetcodeSync={leetcodeSync}
            onPractice={(topicId) =>
              startTopic(topicId, "focused", "understand")
            }
            onOpenLeetCode={openLeetCodeProblem}
            onSetStatus={setHot200Status}
          />
        )}

        {view === "leetcode" &&
          (leetcodeTarget ? (
            <LeetCodeWorkspace
              key={`${leetcodeTarget.slug}-${leetcodeTarget.source ?? "list"}`}
              target={leetcodeTarget}
              leetcodeAccount={leetcodeAccount}
              leetcodeStatus={
                leetcodeSync.solved.has(leetcodeTarget.slug)
                  ? "solved"
                  : leetcodeSync.attempted.has(leetcodeTarget.slug)
                    ? "attempted"
                    : "none"
              }
              onBack={closeLeetCodeWorkspace}
              onSubmission={recordSubmission}
              onRefreshSync={leetcodeSync.refresh}
            />
          ) : (
            <LeetCodePage
              leetcodeAccount={leetcodeAccount}
              leetcodeSync={leetcodeSync}
              onOpenProblem={openLeetCodeProblem}
              onOpenSettings={() => openSettings("accounts")}
            />
          ))}

        {view === "nowcoder" &&
          (nowcoderTarget ? (
            <NowCoderWorkspace
              key={`${nowcoderTarget.uuid}-${nowcoderTarget.tqId ?? ""}`}
              target={nowcoderTarget}
              account={nowCoderAccount}
              loginBusy={nowCoderLoginBusy}
              accountRestoreBusy={nowCoderRestoreBusy}
              onBack={closeNowCoderWorkspace}
              onLogin={() => void handleLoginNowCoder()}
              onRestore={() => void handleRestoreNowCoder()}
              onCancelLogin={() => void handleCancelNowCoderLogin()}
              onSubmission={recordSubmission}
            />
          ) : (
            <NowCoderPage
              account={nowCoderAccount}
              loginBusy={nowCoderLoginBusy}
              restoreBusy={nowCoderRestoreBusy}
              loginMessage={nowCoderLoginMessage}
              onOpenProblem={openNowCoderProblem}
              onLogin={() => void handleLoginNowCoder()}
              onRestore={() => void handleRestoreNowCoder()}
              onCancelLogin={() => void handleCancelNowCoderLogin()}
              onLogout={() => void handleLogoutNowCoder()}
            />
          ))}

        {view === "practice" && (
          <TrainingWorkspace
            key={`${workspace.kind}-${workspace.topicId}-${workspace.key}`}
            topic={activeTopic}
            snapshot={snapshot}
            mode="practice"
            sessionKind={
              workspace.kind === "mock" ? "focused" : workspace.kind
            }
            initialStep={workspace.initialStep}
            onBack={() => navigate("home")}
            onStepChange={syncPracticeStep}
            onSubmission={(result, code) => {
              recordSubmission({
                topicId: activeTopic.id,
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
            onOpenPatterns={openPatterns}
            onNextTopic={nextTopic}
            onAgentSurfaceChange={setActiveAgentSurface}
            onDeleteArchivedNote={deleteArchivedNote}
          />
        )}

        {view === "mock" &&
          (mockActive ? (
            <TrainingWorkspace
              key={`mock-${workspace.topicId}-${workspace.key}`}
              topic={activeTopic}
              snapshot={snapshot}
              mode="mock"
              sessionKind="mock"
              mockDurationMinutes={mockDuration}
              initialStep="understand"
              onBack={leaveMockWorkspace}
              onSubmission={(result, code) => {
                recordSubmission({
                  topicId: activeTopic.id,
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
              onOpenPatterns={openPatterns}
              onAgentSurfaceChange={setActiveAgentSurface}
              onDeleteArchivedNote={deleteArchivedNote}
            />
          ) : (
            <MockSetup
              topics={topics}
              recommended={recommendation.topic}
              onStart={startMock}
            />
          ))}

        {view === "patterns" && (
          <PatternsView
            key={patternSelection ?? "all"}
            topics={topics}
            initialPatternId={patternSelection}
            onPractice={(topicId) =>
              startTopic(topicId, "focused", "understand")
            }
          />
        )}

        {view === "library" && (
          <PlatformView
            snapshot={snapshot}
            onSaveVideo={saveVideo}
          />
        )}
          </div>

          <AgentPanel
            surface={resolvedAgentSurface}
            collapsed={agentCollapsed}
            onToggleCollapsed={() =>
              setAgentCollapsed((current) => !current)
            }
            onOpenModelSettings={() => openSettings("agent")}
            onOpenSettings={() => openSettings()}
            onOpenShortcuts={() => setShortcutsOpen(true)}
            onArchiveNote={(note) => {
              archiveSolutionNote(note);
            }}
          />
        </div>
        <StatusBar
          readiness={readiness.score}
          focusMinutes={Math.round(snapshot.totalFocusSeconds / 60)}
          runtimeLabel={isTauriRuntime() ? "桌面端" : "浏览器预览"}
          onOpenShortcuts={() => setShortcutsOpen(true)}
        />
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
      <StorageNotice storage={storage} />
    </div>
  );
}
