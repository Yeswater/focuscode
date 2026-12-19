import { useEffect, useId, useState } from "react";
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
  numberCodec,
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
import type { LeetCodeTarget, Submission } from "../types";
import { Icon } from "./Icon";
import { JavaEditor } from "./JavaEditor";

type LeetCodeWorkspaceProps = {
  target: LeetCodeTarget;
  leetcodeAccount: LeetCodeAccount;
  leetcodeStatus?: "solved" | "attempted" | "none";
  active?: boolean;
  onBack: () => void;
  onSubmission: (input: Omit<Submission, "id" | "createdAt">) => void;
  onRefreshSync: () => void | Promise<void>;
};

type JudgeResult = {
  status: string;
  passed: boolean | null;
  output: string;
};

const EDITOR_FONT_STORAGE_KEY = "focuscode.lc.editorFontSize";
const EDITOR_DRAFT_PREFIX = "focuscode.lc.draft.";
const DEFAULT_EDITOR_FONT_SIZE = 13;
const MIN_EDITOR_FONT_SIZE = 11;
const MAX_EDITOR_FONT_SIZE = 22;

function clampFontSize(value: number) {
  return Math.min(
    MAX_EDITOR_FONT_SIZE,
    Math.max(MIN_EDITOR_FONT_SIZE, Math.round(value)),
  );
}

function draftKey(slug: string) {
  return `${EDITOR_DRAFT_PREFIX}${slug}`;
}

