import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type { AgentSurface } from "../agent/surface";
import { runJavaSolution } from "../lib/java-runner-client";
import {
  booleanCodec,
  stringCodec,
  usePersistentValue,
} from "../lib/persistent-value";
import {
  canonicalProblemIdForTopic,
  normalizeProblemId,
} from "../lib/problem-identity";
import { problemDraftStorageKey, readLegacyDraft } from "../lib/problem-drafts";
import {
  solutionGenerationContextFromTopic,
  type SolutionGenerationHandler,
} from "../lib/solution-generator";
import { isAiSolutionNote } from "../lib/solution-notes";
import { getReviewLabel, getTopicProgress } from "../lib/training";
import { useResizableSplit } from "../lib/use-resizable-split";
import { useCodeWorkbench } from "../lib/use-code-workbench";
import type { RunnerCaseResult, RunnerResult } from "../lib/runner";
import type {
  AppSnapshot,
  ArchivedSolutionNote,
  Confidence,
  Topic,
  TrainingSession,
  VideoAsset,
} from "../types";
import { EditorChrome, RunConsole } from "./CodeWorkbench";
import { Icon } from "./Icon";
import { JavaEditor } from "./JavaEditor";
import { MaterialsDrawer } from "./MaterialsDrawer";
import { ProblemStatement } from "./ProblemStatement";
import { SolutionNotesModal } from "./SolutionNotesModal";
import { SplitHandle } from "./SplitHandle";
import { WorkspaceStatusBar } from "./WorkspaceStatusBar";

export type TrainingStep = "understand" | "explain" | "code" | "review";

type TrainingWorkspaceProps = {
  topic: Topic;
  snapshot: AppSnapshot;
  mode: "practice" | "mock";
  sessionKind: TrainingSession["kind"];
  initialStep?: TrainingStep;
  mockDurationMinutes?: number;
  active?: boolean;
  onBack: () => void;
  onStepChange?: (step: TrainingStep) => void;
  onSubmission: (result: RunnerResult, code: string) => void;
  onComplete: (input: {
    topicId: string;
    kind: TrainingSession["kind"];
    passed: boolean;
    durationSeconds: number;
    rating: Confidence;
    note: string;
  }) => void;
  onSaveVideo: (video: VideoAsset) => void;
  onSaveReflection: (problemId: string, content: string) => void;
  onOpenPatterns: (patternId?: string) => void;
  onNextTopic?: () => void;
  onSwitchToPlatform?: () => void;
  onAgentSurfaceChange?: (surface: AgentSurface | null) => void;
  onDeleteArchivedNote?: (topicId: string, noteId: string) => void;
  onUpdateArchivedNote?: (note: ArchivedSolutionNote) => void;
  onGenerateSolution?: SolutionGenerationHandler;
};

const steps: Array<{
  id: TrainingStep;
  label: string;
}> = [
  { id: "understand", label: "读题澄清" },
  { id: "explain", label: "口述思路" },
  { id: "code", label: "手写代码" },
  { id: "review", label: "复盘巩固" },
];

const ratings: Array<{
  value: Confidence;
  label: string;
  description: string;
  tone: string;
}> = [
  { value: "again", label: "没写出来", description: "需要重新学思路", tone: "again" },
  { value: "hard", label: "靠提示通过", description: "明天再独立写一次", tone: "hard" },
  { value: "good", label: "独立写出", description: "三天后巩固一次", tone: "good" },
  { value: "easy", label: "能秒讲", description: "一周后抽查即可", tone: "easy" },
];

function formatClock(totalSeconds: number) {
  const absolute = Math.abs(totalSeconds);
  const minutes = Math.floor(absolute / 60);
  const seconds = absolute % 60;
  return `${minutes}:${String(seconds).padStart(2, "0")}`;
}

function safeStringify(value: unknown) {
  if (value === undefined) return "undefined";
  return JSON.stringify(value) ?? String(value);
}

const TRAINING_PANEL_STORAGE_KEY = "focuscode.trainingPanel.collapsed";

