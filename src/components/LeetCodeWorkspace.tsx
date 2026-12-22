import {
  useEffect,
  useId,
  useMemo,
  useState,
  type CSSProperties,
} from "react";
import {
  addProblemToDefaultFavorite,
  fetchDefaultFavoriteSlug,
  fetchProblemDetail,
  removeProblemFromFavorite,
  runOnPlatform,
  type LeetCodeDailyChallenge,
  type LeetCodeProblemPage,
  type PlatformProblemDetail,
} from "../lib/leetcode-client";
import type { LeetCodeAccount } from "../lib/leetcode-account";
import {
  stringCodec,
  usePersistentValue,
} from "../lib/persistent-value";
import {
  markSessionQueriesStale,
  updateSessionQueries,
  useSessionQuery,
} from "../lib/query-cache";
import { pollSubmission } from "../lib/platform";
import { sanitizeProblemHtml } from "../lib/problem-html";
import { leetcodeProblemId } from "../lib/problem-identity";
import { problemDraftStorageKey, readLegacyDraft } from "../lib/problem-drafts";
import {
  solutionGenerationContextFromLeetCode,
  solutionGenerationContextFromTopic,
  type SolutionGenerationHandler,
  type SolutionGenerationSource,
} from "../lib/solution-generator";
import { isAiSolutionNote } from "../lib/solution-notes";
import { useResizableSplit } from "../lib/use-resizable-split";
import { useCodeWorkbench } from "../lib/use-code-workbench";
import type {
  ArchivedSolutionNote,
  LeetCodeTarget,
  Submission,
  Topic,
  VideoAsset,
} from "../types";
import { EditorChrome, RunConsole } from "./CodeWorkbench";
import { Icon } from "./Icon";
import { JavaEditor } from "./JavaEditor";
import { MaterialsDrawer } from "./MaterialsDrawer";
import { SolutionNotesModal } from "./SolutionNotesModal";
import { SplitHandle } from "./SplitHandle";
import { WorkspaceStatusBar } from "./WorkspaceStatusBar";

type LeetCodeWorkspaceProps = {
  target: LeetCodeTarget;
  leetcodeAccount: LeetCodeAccount;
  leetcodeStatus?: "solved" | "attempted" | "none";
  active?: boolean;
  onSubmission: (input: Omit<Submission, "id" | "createdAt">) => void;
  onRefreshSync: () => void | Promise<void>;
  notes: ArchivedSolutionNote[];
  localTopic?: Topic;
  video?: VideoAsset;
  onSaveVideo: (video: VideoAsset) => void;
  onSaveReflection: (problemId: string, content: string) => void;
  onDeleteNote?: (problemId: string, noteId: string) => void;
  onUpdateNote?: (note: ArchivedSolutionNote) => void;
  onGenerateSolution?: SolutionGenerationHandler;
  onSwitchToLocal?: () => void;
};

type JudgeResult = {
  status: string;
  passed: boolean | null;
  output: string;
};

