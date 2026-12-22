import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import type { NowCoderAccount } from "../lib/nowcoder-account";
import {
  stringCodec,
  usePersistentValue,
} from "../lib/persistent-value";
import {
  invalidateSessionQueries,
  loadSessionQuery,
  markSessionQueriesStale,
  peekSessionQuery,
  setSessionQuery,
  shouldRefreshSessionQuery,
  useSessionQuery,
} from "../lib/query-cache";
import {
  fetchNowCoderFavoriteStatus,
  fetchNowCoderLatestCode,
  fetchNowCoderProblem,
  fetchNowCoderSubmissionHistory,
  nowCoderDifficultyTone,
  nowCoderPracticeUrl,
  runNowCoderJudge,
  setNowCoderFavorite,
  type NowCoderJudgeResult,
  type NowCoderLanguage,
  type NowCoderProblemDetail,
  type NowCoderProblemTarget,
  type NowCoderSample,
  type NowCoderSubmissionRecord,
} from "../lib/nowcoder-client";
import { sanitizeProblemHtml } from "../lib/problem-html";
import { nowcoderProblemId } from "../lib/problem-identity";
import { problemDraftStorageKey, readLegacyDraft } from "../lib/problem-drafts";
import {
  solutionGenerationContextFromNowCoder,
  type SolutionGenerationHandler,
  type SolutionGenerationSource,
} from "../lib/solution-generator";
import { isAiSolutionNote } from "../lib/solution-notes";
import { useResizableSplit } from "../lib/use-resizable-split";
import { useCodeWorkbench } from "../lib/use-code-workbench";
import type {
  ArchivedSolutionNote,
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

type NowCoderWorkspaceProps = {
  target: NowCoderProblemTarget;
  account: NowCoderAccount;
  active?: boolean;
  onSubmission?: (input: Omit<Submission, "id" | "createdAt">) => void;
  notes: ArchivedSolutionNote[];
  topic?: Topic;
  video?: VideoAsset;
  onSaveVideo: (video: VideoAsset) => void;
  onSaveReflection: (problemId: string, content: string) => void;
  onDeleteNote?: (problemId: string, noteId: string) => void;
  onUpdateNote?: (note: ArchivedSolutionNote) => void;
  onGenerateSolution?: SolutionGenerationHandler;
};

type JudgeView = {
  status: string;
  passed: boolean | null;
  output: string;
};

function describeError(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function isJavaLanguage(language: NowCoderLanguage | null) {
  if (!language) return false;
  return (
    language.id === 4 || language.name.trim().toLowerCase() === "java"
  );
}

function editorFilename(language: NowCoderLanguage | null) {
  if (!language) return "Solution.txt";
  if (isJavaLanguage(language)) return "Solution.java";
  const name = language.name.toLowerCase();
  if (name.includes("c++")) return "Solution.cpp";
  if (name.includes("python")) return "solution.py";
  if (name.includes("javascript")) return "solution.js";
  if (name.includes("typescript")) return "solution.ts";
  if (name === "c" || name === "c (gcc)") return "Solution.c";
  if (name === "c#") return "Solution.cs";
  if (name.includes("go")) return "solution.go";
  if (name.includes("kotlin")) return "Solution.kt";
  if (name.includes("swift")) return "Solution.swift";
  if (name.includes("rust")) return "main.rs";
  return "Solution.txt";
}

function formatRecordTime(timestamp: number | null) {
  if (!timestamp) return "时间未知";
  try {
    return new Date(timestamp).toLocaleString("zh-CN", {
      month: "2-digit",
      day: "2-digit",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return "时间未知";
  }
}

export function NowCoderWorkspace({
  target,
  account,
  active = true,
  onSubmission,
  notes,
  topic,
  video,
  onSaveVideo,
  onSaveReflection,
  onDeleteNote,
  onUpdateNote,
  onGenerateSolution,
}: NowCoderWorkspaceProps) {
  const editorId = useId();
  const testInputId = useId();
  const testOutputId = useId();
  const consoleId = useId();
  const problemId = nowcoderProblemId(target.uuid);
  const accountScope = account.connected
    ? String(account.userId ?? account.username ?? "connected")
    : "anonymous";
  const detailKey = `nowcoder:${accountScope}:detail:${target.uuid}`;
  const detailQuery = useSessionQuery<NowCoderProblemDetail>(
    detailKey,
    () => fetchNowCoderProblem(target),
    { staleTimeMs: 5 * 60_000 },
  );
  const detail = detailQuery.data;
  const loading = detailQuery.loading;
  const loadError = detailQuery.error;
  const favoriteKey = detail
    ? `nowcoder:${accountScope}:favorite:${detail.questionId}`
    : null;
  const [languageId, setLanguageId] = useState<number | null>(
    () => detail?.selectedLanguage?.id ?? detail?.languages[0]?.id ?? null,
  );
  const selectedLanguage: NowCoderLanguage | null =
    detail?.languages.find((language) => language.id === languageId) ??
    detail?.selectedLanguage ??
    detail?.languages[0] ??
    null;
  const languageKey = selectedLanguage ? `nc-${selectedLanguage.id}` : "nc";
  const draftStorageKey = problemDraftStorageKey(problemId, languageKey);
  const initialDraft =
    readLegacyDraft([`focuscode.nc.draft.${target.uuid}`]) ??
    selectedLanguage?.template ??
    detail?.javaTemplate ??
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
    () => detail?.samples[0]?.input ?? "",
  );
  const [testOutput, setTestOutput] = useState(
    () => detail?.samples[0]?.output ?? "",
  );
  const [running, setRunning] = useState<"run" | "submit" | null>(null);
  const [judge, setJudge] = useState<JudgeView | null>(null);
  const [consoleOpen, setConsoleOpen] = useState(false);
  const [favorite, setFavorite] = useState(() => Boolean(detail?.favorite));
  const [favoriteBusy, setFavoriteBusy] = useState(false);
  const [restoreBusy, setRestoreBusy] = useState<
    "latest" | "accepted" | null
  >(null);
  const [headerNotice, setHeaderNotice] = useState<string | null>(null);
  const [workbenchView, setWorkbenchView] = useState<
    "editor" | "materials" | "solutions"
  >("editor");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [history, setHistory] = useState<NowCoderSubmissionRecord[]>([]);
  const requestLockRef = useRef(false);
  const favoriteTouchedRef = useRef(false);
  const workbench = useCodeWorkbench({
    active,
    containerSelector: ".nc-workbench",
    editorId,
    inputIds: [testInputId, testOutputId],
    onToggleConsole: () => setConsoleOpen((current) => !current),
  });
  const split = useResizableSplit({
    storageKey: "focuscode.workspace.problemSplit",
    initialPercent: 45,
  });
  const title = detail?.title || target.title || "牛客题目";
  const difficulty = detail?.difficulty ?? target.difficulty ?? 3;
  const questionNumber = detail?.number || target.number || "";
  const originalUrl = detail?.externalUrl ?? nowCoderPracticeUrl(target);
  const aiSolutionNotes = notes.filter(isAiSolutionNote);
  const isJava = isJavaLanguage(selectedLanguage);
  const generationSource = useMemo<SolutionGenerationSource>(() => {
    if (detail && (detail.statementHtml || detail.samples.length > 0)) {
      return solutionGenerationContextFromNowCoder({
        uuid: detail.uuid || target.uuid,
        title: detail.title || title,
        statementHtml: detail.statementHtml,
        difficulty: detail.difficultyLabel,
        tags: detail.tags,
        starterCode: detail.javaTemplate || selectedLanguage?.template,
        samples: detail.samples,
        code,
      });
    }
    return async () => {
      const fetched = await fetchNowCoderProblem(target);
      if (!fetched.statementHtml && fetched.samples.length === 0) {
        throw new Error("未能读取牛客题目内容，请打开原题后再生成题解。");
      }
      return solutionGenerationContextFromNowCoder({
        uuid: fetched.uuid || target.uuid,
        title: fetched.title || title,
        statementHtml: fetched.statementHtml,
        difficulty: fetched.difficultyLabel,
        tags: fetched.tags,
        starterCode:
          fetched.javaTemplate || fetched.selectedLanguage?.template,
        samples: fetched.samples,
        code,
      });
    };
  }, [code, detail, selectedLanguage, target, title]);

  useEffect(() => {
    if (!detail) return;
    setLanguageId((current) =>
      current != null &&
      detail.languages.some((language) => language.id === current)
        ? current
        : detail.selectedLanguage?.id ?? detail.languages[0]?.id ?? null,
    );
    setTestInput((current) => current || detail.samples[0]?.input || "");
    setTestOutput((current) => current || detail.samples[0]?.output || "");
    if (!favoriteTouchedRef.current) {
      setFavorite(Boolean(detail.favorite));
    }
  }, [detail]);

  useEffect(() => {
    if (!account.connected || !detail || !favoriteKey) return;
    if (!shouldRefreshSessionQuery(favoriteKey, 5 * 60_000)) {
      const cached = peekSessionQuery<boolean>(favoriteKey);
      if (cached && !favoriteTouchedRef.current) {
        setFavorite(cached.data);
        setSessionQuery<NowCoderProblemDetail>(detailKey, {
          ...detail,
          favorite: cached.data,
        });
      }
      return;
    }
    let cancelled = false;
    void loadSessionQuery(favoriteKey, () =>
      fetchNowCoderFavoriteStatus(detail.questionId),
    )
      .then((next) => {
        if (cancelled || favoriteTouchedRef.current) return;
        setFavorite(next);
        setSessionQuery<NowCoderProblemDetail>(detailKey, {
          ...detail,
          favorite: next,
        });
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [account.connected, detail, detailKey, favoriteKey]);

  useEffect(() => {
    if (!historyOpen || !active) return;
    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setHistoryOpen(false);
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, [active, historyOpen]);

  async function execute(mode: "run" | "submit") {
    if (!detail || requestLockRef.current) return;
    if (!account.connected) {
      setHeaderNotice("请先登录牛客，再自测或提交代码。");
      return;
    }
    if (!selectedLanguage) {
      setHeaderNotice("当前题目未提供可用语言模板，请到牛客原题作答。");
      return;
    }
    if (!code.trim()) {
      setHeaderNotice("代码不能为空。");
      return;
    }
    requestLockRef.current = true;
    setRunning(mode);
    setConsoleOpen(true);
    setHeaderNotice(null);
    setJudge({
      status: mode === "run" ? "自测中" : "判题中",
      passed: null,
      output:
        mode === "run"
          ? "正在使用牛客自测环境运行，请稍候..."
          : "正在提交到你的牛客账号，等待官方判题...\n本次提交已锁定，不会自动重复提交。",
    });
    try {
      const result: NowCoderJudgeResult = await runNowCoderJudge({
        questionId: detail.questionId,
        code,
        language: selectedLanguage.id,
        submitType: mode === "run" ? 2 : 1,
        selfInput: mode === "run" ? testInput : undefined,
        selfOutput: mode === "run" ? testOutput : undefined,
      });
      setJudge({
        status: result.verdict,
        passed: result.passed,
        output: result.output,
      });
      onSubmission?.({
        topicId: problemId,
        source: "nowcoder",
        code,
        passed: result.passed === true,
        passedCount: result.rightCaseNum,
        totalCount: result.allCaseNum || 1,
        durationMs: result.timeConsumption,
        output: result.output,
      });
      markSessionQueriesStale(`nowcoder:${accountScope}:questions:`);
      markSessionQueriesStale(`nowcoder:${accountScope}:knowledge:`);
    } catch (error) {
      setJudge({
        status: "请求失败",
        passed: false,
        output: describeError(error),
      });
    } finally {
      requestLockRef.current = false;
      setRunning(null);
    }
  }

  async function toggleFavorite() {
    if (favoriteBusy || !detail) return;
    if (!account.connected) {
      setHeaderNotice("登录牛客后可收藏。");
      return;
    }
    setFavoriteBusy(true);
    setHeaderNotice(null);
    try {
      const next = await setNowCoderFavorite(detail.questionId, !favorite);
      favoriteTouchedRef.current = true;
      if (favoriteKey) {
        invalidateSessionQueries(favoriteKey);
        setSessionQuery(favoriteKey, next);
      }
      setSessionQuery<NowCoderProblemDetail>(detailKey, {
        ...detail,
        favorite: next,
      });
      setFavorite(next);
      setHeaderNotice(next ? "已收藏到牛客。" : "已取消收藏。");
    } catch (error) {
      setHeaderNotice(describeError(error));
    } finally {
      setFavoriteBusy(false);
    }
  }

  async function restoreCode(acceptedOnly: boolean) {
    if (restoreBusy || !detail) return;
    if (!account.connected) {
      setHeaderNotice("登录牛客后可读取最近提交代码。");
      return;
    }
    setRestoreBusy(acceptedOnly ? "accepted" : "latest");
    setHeaderNotice(null);
    try {
      const snapshot = await fetchNowCoderLatestCode(
        detail.questionId,
        acceptedOnly,
      );
      if (!snapshot.code || !snapshot.code.trim()) {
        setHeaderNotice(
          acceptedOnly ? "还没有通过记录可恢复。" : "还没有提交记录可恢复。",
        );
        return;
      }
      setCode(snapshot.code);
      setHeaderNotice(
        acceptedOnly
          ? "已恢复最近一次通过的代码。"
          : "已恢复最近一次提交的代码。",
      );
    } catch (error) {
      setHeaderNotice(describeError(error));
    } finally {
      setRestoreBusy(null);
    }
  }

  async function loadHistory() {
    if (!detail) return;
    if (!account.connected) {
      setHistoryError("登录牛客后可查看提交记录。");
      setHistory([]);
      return;
    }
    if (detail.problemId == null || detail.problemId <= 0) {
      setHistoryError("当前题目缺少 problemId，请到牛客原题查看提交记录。");
      setHistory([]);
      return;
    }
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      setHistory(await fetchNowCoderSubmissionHistory(detail.problemId));
    } catch (error) {
      setHistoryError(describeError(error));
    } finally {
      setHistoryLoading(false);
    }
  }

  function toggleHistory() {
    if (historyOpen) {
      setHistoryOpen(false);
      return;
    }
    setHistoryOpen(true);
    void loadHistory();
  }

  function resetCode() {
    if (!detail) return;
    const starter =
      selectedLanguage?.template || detail.javaTemplate || "";
    setCode(starter);
    setJudge(null);
    setHeaderNotice("已恢复起始模板。");
  }

  function applySample(sample: NowCoderSample) {
    setTestInput(sample.input);
    setTestOutput(sample.output);
    setHeaderNotice(`已填入样例 ${sample.index}。`);
  }

  return (
    <main className="workspace-page lc-workspace-page nc-workspace-page">
      {active && (
        <WorkspaceStatusBar>
          <div className="workspace-bottombar">
            <div className="workspace-bottombar-info">
              <div className="workspace-bottombar-meta practice-title-meta">
                {questionNumber && (
                  <span className="lc-problem-number">{questionNumber}</span>
                )}
                <span
                  className={`difficulty-badge ${nowCoderDifficultyTone(difficulty)}`}
                >
                  {detail?.difficultyLabel ?? "题目"}
                </span>
                {(detail?.memberOnly ?? target.memberOnly) && (
                  <span className="nc-member-badge">牛客会员题</span>
                )}
                {headerNotice && (
                  <span className="lc-favorite-message">{headerNotice}</span>
                )}
              </div>
              <strong className="workspace-bottombar-title">{title}</strong>
            </div>
            <div className="workspace-bottombar-actions">
              <button
                type="button"
                className={`button secondary-button nc-compact-button ${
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
                <Icon name="note" size={13} />
                资料 · 笔记
              </button>
              <button
                type="button"
                className={`button secondary-button nc-compact-button ${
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
                <Icon name="spark" size={13} />
                AI 题解
                {aiSolutionNotes.length > 0 && (
                  <span className="solution-notes-count">
                    {aiSolutionNotes.length}
                  </span>
                )}
              </button>
              <button
                type="button"
                className="button secondary-button nc-compact-button"
                disabled={
                  !account.connected ||
                  !detail ||
                  Boolean(restoreBusy) ||
                  Boolean(running)
                }
                onClick={() => void restoreCode(false)}
                title={
                  account.connected
                    ? "恢复最近一次提交到牛客的代码"
                    : "登录牛客后可读取最近代码"
                }
              >
                {restoreBusy === "latest" ? "读取中..." : "上次代码"}
              </button>
              <button
                type="button"
                className="button secondary-button nc-compact-button"
                disabled={
                  !account.connected ||
                  !detail ||
                  Boolean(restoreBusy) ||
                  Boolean(running)
                }
                onClick={() => void restoreCode(true)}
                title={
                  account.connected
                    ? "恢复最近一次通过的代码"
                    : "登录牛客后可读取通过代码"
                }
              >
                {restoreBusy === "accepted" ? "读取中..." : "通过代码"}
              </button>
              <button
                type="button"
                className={`button secondary-button nc-compact-button nc-history-button ${
                  historyOpen ? "is-active" : ""
                }`}
                onClick={toggleHistory}
                title="查看牛客提交记录"
              >
                记录
              </button>
              <button
                type="button"
                className={`button secondary-button lc-fav-button nc-compact-button ${
                  favorite ? "is-active" : ""
                }`}
                disabled={favoriteBusy}
                onClick={() => void toggleFavorite()}
                title={
                  account.connected
                    ? favorite
                      ? "取消收藏"
                      : "收藏到牛客"
                    : "登录牛客后可收藏"
                }
              >
                <Icon name={favorite ? "check" : "spark"} size={13} />
                {favoriteBusy ? "处理中..." : favorite ? "已收藏" : "收藏"}
              </button>
              <a
                className="button secondary-button nc-compact-button open-source-button"
                href={originalUrl}
                target="_blank"
                rel="noreferrer"
              >
                原题
                <Icon name="external" size={13} />
              </a>
            </div>
          </div>
        </WorkspaceStatusBar>
      )}

      <div
        className={`lc-problem-layout nc-problem-layout is-splittable ${
          workbench.maximized ? "is-editor-maximized" : ""
        }`}
        style={{ "--split-left": `${split.percent}%` } as CSSProperties}
      >
        <section
          className="lc-problem-panel nc-problem-panel"
          aria-label="牛客题目描述"
        >
          {loading && (
            <div className="lc-problem-state">
              <span className="account-spinner" />
              正在加载牛客题面...
            </div>
          )}
          {!loading && loadError && !detail && (
            <div className="lc-problem-state is-error">
              <span className="eyebrow">牛客题目</span>
              <h2>{title}</h2>
              <p>{loadError}</p>
              <a
                className="button secondary-button"
                href={originalUrl}
                target="_blank"
                rel="noreferrer"
              >
                在牛客打开
                <Icon name="external" size={14} />
              </a>
            </div>
          )}
          {!loading && detail && (
            <>
              <div className="nc-problem-meta">
                {detail.timeLimit != null && detail.timeLimit > 0 && (
                  <span>时间限制 {detail.timeLimit}s</span>
                )}
                {detail.memoryLimit != null && detail.memoryLimit > 0 && (
                  <span>内存限制 {detail.memoryLimit} MB</span>
                )}
                <span>
                  {selectedLanguage
                    ? `${selectedLanguage.name} 模板`
                    : "暂无可用模板"}
                </span>
                {detail.memberOnly && (
                  <span className="nc-member-badge">会员题</span>
                )}
              </div>
              {detail.warning && (
                <p className="nc-warning">{detail.warning}</p>
              )}
              {detail.statementHtml ? (
                <>
                  <div
                    className="lc-problem-html nc-problem-html"
                    dangerouslySetInnerHTML={{
                      __html: sanitizeProblemHtml(
                        detail.statementHtml,
                        originalUrl,
                      ),
                    }}
                  />
                  <p className="nc-statement-source">
                    题面来自牛客公开页面；动态公式或配图如未显示，请以原题为准。
                  </p>
                </>
              ) : detail.memberOnly ? (
                <div className="nc-locked-note">
                  <strong>牛客会员题</strong>
                  <p>
                    FocusCode 只标记会员属性，不读取或绕过会员锁定内容。请使用有权限的牛客账号打开原题查看。
                  </p>
                  <a
                    className="button secondary-button"
                    href={originalUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    在牛客打开原题
                    <Icon name="external" size={14} />
                  </a>
                </div>
              ) : (
                <div className="nc-problem-plain">
                  <p>
                    未读取到题面正文。你仍可使用右侧编辑器练习，并参考下方结构化样例与限制，或到牛客原题查看完整题面。
                  </p>
                </div>
              )}

              {detail.samples.length > 0 && (
                <details className="lc-hints nc-samples">
                  <summary>
                    结构化样例 · {detail.samples.length} 组
                    <Icon name="chevron" size={15} />
                  </summary>
                  <div className="nc-sample-list">
                    {detail.samples.map((sample) => (
                      <article
                        key={sample.index}
                        className="nc-sample"
                      >
                        <header>
                          <strong>样例 {sample.index}</strong>
                          <button
                            type="button"
                            onClick={() => applySample(sample)}
                          >
                            填入自测
                          </button>
                        </header>
                        <dl>
                          <div>
                            <dt>输入</dt>
                            <dd>
                              <pre>{sample.input}</pre>
                            </dd>
                          </div>
                          <div>
                            <dt>输出</dt>
                            <dd>
                              <pre>{sample.output}</pre>
                            </dd>
                          </div>
                          {sample.note && (
                            <div>
                              <dt>说明</dt>
                              <dd>{sample.note}</dd>
                            </div>
                          )}
                        </dl>
                      </article>
                    ))}
                  </div>
                </details>
              )}

              {(detail.inputDesc ||
                detail.outputDesc ||
                detail.codingHint) && (
                <details className="lc-hints nc-io-hints">
                  <summary>
                    输入输出说明
                    <Icon name="chevron" size={15} />
                  </summary>
                  {detail.inputDesc && (
                    <p>
                      <strong>输入：</strong>
                      {detail.inputDesc}
                    </p>
                  )}
                  {detail.outputDesc && (
                    <p>
                      <strong>输出：</strong>
                      {detail.outputDesc}
                    </p>
                  )}
                  {detail.codingHint && (
                    <p>
                      <strong>提示：</strong>
                      {detail.codingHint}
                    </p>
                  )}
                </details>
              )}

              {detail.tags.length > 0 && (
                <footer className="lc-problem-footer">
                  <div className="lc-detail-tags">
                    {detail.tags.slice(0, 10).map((tag) => (
                      <span key={tag}>{tag}</span>
                    ))}
                  </div>
                </footer>
              )}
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

        <section className="code-workbench lc-workbench nc-workbench">
          {workbenchView === "editor" ? (
            <>
              <EditorChrome
            fileLabel={editorFilename(selectedLanguage)}
            languageLabel={selectedLanguage?.name ?? "牛客"}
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
            isJava && selectedLanguage ? (
              <JavaEditor
                id={editorId}
                value={code}
                onChange={setCode}
                onRun={() => void execute("run")}
                fontSize={workbench.fontSize}
                className="nc-java-editor"
                ariaLabel="牛客 Java 代码编辑器"
              />
            ) : (
              <textarea
                id={editorId}
                className="lc-plain-editor nc-plain-editor"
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
                aria-label={
                  selectedLanguage
                    ? `牛客 ${selectedLanguage.name} 代码编辑器`
                    : "牛客手撕草稿编辑器"
                }
              />
            )
          ) : (
            <div className="lc-editor-placeholder">
              {loading ? "正在准备代码模板..." : "暂时无法编辑代码"}
            </div>
          )}

          <div className="lc-testcase-row nc-selftest-row">
            <label htmlFor={testInputId}>
              自测输入
              <small>来自样例，可修改</small>
            </label>
            <textarea
              id={testInputId}
              value={testInput}
              onChange={(event) => setTestInput(event.target.value)}
              rows={2}
              spellCheck={false}
              placeholder="输入数据"
            />
            <textarea
              id={testOutputId}
              value={testOutput}
              onChange={(event) => setTestOutput(event.target.value)}
              rows={2}
              spellCheck={false}
              placeholder="预期输出（可选）"
              aria-label="自测预期输出"
            />
          </div>

          <div className="editor-actionbar lc-actionbar">
            <button
              className="button run-button"
              type="button"
              disabled={
                !detail || !selectedLanguage || Boolean(running)
              }
              onClick={() => void execute("run")}
              title={
                selectedLanguage
                  ? "使用当前输入在牛客自测运行"
                  : "当前题目暂无可用语言模板"
              }
            >
              <Icon name="play" size={15} />
              {running === "run" ? "自测中..." : "运行样例"}
              <kbd>⌘ ↵</kbd>
            </button>
            <button
              className="button secondary-button lc-submit-button"
              type="button"
              disabled={
                !detail || !selectedLanguage || Boolean(running)
              }
              onClick={() => void execute("submit")}
              title={
                account.connected
                  ? "正式提交到你的牛客账号，会计入平台提交记录"
                  : "请先登录牛客"
              }
            >
              {running === "submit" ? "判题中..." : "提交到牛客"}
            </button>
            <span className="lc-actionbar-note">
              {!account.connected
                ? "未登录可查看公开题面，登录后可自测、提交、收藏"
                : !selectedLanguage
                  ? "当前题目暂无可用语言模板，请到牛客原题作答"
                  : "自测只运行当前输入；正式提交会记入你的牛客账号"}
            </span>
          </div>

              <RunConsole
            id={consoleId}
            label="NOWCODER JUDGE"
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
                  运行样例或提交后，牛客判题结果会显示在这里，并自动保存到答案记录。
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
              topic={topic}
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

      {historyOpen && (
        <aside className="nc-history-popover" aria-label="牛客提交记录">
          <header>
            <div>
              <span className="eyebrow">NOWCODER SUBMISSIONS</span>
              <strong>提交记录</strong>
            </div>
            <div className="nc-history-actions">
              {account.connected && (
                <button
                  type="button"
                  disabled={historyLoading}
                  onClick={() => void loadHistory()}
                >
                  刷新
                </button>
              )}
              <button
                type="button"
                className="icon-button"
                onClick={() => setHistoryOpen(false)}
                aria-label="关闭提交记录"
                title="关闭"
              >
                <Icon name="close" size={15} />
              </button>
            </div>
          </header>
          <div className="nc-history-body">
            {historyLoading ? (
              <div className="nc-history-state">
                <span className="account-spinner" />
                正在读取提交记录...
              </div>
            ) : historyError ? (
              <div className="nc-history-state is-error">
                <p>{historyError}</p>
                {account.connected && (
                  <button
                    type="button"
                    onClick={() => void loadHistory()}
                  >
                    重试
                  </button>
                )}
              </div>
            ) : history.length === 0 ? (
              <div className="nc-history-state">
                <p>还没有提交记录，完成一次提交后会显示在这里。</p>
              </div>
            ) : (
              history.map((record) => (
                <article key={record.id} className="nc-history-item">
                  <div className="nc-history-head">
                    <span
                      className={`result-badge ${
                        record.passed
                          ? "is-pass"
                          : record.passed === false
                            ? "is-fail"
                            : ""
                      }`}
                    >
                      {record.verdict}
                    </span>
                    <time>{formatRecordTime(record.createdAt)}</time>
                  </div>
                  <div className="nc-history-meta">
                    <span>{record.language}</span>
                    {record.timeConsumption != null &&
                      record.timeConsumption > 0 && (
                        <span>{record.timeConsumption} ms</span>
                      )}
                    {record.memoryConsumption != null &&
                      record.memoryConsumption > 0 && (
                        <span>{record.memoryConsumption} KB</span>
                      )}
                  </div>
                  {record.code && (
                    <details>
                      <summary>查看提交代码</summary>
                      <pre>{record.code}</pre>
                    </details>
                  )}
                </article>
              ))
            )}
          </div>
        </aside>
      )}
    </main>
  );
}