export function LeetCodeWorkspace({
  target,
  leetcodeAccount,
  leetcodeStatus = "none",
  active = true,
  onBack,
  onSubmission,
  onRefreshSync,
}: LeetCodeWorkspaceProps) {
  const editorId = useId();
  const testInputId = useId();
  const consoleId = useId();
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
  const storageDraftKey = draftKey(target.slug);
  const [code, setCode] = usePersistentValue(
    "learning",
    `draft:${storageDraftKey}`,
    detail?.starterCode ?? "",
    stringCodec(),
    {
      enabled: Boolean(detail),
      debounceMs: 250,
      legacyLocalStorage: true,
      legacyKey: storageDraftKey,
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
  const [editorFontSize, setEditorFontSize] = usePersistentValue(
    "learning",
    `setting:${EDITOR_FONT_STORAGE_KEY}`,
    DEFAULT_EDITOR_FONT_SIZE,
    numberCodec(clampFontSize),
    {
      legacyLocalStorage: true,
      legacyKey: EDITOR_FONT_STORAGE_KEY,
    },
  );
  const [editorMaximized, setEditorMaximized] = useState(false);

  useEffect(() => {
    if (!detail) return;
    setTestInput(
      (current) =>
        current || detail.sampleInput || detail.exampleTestcases || "",
    );
  }, [detail]);

  useEffect(() => {
    if (!active) return;
    function handleShortcut(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.altKey ||
        event.shiftKey ||
        document.querySelector('[aria-modal="true"]')
      ) {
        return;
      }
      const modifier = event.metaKey || event.ctrlKey;
      if (!modifier) return;
      const key = event.key.toLowerCase();
      if (event.code === "KeyJ" || key === "j") {
        event.preventDefault();
        if (!event.repeat) setConsoleOpen((current) => !current);
        return;
      }
      const targetEl = event.target;
      const insideWorkbench =
        targetEl instanceof Element && Boolean(targetEl.closest(".lc-workbench"));
      const editorFocused =
        document.activeElement?.id === editorId ||
        document.activeElement?.id === testInputId;
      if (!insideWorkbench && !editorFocused) return;
      if (
        event.code === "Equal" ||
        event.code === "NumpadAdd" ||
        event.key === "=" ||
        event.key === "+"
      ) {
        event.preventDefault();
        setEditorFontSize((current) => clampFontSize(current + 1));
        return;
      }
      if (
        event.code === "Minus" ||
        event.code === "NumpadSubtract" ||
        event.key === "-"
      ) {
        event.preventDefault();
        setEditorFontSize((current) => clampFontSize(current - 1));
        return;
      }
      if (
        event.code === "Digit0" ||
        event.code === "Numpad0" ||
        event.key === "0"
      ) {
        event.preventDefault();
        setEditorFontSize(DEFAULT_EDITOR_FONT_SIZE);
      }
    }
    window.addEventListener("keydown", handleShortcut);
    return () => window.removeEventListener("keydown", handleShortcut);
  }, [active]);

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
        topicId: `remote:${target.slug}`,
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

  return (
    <main className="workspace-page lc-workspace-page">
      <header className="practice-header lc-problem-header">
        <div className="practice-heading">
          <button className="back-button" type="button" onClick={onBack}>
            <Icon name="arrow" size={16} />
            {target.source === "hot200" ? "返回 Hot 200" : "返回题库"}
          </button>
          <div className="practice-title">
            <div className="practice-title-meta">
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
              {leetcodeAccount.connected && leetcodeStatus === "attempted" && (
                <span className="lc-status-chip is-attempted">LeetCode 尝试过</span>
              )}
              {favoriteMessage && (
                <span className="lc-favorite-message">{favoriteMessage}</span>
              )}
            </div>
            <h1>{title}</h1>
          </div>
        </div>

        <div className="practice-tools">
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
            <Icon name={favorite ? "check" : "spark"} size={15} />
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
                题解
                <Icon name="external" size={14} />
              </a>
              <a
                className="button secondary-button open-source-button"
                href={detail.externalUrl}
                target="_blank"
                rel="noreferrer"
              >
                原题
                <Icon name="external" size={15} />
              </a>
            </>
          )}
        </div>
      </header>

      <div
        className={`lc-problem-layout ${
          editorMaximized ? "is-editor-maximized" : ""
        }`}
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

        <section className="code-workbench lc-workbench">
          <div className="editor-chrome">
            <div className="window-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
            <span className="file-tab">
              <Icon name="code" size={14} />
              {isJava ? "Solution.java" : detail ? `solution.${detail.langSlug}` : "Solution.java"}
            </span>
            <span className="editor-language">
              {isJava ? "Java 21" : detail?.langSlug ?? "LeetCode"}
            </span>
            <div className="editor-tools">
              <div className="editor-zoom" role="group" aria-label="编辑区字号">
                <button
                  type="button"
                  onClick={() =>
                    setEditorFontSize((current) =>
                      clampFontSize(current - 1),
                    )
                  }
                  disabled={editorFontSize <= MIN_EDITOR_FONT_SIZE}
                  aria-label="缩小编辑区字号"
                  title="缩小字号 (⌘−)"
                >
                  A−
                </button>
                <button
                  type="button"
                  className="editor-zoom-value"
                  onClick={() => setEditorFontSize(DEFAULT_EDITOR_FONT_SIZE)}
                  aria-label="重置字号"
                  title="重置字号 (⌘0)"
                >
                  {Math.round(
                    (editorFontSize / DEFAULT_EDITOR_FONT_SIZE) * 100,
                  )}
                  %
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setEditorFontSize((current) =>
                      clampFontSize(current + 1),
                    )
                  }
                  disabled={editorFontSize >= MAX_EDITOR_FONT_SIZE}
                  aria-label="放大编辑区字号"
                  title="放大字号 (⌘+)"
                >
                  A+
                </button>
              </div>
              <button
                type="button"
                className={editorMaximized ? "is-active" : ""}
                onClick={() => setEditorMaximized((current) => !current)}
                aria-label={editorMaximized ? "还原分栏" : "放大编辑区"}
                title={editorMaximized ? "还原分栏" : "放大编辑区"}
              >
                <Icon
                  name={editorMaximized ? "minimize" : "maximize"}
                  size={14}
                />
                {editorMaximized ? "还原" : "放大"}
              </button>
              <button
                type="button"
                className="editor-reset-button"
                onClick={resetCode}
                disabled={!detail}
              >
                <Icon name="reset" size={14} />
                重置
              </button>
            </div>
          </div>

          {detail ? (
            isJava ? (
              <JavaEditor
                id={editorId}
                value={code}
                onChange={setCode}
                onRun={() => void execute("run")}
                fontSize={editorFontSize}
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
                style={{ fontSize: `${editorFontSize}px` }}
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

          <section
            className={`run-console ${
              consoleOpen ? "is-open" : "is-collapsed"
            }`}
            aria-live="polite"
          >
            <header className="console-head">
              <button
                className="console-toggle"
                type="button"
                onClick={() => setConsoleOpen((current) => !current)}
                aria-expanded={consoleOpen}
                aria-controls={consoleId}
                title={consoleOpen ? "收起运行结果 (⌘J)" : "展开运行结果 (⌘J)"}
              >
                <span
                  className={`console-chevron ${consoleOpen ? "is-open" : ""}`}
                >
                  <Icon name="chevron" size={15} />
                </span>
                <span className="console-title">
                  <span className="console-label">LEETCODE JUDGE</span>
                  <strong>运行结果</strong>
                </span>
              </button>
              <div className="console-head-meta">
                {judge && (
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
                )}
                <kbd className="console-shortcut">⌘J</kbd>
              </div>
            </header>
            <div
              className="console-body"
              id={consoleId}
              hidden={!consoleOpen}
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
            </div>
          </section>
        </section>
      </div>
    </main>
  );
}