export function LeetCodeWorkspace({
  target,
  leetcodeAccount,
  leetcodeStatus = "none",
  active = true,
  onSubmission,
  onRefreshSync,
  notes,
  localTopic,
  video,
  onSaveVideo,
  onSaveReflection,
  onDeleteNote,
  onUpdateNote,
  onGenerateSolution,
  onSwitchToLocal,
}: LeetCodeWorkspaceProps) {
  const editorId = useId();
  const testInputId = useId();
  const consoleId = useId();
  const problemId = leetcodeProblemId(target.slug);
  const accountScope = leetcodeAccount.connected
    ? leetcodeAccount.userSlug ?? leetcodeAccount.username ?? "connected"
    : "anonymous";
  const detailQuery = useSessionQuery<PlatformProblemDetail>(
    `leetcode:${accountScope}:detail:${target.slug}`,
    () => fetchProblemDetail(target.slug),
    { staleTimeMs: 5 * 60_000 },
  );
  const detail = detailQuery.data;
  const loading = detailQuery.loading;
  const loadError = detailQuery.error;
  const language = detail?.langSlug ?? "java";
  const draftStorageKey = problemDraftStorageKey(problemId, language);
  const initialDraft =
    (language === "java"
      ? readLegacyDraft([`focuscode.lc.draft.${target.slug}`])
      : null) ??
    detail?.starterCode ??
    "";
  const [code, setCode] = usePersistentValue(
    "learning",
    draftStorageKey,
    initialDraft,
    stringCodec(),
    {
      enabled: Boolean(detail),
      debounceMs: 250,
    },
  );
  const [testInput, setTestInput] = useState(
    () => detail?.sampleInput || detail?.exampleTestcases || "",
  );
  const [running, setRunning] = useState<"run" | "submit" | null>(null);
  const [judge, setJudge] = useState<JudgeResult | null>(null);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [favorite, setFavorite] = useState(Boolean(target.isFavorite));
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [favoriteMessage, setFavoriteMessage] = useState<string | null>(null);
  const [workbenchView, setWorkbenchView] = useState<
    "editor" | "materials" | "solutions"
  >("editor");
  const aiSolutionNotes = notes.filter(isAiSolutionNote);
  const workbench = useCodeWorkbench({
    active,
    containerSelector: ".lc-workbench",
    editorId,
    inputIds: [testInputId],
    onToggleConsole: () => setConsoleOpen((current) => !current),
  });
  const split = useResizableSplit({
    storageKey: "focuscode.workspace.problemSplit",
    initialPercent: 45,
  });

  useEffect(() => {
    if (!detail) return;
    setTestInput(
      (current) =>
        current || detail.sampleInput || detail.exampleTestcases || "",
    );
  }, [detail]);

  async function execute(mode: "run" | "submit") {
    if (!detail || running) return;
    setRunning(mode);
    setConsoleOpen(true);
    setJudge({
      status: mode === "run" ? "运行中" : "判题中",
      passed: null,
      output:
        mode === "run"
          ? "正在调用 LeetCode 运行环境..."
          : "正在提交到 LeetCode，等待判题结果...",
    });
    try {
      const ticket = await runOnPlatform({
        slug: target.slug,
        questionId: detail.questionId,
        code,
        langSlug: detail.langSlug,
        ...(mode === "run" ? { testInput } : {}),
      });
      const submission = await pollSubmission(ticket.submissionId);
      const passed = submission.statusDisplay.toLowerCase() === "accepted";
      setJudge({
        status: submission.statusDisplay,
        passed,
        output: submission.output,
      });
      onSubmission({
        topicId: problemId,
        source: "leetcode",
        code,
        passed,
        passedCount: submission.passedCount ?? (passed ? 1 : 0),
        totalCount: submission.totalCount ?? 1,
        durationMs: 0,
        output: submission.output,
      });
      markSessionQueriesStale(`leetcode:${accountScope}:problems:`);
      if (mode === "submit" && passed) {
        void onRefreshSync();
      }
    } catch (error) {
      setJudge({
        status: "请求失败",
        passed: false,
        output: error instanceof Error ? error.message : String(error),
      });
    } finally {
      setRunning(null);
    }
  }

  async function toggleFavorite() {
    if (favoriteBusy) return;
    if (!leetcodeAccount.connected) {
      setFavoriteMessage("登录 LeetCode 后可收藏");
      return;
    }
    setFavoriteBusy(true);
    setFavoriteMessage(null);
    try {
      const nextFavorite = !favorite;
      if (favorite) {
        const favoriteSlug = await fetchDefaultFavoriteSlug();
        if (!favoriteSlug) throw new Error("未找到 LeetCode 默认收藏夹。");
        await removeProblemFromFavorite(favoriteSlug, target.slug);
      } else {
        await addProblemToDefaultFavorite(target.slug);
      }
      setFavorite(nextFavorite);
      updateSessionQueries(`leetcode:${accountScope}:problems:`, (data) => {
        const page = data as LeetCodeProblemPage;
        let changed = false;
        const problems = page.problems.map((problem) => {
          if (problem.slug !== target.slug || problem.isFavorite === nextFavorite) {
            return problem;
          }
          changed = true;
          return { ...problem, isFavorite: nextFavorite };
        });
        return changed ? { ...page, problems } : data;
      });
      updateSessionQueries(`leetcode:${accountScope}:daily`, (data) => {
        const daily = data as LeetCodeDailyChallenge | null;
        if (!daily || daily.slug !== target.slug) return data;
        return { ...daily, isFavorite: nextFavorite };
      });
      setFavoriteMessage(
        nextFavorite ? "已收藏到 LeetCode 默认收藏夹" : "已取消收藏",
      );
    } catch (error) {
      setFavoriteMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setFavoriteBusy(false);
    }
  }

  function resetCode() {
    if (!detail) return;
    setCode(detail.starterCode);
    setJudge(null);
  }

  const difficulty = detail?.difficulty ?? target.difficulty ?? "Medium";
  const title = detail?.title || target.title || target.slug;
  const questionNumber = detail?.questionFrontendId || target.questionNumber;
  const isJava = detail?.langSlug === "java";
  const generationSource = useMemo<SolutionGenerationSource>(() => {
    if (localTopic) {
      return solutionGenerationContextFromTopic(localTopic, code);
    }
    if (detail && detail.prompt.trim() && detail.contentHtml.trim()) {
      return solutionGenerationContextFromLeetCode({
        slug: target.slug,
        title: detail.title || title,
        prompt: detail.prompt,
        hints: detail.hints,
        starterCode: detail.starterCode,
        difficulty: detail.difficulty,
        tags: detail.tags,
        code,
      });
    }
    return async () => {
      const fetched = await fetchProblemDetail(target.slug);
      if (!fetched.contentHtml.trim()) {
        throw new Error(
          "未能读取 LeetCode 题目内容，请打开原题后再生成题解。",
        );
      }
      return solutionGenerationContextFromLeetCode({
        slug: target.slug,
        title: fetched.title || title,
        prompt: fetched.prompt,
        hints: fetched.hints,
        starterCode: fetched.starterCode,
        difficulty: fetched.difficulty,
        tags: fetched.tags,
        code,
      });
    };
  }, [code, detail, localTopic, target.slug, title]);

  return (
    <main className="workspace-page lc-workspace-page">
      {active && (
        <WorkspaceStatusBar>
          <div className="workspace-bottombar">
            <div className="workspace-bottombar-info">
              <div className="workspace-bottombar-meta practice-title-meta">
                {questionNumber && (
                  <span className="lc-problem-number">#{questionNumber}</span>
                )}
                <span className={`difficulty-badge ${difficulty.toLowerCase()}`}>
                  {difficulty}
                </span>
                {(detail?.title ? false : Boolean(target.paidOnly)) && (
                  <span className="paid-only">LeetCode 会员题</span>
                )}
                {leetcodeAccount.connected && leetcodeStatus === "solved" && (
                  <span className="lc-status-chip is-solved">LeetCode 已通过</span>
                )}
                {leetcodeAccount.connected &&
                  leetcodeStatus === "attempted" && (
                    <span className="lc-status-chip is-attempted">
                      LeetCode 尝试过
                    </span>
                  )}
                {favoriteMessage && (
                  <span className="lc-favorite-message">{favoriteMessage}</span>
                )}
              </div>
              <strong className="workspace-bottombar-title">{title}</strong>
            </div>
            <div className="workspace-bottombar-actions">
              {localTopic && onSwitchToLocal && (
                <button
                  type="button"
                  className="button secondary-button"
                  onClick={onSwitchToLocal}
                  title="在同一道题上切到本地精练模式"
                >
                  <Icon name="practice" size={14} />
                  本地精练
                </button>
              )}
              <button
                type="button"
                className={`button secondary-button ${
                  workbenchView === "materials" ? "is-active" : ""
                }`}
                onClick={() =>
                  setWorkbenchView((current) =>
                    current === "materials" ? "editor" : "materials",
                  )
                }
                aria-pressed={workbenchView === "materials"}
                title="查看题目资料与笔记"
              >
                <Icon name="note" size={14} />
                资料 · 笔记
              </button>
              <button
                type="button"
                className={`button secondary-button solution-entry-button ${
                  workbenchView === "solutions" ? "is-active" : ""
                }`}
                onClick={() =>
                  setWorkbenchView((current) =>
                    current === "solutions" ? "editor" : "solutions",
                  )
                }
                aria-pressed={workbenchView === "solutions"}
                title="查看 AI 题解（Markdown + PNG 图示）"
              >
                <Icon name="spark" size={14} />
                AI 题解
                {aiSolutionNotes.length > 0 && (
                  <span className="solution-notes-count">
                    {aiSolutionNotes.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                className={`button secondary-button lc-fav-button ${
                  favorite ? "is-active" : ""
                }`}
                disabled={favoriteBusy}
                onClick={() => void toggleFavorite()}
                title={
                  leetcodeAccount.connected
                    ? favorite
                      ? "从 LeetCode 默认收藏夹移除"
                      : "收藏到 LeetCode 默认收藏夹"
                    : "登录 LeetCode 后可收藏"
                }
              >
                <Icon name={favorite ? "check" : "spark"} size={14} />
                {favoriteBusy ? "处理中..." : favorite ? "已收藏" : "收藏"}
              </button>
              {detail && (
                <>
                  <a
                    className="button secondary-button"
                    href={`${detail.externalUrl}solutions/`}
                    target="_blank"
                    rel="noreferrer"
                  >
                    社区题解
                    <Icon name="external" size={13} />
                  </a>
                  <a
                    className="button secondary-button open-source-button"
                    href={detail.externalUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    原题
                    <Icon name="external" size={13} />
                  </a>
                </>
              )}
            </div>
          </div>
        </WorkspaceStatusBar>
      )}

      <div
        className={`lc-problem-layout is-splittable ${
          workbench.maximized ? "is-editor-maximized" : ""
        }`}
        style={{ "--split-left": `${split.percent}%` } as CSSProperties}
      >
        <section className="lc-problem-panel" aria-label="题目描述">
          {loading && (
            <div className="lc-problem-state">
              <span className="account-spinner" />
              正在加载 LeetCode 题面...
            </div>
          )}
          {!loading && loadError && !detail && (
            <div className="lc-problem-state is-error">
              <span className="eyebrow">LeetCode 题目</span>
              <h2>{title}</h2>
              <p>{loadError}</p>
              <a
                className="button secondary-button"
                href={`https://leetcode.cn/problems/${target.slug}/`}
                target="_blank"
                rel="noreferrer"
              >
                在 LeetCode 打开
                <Icon name="external" size={14} />
              </a>
            </div>
          )}
          {!loading && detail && (
            <>
              {detail.contentHtml ? (
                <div
                  className="lc-problem-html"
                  dangerouslySetInnerHTML={{
                    __html: sanitizeProblemHtml(
                      detail.contentHtml,
                      detail.externalUrl,
                    ),
                  }}
                />
              ) : (
                <p className="lc-problem-plain">{detail.prompt}</p>
              )}
              {detail.hints.length > 0 && (
                <details className="lc-hints">
                  <summary>
                    平台提示 · {detail.hints.length} 条
                    <Icon name="chevron" size={15} />
                  </summary>
                  {detail.hints.map((hint, index) => (
                    <p
                      key={index}
                      dangerouslySetInnerHTML={{
                        __html: sanitizeProblemHtml(
                          hint,
                          detail.externalUrl,
                        ),
                      }}
                    />
                  ))}
                </details>
              )}
              <footer className="lc-problem-footer">
                <div className="lc-detail-tags">
                  {detail.tags.slice(0, 8).map((tag) => (
                    <span key={tag}>{tag}</span>
                  ))}
                </div>
                {detail.likes > 0 && (
                  <span className="lc-likes">赞 {detail.likes}</span>
                )}
              </footer>
            </>
          )}
        </section>

        {!workbench.maximized && (
          <SplitHandle
            label="调整题目描述与工作区宽度"
            value={split.percent}
            resetValue={split.defaultPercent}
            minLeftPx={240}
            minRightPx={300}
            onChange={split.setPercent}
            onReset={split.reset}
          />
        )}

        <section className="code-workbench lc-workbench">
          {workbenchView === "editor" ? (
            <>
              <EditorChrome
            fileLabel={
              isJava
                ? "Solution.java"
                : detail
                  ? `solution.${detail.langSlug}`
                  : "Solution.java"
            }
            languageLabel={isJava ? "Java 21" : detail?.langSlug ?? "LeetCode"}
            fontSize={workbench.fontSize}
            percent={workbench.percent}
            onDecreaseFont={workbench.decreaseFont}
            onIncreaseFont={workbench.increaseFont}
            onResetFont={workbench.resetFont}
            maximized={workbench.maximized}
            onToggleMaximize={workbench.toggleMaximized}
            onResetCode={resetCode}
            resetDisabled={!detail}
          />

          {detail ? (
            isJava ? (
              <JavaEditor
                id={editorId}
                value={code}
                onChange={setCode}
                onRun={() => void execute("run")}
                fontSize={workbench.fontSize}
                ariaLabel="LeetCode Java 代码编辑器"
              />
            ) : (
              <textarea
                id={editorId}
                className="lc-plain-editor"
                value={code}
                onChange={(event) => setCode(event.target.value)}
                onKeyDown={(event) => {
                  if (
                    (event.metaKey || event.ctrlKey) &&
                    event.key === "Enter"
                  ) {
                    event.preventDefault();
                    void execute("run");
                  }
                }}
                style={{ fontSize: `${workbench.fontSize}px` }}
                spellCheck={false}
                aria-label="LeetCode 代码编辑器"
              />
            )
          ) : (
            <div className="lc-editor-placeholder">
              {loading ? "正在准备代码模板..." : "暂时无法编辑代码"}
            </div>
          )}

          <div className="lc-testcase-row">
            <label htmlFor={testInputId}>
              运行输入
              <small>按平台样例自动填充，每行一个参数</small>
            </label>
            <textarea
              id={testInputId}
              value={testInput}
              onChange={(event) => setTestInput(event.target.value)}
              rows={2}
              spellCheck={false}
              placeholder="例如：[2,7,11,15]&#10;9"
            />
          </div>

          <div className="editor-actionbar lc-actionbar">
            <button
              className="button run-button"
              type="button"
              disabled={!detail || Boolean(running)}
              onClick={() => void execute("run")}
            >
              <Icon name="play" size={15} />
              {running === "run" ? "运行中..." : "运行样例"}
              <kbd>⌘ ↵</kbd>
            </button>
            <button
              className="button secondary-button lc-submit-button"
              type="button"
              disabled={!detail || Boolean(running)}
              onClick={() => void execute("submit")}
              title={
                leetcodeAccount.connected
                  ? "提交到 LeetCode 官方判题"
                  : "请先登录 LeetCode"
              }
            >
              {running === "submit" ? "判题中..." : "提交到 LeetCode"}
            </button>
            <span className="lc-actionbar-note">
              {leetcodeAccount.connected
                ? "使用 LeetCode 官方编译环境"
                : "未登录可查看题面，登录后可提交"}
            </span>
          </div>

              <RunConsole
            id={consoleId}
            label="LEETCODE JUDGE"
            open={consoleOpen}
            onToggle={() => setConsoleOpen((current) => !current)}
            badge={
              judge ? (
                <span
                  className={`result-badge ${
                    judge.passed
                      ? "is-pass"
                      : judge.passed === false
                        ? "is-fail"
                        : ""
                  }`}
                >
                  {judge.status}
                </span>
              ) : null
            }
          >
            {judge ? (
              <pre className="lc-console-output">{judge.output}</pre>
            ) : (
              <div className="console-empty">
                <div>
                  <Icon name="practice" size={21} />
                </div>
                <p>
                  运行样例或提交后，LeetCode 官方判题结果会显示在这里，并自动保存到答案记录。
                </p>
              </div>
            )}
              </RunConsole>
            </>
          ) : workbenchView === "materials" ? (
            <MaterialsDrawer
              inline
              problemId={problemId}
              title={title}
              topic={localTopic}
              notes={notes}
              video={video}
              onSaveVideo={onSaveVideo}
              onSaveReflection={onSaveReflection}
              aiSolutionCount={aiSolutionNotes.length}
              onOpenAiSolutions={() => setWorkbenchView("solutions")}
              onClose={() => setWorkbenchView("editor")}
            />
          ) : (
            <SolutionNotesModal
              inline
              topic={{ title }}
              notes={aiSolutionNotes}
              onDelete={
                onDeleteNote
                  ? (note) => onDeleteNote(note.topicId, note.id)
                  : undefined
              }
              onUpdateNote={onUpdateNote}
              problem={generationSource}
              onGenerateSolution={onGenerateSolution}
              onClose={() => setWorkbenchView("editor")}
            />
          )}
        </section>
      </div>
    </main>
  );
}
