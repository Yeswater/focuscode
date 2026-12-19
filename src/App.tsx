import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { topics } from "./data/topics";
import { GoalModal } from "./components/GoalModal";
import { HomeView } from "./components/HomeView";
import { Hot200View } from "./components/Hot200View";
import { LeetCodePage } from "./components/LeetCodePage";
import { LeetCodeWorkspace } from "./components/LeetCodeWorkspace";
import { MockSetup } from "./components/MockSetup";
import { PatternsView } from "./components/PatternsView";
import { PlatformView } from "./components/PlatformView";
import { Sidebar } from "./components/Sidebar";
import { ShortcutModal } from "./components/ShortcutModal";
import {
  TrainingWorkspace,
  type TrainingStep,
} from "./components/TrainingWorkspace";
import { useSnapshot } from "./lib/storage";
import {
  beginLeetCodeLogin,
  cancelLeetCodeLogin,
  disconnectedLeetCodeAccount,
  getLeetCodeAccount,
  getLeetCodeLoginState,
  logoutLeetCode,
  type LeetCodeAccount,
} from "./lib/leetcode-account";
import { isTauriRuntime } from "./lib/runtime";
import { useLeetCodeSync } from "./lib/use-leetcode-sync";
import {
  getDueTopics,
  getReadiness,
  getRecommendation,
  getTodayPlan,
} from "./lib/training";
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
};

const SIDEBAR_STORAGE_KEY = "focuscode.sidebar.collapsed";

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

function initialSidebarCollapsed() {
  try {
    return window.localStorage.getItem(SIDEBAR_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function sameLocation(left: AppLocation, right: AppLocation) {
  return (
    left.view === right.view &&
    left.patternSelection === right.patternSelection &&
    left.mockActive === right.mockActive &&
    left.mockDuration === right.mockDuration &&
    sameLeetCodeTarget(left.leetcodeTarget, right.leetcodeTarget) &&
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

export default function App() {
  const {
    snapshot,
    recordSubmission,
    saveVideo,
    updateProfile,
    completeTraining,
    setHot200Status,
  } = useSnapshot();
  const [location, setLocation] = useState<AppLocation>(createInitialLocation);
  const locationRef = useRef(location);
  const historyRef = useRef<{ entries: AppLocation[]; index: number }>({
    entries: [location],
    index: 0,
  });
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    initialSidebarCollapsed,
  );
  const [goalOpen, setGoalOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [leetcodeAccount, setLeetcodeAccount] = useState<LeetCodeAccount>(
    disconnectedLeetCodeAccount,
  );
  const [leetcodeLoginBusy, setLeetcodeLoginBusy] = useState(false);
  const [leetcodeLoginMessage, setLeetcodeLoginMessage] = useState<
    string | null
  >(null);
  const leetcodeSync = useLeetCodeSync(leetcodeAccount);
  const loginPollRef = useRef<number | null>(null);
  const loginRunRef = useRef(0);
  const {
    view,
    patternSelection,
    workspace,
    mockActive,
    mockDuration,
    leetcodeTarget,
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
    });
  }

  function openLeetCodeProblem(target: LeetCodeTarget) {
    const current = locationRef.current;
    commitLocation({
      ...current,
      view: "leetcode",
      mockActive: false,
      leetcodeTarget: target,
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

  function startMock(topicId: string, durationMinutes: number) {
    const current = locationRef.current;
    commitLocation({
      ...current,
      view: "mock",
      mockDuration: durationMinutes,
      mockActive: true,
      leetcodeTarget: undefined,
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
          setLeetcodeLoginMessage("登录成功，会话已保存到系统凭据库。");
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

  useEffect(() => {
    try {
      window.localStorage.setItem(
        SIDEBAR_STORAGE_KEY,
        sidebarCollapsed ? "1" : "0",
      );
    } catch {}
  }, [sidebarCollapsed]);

  useEffect(() => {
    void refreshLeetcodeAccount();
    return () => {
      stopLoginPolling();
    };
  }, [refreshLeetcodeAccount]);

  useEffect(() => {
    function handleContextMenu(event: MouseEvent) {
      event.preventDefault();
    }

    window.addEventListener("contextmenu", handleContextMenu);
    return () => window.removeEventListener("contextmenu", handleContextMenu);
  }, []);

  useEffect(() => {
    function handleGlobalShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      const modifier = event.metaKey || event.ctrlKey;
      const singlePrimaryModifier = event.metaKey !== event.ctrlKey;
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
      if (
        modifier &&
        !event.altKey &&
        !event.shiftKey &&
        (event.code === "Comma" || event.key === ",")
      ) {
        event.preventDefault();
        if (event.repeat) return;
        setGoalOpen((current) => {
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
        readiness={readiness.score}
        onToggleCollapsed={() => setSidebarCollapsed((current) => !current)}
        onNavigate={navigate}
        onOpenGoal={() => setGoalOpen(true)}
      />

      <div className="app-content">
        {view === "home" && (
          <HomeView
            snapshot={snapshot}
            readiness={readiness}
            recommendation={recommendation}
            plan={plan}
            dueTopics={dueTopics}
            onStartTopic={startTopic}
            onOpenPatterns={openPatterns}
            onOpenGoal={() => setGoalOpen(true)}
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
              onOpenSettings={() => setGoalOpen(true)}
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

      {goalOpen && (
        <GoalModal
          profile={snapshot.profile}
          leetcodeAccount={leetcodeAccount}
          leetcodeLoginBusy={leetcodeLoginBusy}
          leetcodeLoginMessage={leetcodeLoginMessage}
          onClose={() => setGoalOpen(false)}
          onSave={updateProfile}
          onRefreshLeetcodeAccount={refreshLeetcodeAccount}
          onLoginLeetcode={() => void handleLoginLeetcode()}
          onCancelLeetcodeLogin={() => void handleCancelLeetcodeLogin()}
          onLogoutLeetcode={() => void handleLogoutLeetcode()}
        />
      )}
      {shortcutsOpen && (
        <ShortcutModal onClose={() => setShortcutsOpen(false)} />
      )}
    </div>
  );
}
