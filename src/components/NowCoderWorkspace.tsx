import { useEffect, useId, useRef, useState } from "react";
import type { NowCoderAccount } from "../lib/nowcoder-account";
import {
  numberCodec,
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
import type { Submission } from "../types";
import { Icon } from "./Icon";
import { JavaEditor } from "./JavaEditor";

type NowCoderWorkspaceProps = {
  target: NowCoderProblemTarget;
  account: NowCoderAccount;
  loginBusy: boolean;
  accountRestoreBusy: boolean;
  active?: boolean;
  onBack: () => void;
  onLogin: () => void;
  onRestore: () => void;
  onCancelLogin: () => void;
  onSubmission?: (input: Omit<Submission, "id" | "createdAt">) => void;
};

type JudgeView = {
  status: string;
  passed: boolean | null;
  output: string;
};

const EDITOR_FONT_STORAGE_KEY = "focuscode.nc.editorFontSize";
const EDITOR_DRAFT_PREFIX = "focuscode.nc.draft.";
const DEFAULT_EDITOR_FONT_SIZE = 13;
const MIN_EDITOR_FONT_SIZE = 11;
const MAX_EDITOR_FONT_SIZE = 22;

function clampFontSize(value: number) {
  return Math.min(
    MAX_EDITOR_FONT_SIZE,
    Math.max(MIN_EDITOR_FONT_SIZE, Math.round(value)),
  );
}

function draftKey(uuid: string) {
  return `${EDITOR_DRAFT_PREFIX}${uuid}`;
}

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
  loginBusy,
  accountRestoreBusy,
  active = true,
  onBack,
  onLogin,
  onRestore,
  onCancelLogin,
  onSubmission,
}: NowCoderWorkspaceProps) {
  const editorId = useId();
  const testInputId = useId();
  const testOutputId = useId();
  const consoleId = useId();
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
  const storageDraftKey = draftKey(target.uuid);
  const [code, setCode] = usePersistentValue(
    "learning",
    `draft:${storageDraftKey}`,
    detail?.selectedLanguage?.template || detail?.javaTemplate || "",
    stringCodec(),
    {
      enabled: Boolean(detail),
      debounceMs: 250,
      legacyLocalStorage: true,
      legacyKey: storageDraftKey,
    },
  );
  const [languageId, setLanguageId] = useState<number | null>(
    () => detail?.selectedLanguage?.id ?? detail?.languages[0]?.id ?? null,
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
  const [historyOpen, setHistoryOpen] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [history, setHistory] = useState<NowCoderSubmissionRecord[]>([]);
  const requestLockRef = useRef(false);
  const favoriteTouchedRef = useRef(false);

  const selectedLanguage: NowCoderLanguage | null =
    detail?.languages.find((language) => language.id === languageId) ??
    detail?.selectedLanguage ??
    detail?.languages[0] ??
    null;
  const title = detail?.title || target.title || "牛客题目";
  const difficulty = detail?.difficulty ?? target.difficulty ?? 3;
  const questionNumber = detail?.number || target.number || "";
  const originalUrl = detail?.externalUrl ?? nowCoderPracticeUrl(target);
  const isJava = isJavaLanguage(selectedLanguage);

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
      const targetElement = event.target;
      const insideWorkbench =
        targetElement instanceof Element &&
        Boolean(targetElement.closest(".nc-workbench"));
      const editorFocused =
        document.activeElement?.id === editorId ||
        document.activeElement?.id === testInputId ||
        document.activeElement?.id === testOutputId;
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
        topicId: `nowcoder:${detail.uuid}`,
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
      <header className="practice-header lc-problem-header nc-problem-header">
        <div className="practice-heading">
          <button className="back-button" type="button" onClick={onBack}>
            <Icon name="arrow" size={16} />
            返回牛客题库
          </button>
          <div className="practice-title">
            <div className="practice-title-meta">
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
            <h1>{title}</h1>
          </div>
        </div>

        <div className="practice-tools nc-practice-tools">
          {!account.connected &&
            (account.authorizationRequired ? (
              <>
                <button
                  className="button primary-button nc-compact-button"
                  type="button"
                  disabled={accountRestoreBusy}
                  onClick={onRestore}
                  title="授权 FocusCode 读取本机保存的牛客登录"
                >
                  {accountRestoreBusy ? "等待系统授权..." : "恢复登录"}
                </button>
                <button
                  className="button secondary-button nc-compact-button"
                  type="button"
                  disabled={loginBusy}
                  onClick={onLogin}
                >
                  重新登录
                </button>
              </>
            ) : (
              <button
                className="button primary-button nc-compact-button"
                type="button"
                disabled={loginBusy}
                onClick={loginBusy ? onCancelLogin : onLogin}
                title="打开牛客官方登录窗口"
              >
                {loginBusy ? "等待登录..." : "登录牛客"}
              </button>
            ))}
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
            <Icon name={favorite ? "check" : "spark"} size={14} />
            {favoriteBusy ? "处理中..." : favorite ? "已收藏" : "收藏"}
          </button>
          <a
            className="button secondary-button nc-compact-button open-source-button"
            href={originalUrl}
            target="_blank"
            rel="noreferrer"
          >
            原题
            <Icon name="external" size={14} />
          </a>
        </div>
      </header>

      <div
        className={`lc-problem-layout nc-problem-layout ${
          editorMaximized ? "is-editor-maximized" : ""
        }`}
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

        <section className="code-workbench lc-workbench nc-workbench">
          <div className="editor-chrome">
            <div className="window-dots" aria-hidden="true">
              <i />
              <i />
              <i />
            </div>
            <span className="file-tab">
              <Icon name="code" size={14} />
              {editorFilename(selectedLanguage)}
            </span>
            <span className="editor-language">
              {selectedLanguage?.name ?? "牛客"}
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
            isJava && selectedLanguage ? (
              <JavaEditor
                id={editorId}
                value={code}
                onChange={setCode}
                onRun={() => void execute("run")}
                fontSize={editorFontSize}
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
                style={{ fontSize: `${editorFontSize}px` }}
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

          <section
            className={`run-console lc-run-console ${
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
                title={
                  consoleOpen
                    ? "收起运行结果 (⌘J)"
                    : "展开运行结果 (⌘J)"
                }
              >
                <span
                  className={`console-chevron ${consoleOpen ? "is-open" : ""}`}
                >
                  <Icon name="chevron" size={15} />
                </span>
                <span className="console-title">
                  <span className="console-label">NOWCODER JUDGE</span>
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
                    运行样例或提交后，牛客判题结果会显示在这里，并自动保存到答案记录。
                  </p>
                </div>
              )}
            </div>
          </section>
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