function CaseDetail({ item }: { item: RunnerCaseResult }) {
  return (
    <div className="case-detail">
      <div className={`case-detail-status ${item.passed ? "is-pass" : "is-fail"}`}>
        <Icon name={item.passed ? "check" : "close"} size={15} />
        {item.passed ? "输出与期望一致" : "输出与期望不一致"}
      </div>
      <dl>
        <div>
          <dt>输入</dt>
          <dd><code>{safeStringify(item.input)}</code></dd>
        </div>
        <div>
          <dt>期望</dt>
          <dd><code>{safeStringify(item.expected)}</code></dd>
        </div>
        <div>
          <dt>{item.error ? "错误" : "实际"}</dt>
          <dd>
            <code className={item.passed ? "" : "case-wrong"}>
              {item.error ?? safeStringify(item.actual)}
            </code>
          </dd>
        </div>
      </dl>
    </div>
  );
}

export function TrainingWorkspace({
  topic,
  snapshot,
  mode,
  sessionKind,
  initialStep = "understand",
  mockDurationMinutes = 45,
  active = true,
  onBack,
  onStepChange,
  onSubmission,
  onComplete,
  onSaveVideo,
  onSaveReflection,
  onOpenPatterns,
  onNextTopic,
  onSwitchToPlatform,
  onAgentSurfaceChange,
  onDeleteArchivedNote,
  onUpdateArchivedNote,
  onGenerateSolution,
}: TrainingWorkspaceProps) {
  const problemId = canonicalProblemIdForTopic(topic);
  const draftStorageKey = problemDraftStorageKey(problemId, "java");
  const legacyDraftKey = `focuscode.editor.draft.${mode}.${topic.id}`;
  const initialDraft =
    readLegacyDraft([
      legacyDraftKey,
      `focuscode.editor.draft.practice.${topic.id}`,
    ]) ?? topic.starterCode;
  const editorId = useId();
  const consoleId = useId();
  const [code, setStoredCode] = usePersistentValue(
    "learning",
    draftStorageKey,
    initialDraft,
    stringCodec(),
    {
      debounceMs: 250,
      legacyLocalStorage: true,
      legacyKey: legacyDraftKey,
    },
  );
  const [step, setStep] = useState<TrainingStep>(initialStep);
  const [seconds, setSeconds] = useState(0);
  const [paused, setPaused] = useState(false);
  const [mockFinished, setMockFinished] = useState(false);
  const [running, setRunning] = useState(false);
  const [result, setResult] = useState<RunnerResult | null>(null);
  const [selectedCase, setSelectedCase] = useState(0);
  const [clarified, setClarified] = useState<boolean[]>(
    topic.clarifyQuestions.map(() => false),
  );
  const [approachDraft, setApproachDraft] = useState("");
  const [showReference, setShowReference] = useState(mode === "practice");
  const [oralChecked, setOralChecked] = useState(false);
  const notes = snapshot.notes[problemId] ?? snapshot.notes[topic.id] ?? [];
  const aiSolutionNotes = notes.filter(isAiSolutionNote);
  const generationSource = useMemo(
    () => solutionGenerationContextFromTopic(topic, code),
    [topic, code],
  );
  const hasReflection = notes.some((item) => item.kind === "reflection");
  const reflectionContent =
    notes.find((item) => item.kind === "reflection")?.content ?? "";
  const [note, setNote] = useState(reflectionContent);
  const [rating, setRating] = useState<Confidence | null>(null);
  const [completed, setCompleted] = useState(false);
  const [workbenchView, setWorkbenchView] = useState<
    "editor" | "materials" | "solutions"
  >("editor");
  const [consoleOpen, setConsoleOpen] = useState(false);
  const workbench = useCodeWorkbench({
    active,
    containerSelector: ".code-workbench",
    editorId,
    onToggleConsole: () => setConsoleOpen((current) => !current),
  });
  const split = useResizableSplit({
    storageKey: "focuscode.workspace.trainingSplit",
    initialPercent: 61,
  });
  const [trainingPanelCollapsed, setTrainingPanelCollapsed] = usePersistentValue(
    "learning",
    `setting:${TRAINING_PANEL_STORAGE_KEY}`,
    false,
    booleanCodec(),
    {
      legacyLocalStorage: true,
      legacyKey: TRAINING_PANEL_STORAGE_KEY,
    },
  );
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const trainingPanelShortcutLabel = isMac ? "⌃⌘T" : "Ctrl+Alt+T";
  const codeRef = useRef(code);
  const codeRevisionRef = useRef(0);
  const resultRef = useRef(result);
  const snapshotRef = useRef(snapshot);
  const agentSurfaceRef = useRef<AgentSurface | null>(null);

  useEffect(() => {
    codeRef.current = code;
  }, [code]);
  useEffect(() => {
    setNote(reflectionContent);
  }, [reflectionContent]);
  resultRef.current = result;
  snapshotRef.current = snapshot;

  function updateCode(next: string) {
    codeRef.current = next;
    codeRevisionRef.current += 1;
    setStoredCode(next);
  }

  const limitSeconds =
    mode === "mock"
      ? mockDurationMinutes * 60
      : topic.timeLimitMinutes * 60;
  const remaining = limitSeconds - seconds;
  const timerTone =
    remaining <= 0 ? "is-overtime" : remaining <= 180 ? "is-urgent" : "";
  const referenceUnlocked = mode === "practice" || mockFinished;
  const stepIndex = steps.findIndex((item) => item.id === step);
  const activeCase = result?.cases[selectedCase];

  useEffect(() => {
    if (paused || completed) return;
    const timer = window.setInterval(() => {
      setSeconds((current) => current + 1);
    }, 1000);
    return () => window.clearInterval(timer);
  }, [paused, completed]);

  useEffect(() => {
    onStepChange?.(step);
  }, [step]);

  useEffect(() => {
    if (!active) return;
    function handleTrainingPanelShortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.shiftKey ||
        event.altKey ||
        document.querySelector('[aria-modal="true"]')
      ) {
        return;
      }
      const key = event.key.toLowerCase();
      const trainingPanelShortcut = isMac
        ? event.metaKey && event.ctrlKey && !event.altKey
        : event.ctrlKey && event.altKey && !event.metaKey;
      if (
        trainingPanelShortcut &&
        !event.repeat &&
        (event.code === "KeyT" || key === "t")
      ) {
        event.preventDefault();
        setTrainingPanelCollapsed((current) => !current);
      }
    }

    window.addEventListener("keydown", handleTrainingPanelShortcut);
    return () =>
      window.removeEventListener("keydown", handleTrainingPanelShortcut);
  }, [active]);

  useEffect(() => {
    if (
      mode === "mock" &&
      seconds >= limitSeconds &&
      !mockFinished &&
      !paused
    ) {
      setMockFinished(true);
      setStep("review");
      setShowReference(true);
      setPaused(true);
    }
  }, [limitSeconds, mockFinished, mode, paused, seconds]);

  async function runTests() {
    if (running) return;
    setConsoleOpen(true);
    setRunning(true);
    try {
      const nextResult = await runJavaSolution(topic, code);
      setResult(nextResult);
      const firstFailed = nextResult.cases.findIndex((item) => !item.passed);
      setSelectedCase(firstFailed >= 0 ? firstFailed : 0);
      onSubmission(nextResult, code);
    } finally {
      setRunning(false);
    }
  }

  function changeStep(nextStep: TrainingStep) {
    if (mode === "mock" && nextStep === "review" && !mockFinished) return;
    setStep(nextStep);
  }

  function finishMock() {
    setMockFinished(true);
    setShowReference(true);
    setPaused(true);
    setStep("review");
  }

  function finishTraining(value: Confidence) {
    if (completed) return;
    setRating(value);
    setCompleted(true);
    setPaused(true);
    onComplete({
      topicId: problemId,
      kind: sessionKind,
      passed: Boolean(result?.passed),
      durationSeconds: Math.max(1, seconds),
      rating: value,
      note,
    });
  }

  function resetCode() {
    updateCode(topic.starterCode);
    setResult(null);
    setSelectedCase(0);
  }

  if (!agentSurfaceRef.current) {
    agentSurfaceRef.current = {
      getProblem: () => ({
        kind: "problem",
        platform: "local",
        topicId: problemId,
        title: topic.title,
        difficulty: topic.difficulty,
        pattern: topic.pattern,
        prompt: topic.prompt,
        clarifyQuestions: topic.clarifyQuestions,
        starterCode: topic.starterCode,
        code: codeRef.current,
        revision: codeRevisionRef.current,
        lastRun: resultRef.current,
        capabilities: {
          localRun: Boolean(topic.judge && topic.tests?.length),
          applyEdit: true,
          referenceSolution: true,
        },
      }),
      runSamples: async (candidate) => {
        const nextResult = await runJavaSolution(topic, candidate);
        if (codeRef.current === candidate) {
          setResult(nextResult);
          const firstFailed = nextResult.cases.findIndex((item) => !item.passed);
          setSelectedCase(firstFailed >= 0 ? firstFailed : 0);
          setConsoleOpen(true);
        }
        return nextResult;
      },
      getHistory: () => {
        const snapshot = snapshotRef.current;
        const progress = getTopicProgress(snapshot, topic);
        const problemNotes =
          snapshot.notes[problemId] ?? snapshot.notes[topic.id] ?? [];
        return {
          progress: progress.attempts > 0
            ? {
                status: progress.status,
                attempts: progress.attempts,
                passes: progress.passes,
                confidence: progress.confidence,
                nextReviewAt: progress.nextReviewAt,
              }
            : null,
          recentSessions: snapshot.sessions
            .filter(
              (session) => normalizeProblemId(session.topicId) === problemId,
            )
            .sort((left, right) => right.completedAt - left.completedAt)
            .slice(0, 5)
            .map((session) => ({
              kind: session.kind,
              passed: session.passed,
              durationSeconds: session.durationSeconds,
              rating: session.rating,
              completedAt: session.completedAt,
            })),
          needsReview: snapshot.failedReviewIds
            .map(normalizeProblemId)
            .includes(problemId),
          note:
            problemNotes.find((item) => item.kind === "reflection")?.content ??
            null,
        };
      },
      getReference: (section) => {
        if (section === "approach") {
          return [
            topic.approachTitle,
            ...topic.approachSteps,
            "口述表达：",
            ...topic.oralPitch,
          ].join("\n");
        }
        if (section === "complexity") {
          return `时间复杂度：${topic.timeComplexity}\n空间复杂度：${topic.spaceComplexity}`;
        }
        if (section === "pitfalls") {
          return topic.pitfalls.join("\n");
        }
        return topic.canonicalSolution;
      },
      applyProposal: (proposal) => {
        if (
          proposal.topicId &&
          normalizeProblemId(proposal.topicId) !== problemId
        ) {
          return {
            status: "error",
            message: "这份提案属于另一道题，请返回原题后再应用。",
          };
        }
        if (codeRef.current !== proposal.baseCode) {
          return {
            status: "conflict",
            message: "当前代码已在本轮分析后发生变化，这份提案不会覆盖新代码。",
          };
        }
        updateCode(proposal.proposedCode);
        setResult(null);
        setSelectedCase(0);
        return { status: "applied" };
      },
      undoProposal: (proposal) => {
        if (
          proposal.topicId &&
          normalizeProblemId(proposal.topicId) !== problemId
        ) {
          return {
            status: "error",
            message: "这份提案属于另一道题，请返回原题后再撤销。",
          };
        }
        if (codeRef.current !== proposal.proposedCode) {
          return {
            status: "conflict",
            message: "应用后代码又被修改过，无法安全撤销到提案之前的版本。",
          };
        }
        updateCode(proposal.baseCode);
        setResult(null);
        setSelectedCase(0);
        return { status: "undone" };
      },
    };
  }

  useEffect(() => {
    const surface = agentSurfaceRef.current;
    if (surface) onAgentSurfaceChange?.(surface);
    return () => onAgentSurfaceChange?.(null);
  }, [onAgentSurfaceChange]);

  return (
    <main className="workspace-page">
      {active && (
        <WorkspaceStatusBar>
          <div className="workspace-bottombar">
            <div className="workspace-bottombar-info">
              <div className="workspace-bottombar-meta practice-title-meta">
                <span
                  className={`difficulty-badge ${topic.difficulty.toLowerCase()}`}
                >
                  {topic.difficulty}
                </span>
                <span>{topic.pattern}</span>
                <span>面频 {topic.frequency}</span>
                {topic.paidOnly && (
                  <span className="paid-only">LeetCode 会员题</span>
                )}
                {mode === "mock" && (
                  <span className="mock-label">模拟面试</span>
                )}
              </div>
              <strong className="workspace-bottombar-title">
                {topic.title}
              </strong>
            </div>
            <div className="workspace-bottombar-actions">
              {mode === "mock" && (
                <button
                  className="button secondary-button"
                  type="button"
                  onClick={onBack}
                >
                  <Icon name="arrow" size={13} />
                  退出模拟
                </button>
              )}
              <div className={`timer-box workspace-bottombar-timer ${timerTone}`}>
                <div>
                  <span>
                    {mode === "mock"
                      ? "面试倒计时"
                      : remaining >= 0
                        ? "建议用时"
                        : "已超出"}
                  </span>
                  <strong>
                    {remaining < 0 && "+"}
                    {formatClock(remaining)}
                  </strong>
                </div>
                {!completed && (
                  <button
                    type="button"
                    onClick={() => setPaused((current) => !current)}
                    aria-label={paused ? "继续计时" : "暂停计时"}
                  >
                    <Icon name={paused ? "play" : "pause"} size={13} />
                  </button>
                )}
              </div>
              {mode === "practice" && onSwitchToPlatform && (
                <button
                  className="button secondary-button"
                  type="button"
                  onClick={onSwitchToPlatform}
                  title="在同一个题目标签内切换到 LeetCode 平台模式"
                >
                  <Icon name="leetcode" size={13} />
                  LeetCode 模式
                </button>
              )}
              {(mode === "practice" || mockFinished) && (
                <button
                  className={`button secondary-button visual-tutorial-button solution-notes-button ${
                    workbenchView === "materials" ? "is-active" : ""
                  }`}
                  type="button"
                  onClick={() =>
                    setWorkbenchView((current) =>
                      current === "materials" ? "editor" : "materials",
                    )
                  }
                  aria-pressed={workbenchView === "materials"}
                  title="查看讲解、图文、视频与笔记"
                >
                  <Icon name="note" size={13} />
                  资料 · 笔记
                  {hasReflection && (
                    <span className="solution-notes-count">1</span>
                  )}
                </button>
              )}
              {(mode === "practice" || mockFinished) && (
                <button
                  className={`button secondary-button solution-entry-button ${
                    workbenchView === "solutions" ? "is-active" : ""
                  }`}
                  type="button"
                  onClick={() =>
                    setWorkbenchView((current) =>
                      current === "solutions" ? "editor" : "solutions",
                    )
                  }
                  aria-pressed={workbenchView === "solutions"}
                  title="查看 AI 题解（Markdown + PNG 图示）"
                >
                  <Icon name="spark" size={13} />
                  AI 题解
                  {aiSolutionNotes.length > 0 && (
                    <span className="solution-notes-count">
                      {aiSolutionNotes.length}
                    </span>
                  )}
                </button>
              )}
              {mode === "mock" ? (
                !mockFinished && (
                  <button
                    className="button secondary-button"
                    type="button"
                    onClick={finishMock}
                  >
                    提前结束并复盘
                  </button>
                )
              ) : (
                <a
                  className="button secondary-button open-source-button"
                  href={topic.externalUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  原题
                  <Icon name="external" size={13} />
                </a>
              )}
            </div>
          </div>
        </WorkspaceStatusBar>
      )}

      <nav className="training-steps" aria-label="面试训练步骤">
        {steps.map((item, index) => {
          const locked = mode === "mock" && item.id === "review" && !mockFinished;
          const active = step === item.id;
          const passed = index < stepIndex || (item.id === "review" && completed);
          return (
            <button
              key={item.id}
              type="button"
              disabled={locked}
              className={`${active ? "is-active" : ""} ${passed ? "is-passed" : ""}`}
              onClick={() => changeStep(item.id)}
            >
              <span className="step-number">
                {passed ? <Icon name="check" size={14} /> : index + 1}
              </span>
              <span>
                <strong>{item.label}</strong>
                {locked && <small>结束后解锁</small>}
              </span>
              {index < steps.length - 1 && <i aria-hidden="true" />}
            </button>
          );
        })}
      </nav>

      <div
        className={`practice-layout is-splittable ${
          workbench.maximized ? "is-editor-maximized" : ""
        } ${trainingPanelCollapsed ? "is-training-panel-collapsed" : ""}`}
        style={{ "--split-left": `${split.percent}%` } as CSSProperties}
      >
        <section className="code-workbench">
          {workbenchView === "editor" ? (
            <>
              <EditorChrome
            fileLabel="Solution.java"
            languageLabel="Java 21"
            fontSize={workbench.fontSize}
            percent={workbench.percent}
            onDecreaseFont={workbench.decreaseFont}
            onIncreaseFont={workbench.increaseFont}
            onResetFont={workbench.resetFont}
            maximized={workbench.maximized}
            onToggleMaximize={workbench.toggleMaximized}
            onResetCode={resetCode}
          />
          <JavaEditor
            id={editorId}
            value={code}
            onChange={updateCode}
            onRun={() => void runTests()}
            fontSize={workbench.fontSize}
            ariaLabel="代码编辑器"
          />
          <div className="editor-actionbar">
            <button
              className="button run-button"
              type="button"
              onClick={() => void runTests()}
              disabled={running}
            >
              <Icon name="play" size={15} />
              {running ? "编译运行中..." : `运行 ${topic.tests?.length ?? 0} 个用例`}
              <kbd>⌘ ↵</kbd>
            </button>
            {step !== "review" && (
              <button
                className="button secondary-button"
                type="button"
                onClick={() => {
                  changeStep("review");
                  if (mode === "mock") finishMock();
                }}
                disabled={mode === "mock" && !mockFinished}
              >
                结束并复盘
              </button>
            )}
            <button
              className="button text-button editor-quick-ref"
              type="button"
              onClick={() => onOpenPatterns(topic.patternId)}
              disabled={mode === "mock" && !mockFinished}
            >
              {topic.pattern}速查
              <Icon name="arrow" size={14} />
            </button>
          </div>

              <RunConsole
            id={consoleId}
            label="TEST CONSOLE"
            open={consoleOpen}
            onToggle={() => setConsoleOpen((current) => !current)}
            badge={
              result ? (
                <div className="console-summary">
                  <span
                    className={`result-badge ${
                      result.passed ? "is-pass" : "is-fail"
                    }`}
                  >
                    <Icon
                      name={result.passed ? "check" : "close"}
                      size={14}
                    />
                    {result.passed
                      ? "全部通过"
                      : `${result.passedCount}/${result.totalCount} 通过`}
                  </span>
                  <small>{result.durationMs} ms</small>
                </div>
              ) : null
            }
          >
            {result ? (
              <>
                <div className="case-tabs">
                  {result.cases.map((item, index) => (
                    <button
                      type="button"
                      key={item.index}
                      className={`${
                        index === selectedCase ? "is-active" : ""
                      } ${item.passed ? "is-pass" : "is-fail"}`}
                      onClick={() => setSelectedCase(index)}
                    >
                      <Icon
                        name={item.passed ? "check" : "close"}
                        size={13}
                      />
                      {item.label}
                    </button>
                  ))}
                </div>
                {activeCase ? (
                  <CaseDetail item={activeCase} />
                ) : (
                  <pre className="console-error">{result.output}</pre>
                )}
                {result.passed && step !== "review" && (
                  <button
                    className="pass-next"
                    type="button"
                    onClick={() => {
                      if (mode === "mock") finishMock();
                      else changeStep("review");
                    }}
                  >
                    用例全部通过，进入复盘
                    <Icon name="arrow" size={15} />
                  </button>
                )}
              </>
            ) : (
              <div className="console-empty">
                <div>
                  <Icon name="practice" size={21} />
                </div>
                <p>运行后查看每个用例的输入、期望与实际输出。</p>
              </div>
            )}
              </RunConsole>
            </>
          ) : workbenchView === "materials" ? (
            <MaterialsDrawer
              inline
              problemId={problemId}
              title={topic.title}
              topic={topic}
              notes={notes}
              video={snapshot.videos[topic.id]}
              onSaveVideo={onSaveVideo}
              onSaveReflection={onSaveReflection}
              aiSolutionCount={aiSolutionNotes.length}
              onOpenAiSolutions={() => setWorkbenchView("solutions")}
              onClose={() => setWorkbenchView("editor")}
            />
          ) : (
            <SolutionNotesModal
              inline
              topic={{ title: topic.title }}
              notes={aiSolutionNotes}
              onDelete={
                onDeleteArchivedNote
                  ? (note) => onDeleteArchivedNote(note.topicId, note.id)
                  : undefined
              }
              onUpdateNote={onUpdateArchivedNote}
              problem={generationSource}
              onGenerateSolution={onGenerateSolution}
              onClose={() => setWorkbenchView("editor")}
            />
          )}
        </section>

        {!workbench.maximized && !trainingPanelCollapsed && (
          <SplitHandle
            label="调整代码区与训练步骤宽度"
            value={split.percent}
            resetValue={split.defaultPercent}
            minLeftPx={300}
            minRightPx={280}
            onChange={split.setPercent}
            onReset={split.reset}
          />
        )}

        <aside
          className={`interview-panel ${
            trainingPanelCollapsed ? "is-collapsed" : ""
          }`}
        >
          {trainingPanelCollapsed && (
            <button
              className="panel-rail-toggle"
              type="button"
              onClick={() => setTrainingPanelCollapsed(false)}
              aria-label="展开训练步骤"
              title={`展开训练步骤 (${trainingPanelShortcutLabel})`}
            >
              <Icon name="chevron" size={15} />
              <span>训练步骤</span>
            </button>
          )}
          <header className="interview-panel-head">
            <div className="interview-panel-heading">
              <span className="eyebrow">训练步骤</span>
              <strong>{steps[stepIndex].label}</strong>
              <small>第 {stepIndex + 1} / 4 步</small>
            </div>
            <button
              className="panel-collapse-button"
              type="button"
              onClick={() => setTrainingPanelCollapsed(true)}
              aria-label="收起训练步骤"
              title={`收起训练步骤 (${trainingPanelShortcutLabel})`}
            >
              <Icon name="chevron" size={15} />
            </button>
          </header>

          <div className="training-problem-statement">
            <ProblemStatement topic={topic} />
          </div>

          {step === "understand" && (
            <div className="interview-content" key="understand">
              <section className="interview-section">
                <h2>先向面试官确认</h2>
                <div className="clarify-list">
                  {topic.clarifyQuestions.map((question, index) => (
                    <button
                      key={question}
                      type="button"
                      className={clarified[index] ? "is-checked" : ""}
                      onClick={() =>
                        setClarified((current) =>
                          current.map((item, itemIndex) =>
                            itemIndex === index ? !item : item,
                          ),
                        )
                      }
                    >
                      <span>
                        {clarified[index] ? (
                          <Icon name="check" size={14} />
                        ) : (
                          index + 1
                        )}
                      </span>
                      {question}
                    </button>
                  ))}
                </div>
              </section>
              <section className="interview-section signal-section">
                <h2>题面信号</h2>
                <div className="signal-chips">
                  {topic.recognitionCues.map((cue) => (
                    <span key={cue}>{cue}</span>
                  ))}
                </div>
                <p>
                  这些信号先指向 <strong>{topic.pattern}</strong>。如果无法确认，先说出你最熟悉的暴力解。
                </p>
              </section>
              <button
                className="button primary-button panel-next"
                type="button"
                onClick={() => changeStep("explain")}
              >
                题意清楚了，去口述思路
                <Icon name="arrow" size={16} />
              </button>
            </div>
          )}

          {step === "explain" && (
            <div className="interview-content" key="explain">
              <section className="interview-section">
                <h2>用 3 句话写下你的方案</h2>
                <textarea
                  className="approach-input"
                  value={approachDraft}
                  onChange={(event) => setApproachDraft(event.target.value)}
                  placeholder="暴力解是……；瓶颈在……；我可以用……把它降到……"
                />
              </section>
              <section className="interview-section">
                <div className="section-title-line">
                  <h2>先说出暴力解</h2>
                  <span>保底分</span>
                </div>
                <p>{topic.bruteForce}</p>
              </section>
              {referenceUnlocked ? (
                showReference ? (
                  <section className="reference-solution">
                    <div className="reference-head">
                      <span>参考口述</span>
                      <strong>{topic.approachTitle}</strong>
                    </div>
                    <ol>
                      {topic.approachSteps.map((item) => (
                        <li key={item}>{item}</li>
                      ))}
                    </ol>
                    <div className="complexity-pills">
                      <span>时间 <strong>{topic.timeComplexity}</strong></span>
                      <span>空间 <strong>{topic.spaceComplexity}</strong></span>
                    </div>
                    <div className="oral-script">
                      <span>可以这样讲</span>
                      {topic.oralPitch.map((line) => (
                        <p key={line}>“{line}”</p>
                      ))}
                    </div>
                    <label className="oral-check">
                      <input
                        type="checkbox"
                        checked={oralChecked}
                        onChange={(event) => setOralChecked(event.target.checked)}
                      />
                      <span>
                        <strong>我能不看稿讲出这三句话</strong>
                        卡壳的地方，回到速查手册只记关键词。
                      </span>
                    </label>
                  </section>
                ) : (
                  <button
                    className="button secondary-button reveal-button"
                    type="button"
                    onClick={() => setShowReference(true)}
                  >
                    先写完了，对照参考思路
                    <Icon name="arrow" size={15} />
                  </button>
                )
              ) : (
                <div className="mock-locked">
                  <Icon name="shield" size={19} />
                  <p>
                    <strong>模拟面试中不提供参考。</strong>
                    写下你自己的方案；计时结束后会自动解锁完整解析。
                  </p>
                </div>
              )}
              <button
                className="button primary-button panel-next"
                type="button"
                onClick={() => {
                  setStep("code");
                  window.setTimeout(() => {
                    document.getElementById(editorId)?.focus();
                  }, 0);
                }}
              >
                思路确定，开始手写
                <Icon name="code" size={16} />
              </button>
            </div>
          )}

          {step === "code" && (
            <div className="interview-content" key="code">
              {referenceUnlocked ? (
                <section className="interview-section">
                  <h2>写前检查</h2>
                  <ul className="check-list">
                    {topic.pitfalls.slice(0, 3).map((pitfall) => (
                      <li key={pitfall}>{pitfall}</li>
                    ))}
                  </ul>
                </section>
              ) : (
                <div className="mock-locked compact">
                  <Icon name="shield" size={18} />
                  <p>
                    <strong>提示已锁定。</strong>
                    按自己的方案完成，再进入统一复盘。
                  </p>
                </div>
              )}
              <section className="interview-section">
                <h2>复杂度要主动报</h2>
                <div className="complexity-targets">
                  <span>目标时间 <strong>{topic.timeComplexity}</strong></span>
                  <span>目标空间 <strong>{topic.spaceComplexity}</strong></span>
                </div>
              </section>
              <button
                className="button secondary-button panel-next"
                type="button"
                onClick={() => {
                  document.getElementById(editorId)?.focus();
                }}
              >
                回到编辑器继续写
                <Icon name="arrow" size={16} />
              </button>
            </div>
          )}

          {step === "review" && (
            <div className="interview-content review-content" key="review">
              <div className={`review-result-card ${result?.passed ? "is-pass" : ""}`}>
                <span className="eyebrow">本次结果</span>
                <strong>
                  {result?.passed
                    ? "用例全部通过"
                    : result
                      ? `${result.passedCount}/${result.totalCount} 个用例通过`
                      : "尚未运行测试"}
                </strong>
                <p>
                  {result?.passed
                    ? "现在比“写出来”更重要的，是能否把思路压缩成 60 秒讲清楚。"
                    : "先对照下面最关键的差异，再用一句话总结自己卡在哪。"}
                </p>
              </div>

              <section className="reference-solution">
                <div className="reference-head">
                  <span>最优思路</span>
                  <strong>{topic.approachTitle}</strong>
                </div>
                <ol>
                  {topic.approachSteps.map((item) => (
                    <li key={item}>{item}</li>
                  ))}
                </ol>
                <div className="complexity-pills">
                  <span>时间 <strong>{topic.timeComplexity}</strong></span>
                  <span>空间 <strong>{topic.spaceComplexity}</strong></span>
                </div>
              </section>

              <section className="interview-section">
                <h2>最容易写错的 3 件事</h2>
                <ul className="check-list warning-list">
                  {topic.pitfalls.map((pitfall) => (
                    <li key={pitfall}>{pitfall}</li>
                  ))}
                </ul>
              </section>

              <section className="interview-section">
                <h2>面试官继续追问</h2>
                <div className="followups">
                  {topic.followUps.map((item) => (
                    <details key={item.question}>
                      <summary>
                        {item.question}
                        <Icon name="chevron" size={15} />
                      </summary>
                      <p>{item.answer}</p>
                    </details>
                  ))}
                </div>
              </section>

              <section className="interview-section">
                <h2>写一句复盘，下次只看这句</h2>
                <textarea
                  className="reflection-input"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder="例如：以后先保存 next，再修改 current.next。"
                />
              </section>

              {completed ? (
                <div className="completion-card">
                  <div>
                    <Icon name="check" size={19} />
                    <span>
                      <strong>本次训练已记录</strong>
                      {rating && getReviewLabel(rating)}
                    </span>
                  </div>
                  <div className="completion-actions">
                    {onNextTopic && (
                      <button className="button primary-button" type="button" onClick={onNextTopic}>
                        下一题
                        <Icon name="arrow" size={15} />
                      </button>
                    )}
                    <button className="button secondary-button" type="button" onClick={onBack}>
                      返回今日计划
                    </button>
                  </div>
                </div>
              ) : (
                <section className="rating-section">
                  <div>
                    <h2>这次算真正掌握了吗？</h2>
                    <p>诚实选择。系统会据此安排 10 分钟到 7 天后的复习。</p>
                  </div>
                  <div className="rating-grid">
                    {ratings.map((item) => (
                      <button
                        key={item.value}
                        type="button"
                        className={`rating-${item.tone}`}
                        onClick={() => finishTraining(item.value)}
                      >
                        <strong>{item.label}</strong>
                        <span>{item.description}</span>
                      </button>
                    ))}
                  </div>
                </section>
              )}
            </div>
          )}
        </aside>
      </div>
    </main>
  );
}
