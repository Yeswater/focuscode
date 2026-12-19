import { useEffect, useMemo, useRef, useState } from "react";
import type { NowCoderAccount } from "../lib/nowcoder-account";
import {
  nullablePositiveIntegerCodec,
  usePersistentValue,
} from "../lib/persistent-value";
import {
  collectNowCoderSectionQuestions,
  fetchNowCoderCatalog,
  fetchNowCoderKnowledge,
  fetchNowCoderTopicQuestions,
  filterNowCoderQuestions,
  nowCoderDifficultyTone,
  toNowCoderProblemTarget,
  type NowCoderAcceptStatus,
  type NowCoderCatalog,
  type NowCoderKnowledge,
  type NowCoderProblemTarget,
  type NowCoderQuestion,
  type NowCoderQuestionPage,
  type NowCoderTopic,
} from "../lib/nowcoder-client";
import { Icon } from "./Icon";

type NowCoderPageProps = {
  account: NowCoderAccount;
  loginBusy: boolean;
  restoreBusy: boolean;
  loginMessage: string | null;
  onOpenProblem: (target: NowCoderProblemTarget) => void;
  onLogin: () => void;
  onRestore: () => void;
  onCancelLogin: () => void;
  onLogout: () => void | Promise<void>;
};

type DifficultyFilter = "" | "1" | "2" | "3" | "4" | "5";
type StatusFilter = "" | NowCoderAcceptStatus;

const PAGE_SIZE = 50;
const TOPIC_STORAGE_KEY = "focuscode.nowcoder.topicId";

const DIFFICULTY_OPTIONS = [
  { value: "1", label: "入门" },
  { value: "2", label: "简单" },
  { value: "3", label: "中等" },
  { value: "4", label: "较难" },
  { value: "5", label: "困难" },
];

function describeError(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function statusLabel(
  status: NowCoderAcceptStatus,
  connected: boolean,
) {
  if (!connected) return "—";
  if (status === "solved") return "已通过";
  if (status === "attempted") return "未通过";
  return "未提交";
}

function knowledgeSectionTitle(topic: NowCoderTopic | null) {
  if (!topic) return "";
  return topic.kind === "tree" ? "树形完整题单" : "分页题单";
}

export function NowCoderPage({
  account,
  loginBusy,
  restoreBusy,
  loginMessage,
  onOpenProblem,
  onLogin,
  onRestore,
  onCancelLogin,
  onLogout,
}: NowCoderPageProps) {
  const [catalog, setCatalog] = useState<NowCoderCatalog | null>(null);
  const [catalogLoading, setCatalogLoading] = useState(true);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogRetryTick, setCatalogRetryTick] = useState(0);
  const [selectedTopicId, setSelectedTopicId, selectedTopicSetting] =
    usePersistentValue<number | null>(
      "learning",
      `setting:${TOPIC_STORAGE_KEY}`,
      null,
      nullablePositiveIntegerCodec(),
      {
        legacyLocalStorage: true,
        legacyKey: TOPIC_STORAGE_KEY,
      },
    );
  const [knowledge, setKnowledge] = useState<NowCoderKnowledge | null>(null);
  const [pageData, setPageData] = useState<NowCoderQuestionPage | null>(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [difficulty, setDifficulty] = useState<DifficultyFilter>("");
  const [status, setStatus] = useState<StatusFilter>("");
  const [page, setPage] = useState(1);
  const [jumpValue, setJumpValue] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);

  const connected = account.connected;
  const username = account.username ?? "牛客用户";
  const avatarInitial = username.trim().charAt(0).toUpperCase() || "牛";
  const selectedTopic =
    catalog?.topics.find((topic) => topic.id === selectedTopicId) ?? null;

  useEffect(() => {
    if (!selectedTopicSetting.hydrated) return;
    let cancelled = false;
    setCatalogLoading(true);
    setCatalogError(null);
    void fetchNowCoderCatalog()
      .then((next) => {
        if (cancelled) return;
        setCatalog(next);
        setSelectedTopicId((current) => {
          if (current != null && next.topics.some((topic) => topic.id === current)) {
            return current;
          }
          return next.defaultTopicId ?? next.topics[0]?.id ?? null;
        });
      })
      .catch((reason: unknown) => {
        if (!cancelled) setCatalogError(describeError(reason));
      })
      .finally(() => {
        if (!cancelled) setCatalogLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [catalogRetryTick, selectedTopicSetting.hydrated]);

  useEffect(() => {
    const next = search.trim();
    if (next === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(next);
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [debouncedSearch, search]);

  useEffect(() => {
    if (!selectedTopic || selectedTopic.kind !== "tree" || selectedTopic.pid == null) {
      return;
    }
    let cancelled = false;
    setLoading(true);
    setError(null);
    setPageData(null);
    void fetchNowCoderKnowledge(selectedTopic.pid)
      .then((next) => {
        if (!cancelled) setKnowledge(next);
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setKnowledge(null);
          setError(describeError(reason));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    account.connected,
    retryTick,
    selectedTopic?.id,
    selectedTopic?.kind,
    selectedTopic?.pid,
  ]);

  useEffect(() => {
    if (!selectedTopic || selectedTopic.kind !== "list") return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    setKnowledge(null);
    const judgeStatus: 1 | 2 | 3 | null = !connected
      ? null
      : status === "solved"
        ? 1
        : status === "attempted"
          ? 2
          : status === "todo"
            ? 3
            : null;
    void fetchNowCoderTopicQuestions({
      topicId: selectedTopic.id,
      page,
      pageSize: PAGE_SIZE,
      difficulty: difficulty ? Number(difficulty) : null,
      judgeStatus,
      title: debouncedSearch || undefined,
      order: "questionId",
      asc: true,
    })
      .then((next) => {
        if (cancelled) return;
        setPageData(next);
        if (page > 1 && page > next.totalPage) {
          setPage(next.totalPage);
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) {
          setPageData(null);
          setError(describeError(reason));
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    account.connected,
    debouncedSearch,
    difficulty,
    page,
    retryTick,
    selectedTopic?.id,
    selectedTopic?.kind,
    status,
  ]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [debouncedSearch, difficulty, page, selectedTopicId, status]);

  const knowledgeSections = useMemo(() => {
    if (!knowledge) return [];
    return knowledge.sections
      .map((section) => {
        const allQuestions = collectNowCoderSectionQuestions(section);
        const filtered = filterNowCoderQuestions(allQuestions, {
          search: debouncedSearch,
          difficulty: difficulty ? Number(difficulty) : null,
          status: connected ? status : "",
        });
        return {
          key: `${section.id ?? section.title}-${section.title}`,
          title: section.title,
          total: allQuestions.length,
          questions: filtered,
        };
      })
      .filter((section) => section.questions.length > 0);
  }, [connected, debouncedSearch, difficulty, knowledge, status]);

  function selectTopic(topicId: number) {
    if (topicId === selectedTopicId) return;
    setSelectedTopicId(topicId);
    setKnowledge(null);
    setPageData(null);
    setError(null);
    setPage(1);
    setJumpValue("");
  }

  function changeFilter(apply: () => void) {
    apply();
    setPage(1);
    setJumpValue("");
  }

  function clearFilters() {
    setSearch("");
    setDebouncedSearch("");
    setDifficulty("");
    setStatus("");
    setPage(1);
    setJumpValue("");
  }

  function openQuestion(question: NowCoderQuestion) {
    const target = toNowCoderProblemTarget(question);
    onOpenProblem({
      ...target,
      topicId: target.topicId ?? selectedTopicId,
      tpId: target.tpId ?? selectedTopicId,
    });
  }

  function jumpToPage(event: React.FormEvent) {
    event.preventDefault();
    const totalPages = Math.max(1, pageData?.totalPage ?? 1);
    const parsed = Number.parseInt(jumpValue, 10);
    if (!Number.isFinite(parsed)) return;
    setPage(Math.min(totalPages, Math.max(1, parsed)));
    setJumpValue("");
  }

  function renderQuestionRow(question: NowCoderQuestion) {
    const tone = nowCoderDifficultyTone(question.difficulty);
    return (
      <button
        key={`${question.questionId}-${question.uuid}`}
        type="button"
        className={`lc-row nc-row is-${question.status}`}
        onClick={() => openQuestion(question)}
      >
        <span className="lc-row-id">{question.number}</span>
        <span className="lc-row-main">
          <span className="lc-row-title">
            <strong>{question.title}</strong>
            {question.memberOnly && (
              <span
                className="nc-member-badge"
                title="牛客会员题，仅标记会员属性，不绕过内容权限"
              >
                会员
              </span>
            )}
          </span>
          <span className="lc-row-tags">
            {question.tags.slice(0, 3).map((tag) => (
              <span key={tag}>{tag}</span>
            ))}
          </span>
        </span>
        <span
          className="lc-row-rate"
          title={
            question.acceptRate != null
              ? `平台通过率 ${question.acceptRate.toFixed(1)}%`
              : "暂无通过率"
          }
        >
          {question.acceptRate != null
            ? `${question.acceptRate.toFixed(1)}%`
            : "—"}
        </span>
        <span className={`difficulty-badge ${tone}`}>
          {question.difficultyLabel}
        </span>
        <span className={`lc-row-status is-${question.status}`}>
          {statusLabel(question.status, connected)}
        </span>
        <span className="lc-row-open" aria-hidden="true">
          <Icon name="chevron" size={14} />
        </span>
      </button>
    );
  }

  const isTreeTopic = selectedTopic?.kind === "tree";
  const treeTotal = knowledge ? knowledge.total : 0;
  const treeFilteredTotal = knowledgeSections.reduce(
    (sum, section) => sum + section.questions.length,
    0,
  );
  const total = isTreeTopic ? treeTotal : (pageData?.total ?? 0);
  const pageCount = Math.max(1, pageData?.totalPage ?? 1);
  const rangeStart = total === 0 ? 0 : (page - 1) * PAGE_SIZE + 1;
  const rangeEnd = Math.min(page * PAGE_SIZE, total);
  const hasData = isTreeTopic ? Boolean(knowledge) : Boolean(pageData);
  const hasFilters = Boolean(
    search.trim() || difficulty || (connected && status),
  );
  const emptyStateVisible =
    !loading &&
    !error &&
    hasData &&
    (isTreeTopic ? treeFilteredTotal === 0 : (pageData?.questions.length ?? 0) === 0);

  return (
    <main className="page leetcode-page nowcoder-page">
      <header className="lc-list-head nc-list-head">
        <div className="lc-list-title">
          <span className="eyebrow">牛客 · 个人练习</span>
          <h1>牛客题库</h1>
        </div>

        {connected ? (
          <div className="nc-account-chip">
            <span className="account-avatar nc-avatar" aria-hidden="true">
              <span>{avatarInitial}</span>
              {account.avatar && (
                <img
                  key={account.avatar}
                  src={account.avatar}
                  alt=""
                  onError={(event) => {
                    event.currentTarget.style.display = "none";
                  }}
                />
              )}
              <i className="account-online-dot" />
            </span>
            <span className="nc-account-copy">
              <strong>
                {username}
                {account.isMember && <em className="premium-badge">会员</em>}
              </strong>
              <small title={loginMessage ?? "会话保存在系统凭据库"}>
                {loginMessage ?? "会话保存在系统凭据库"}
              </small>
            </span>
            <button
              className="button secondary-button nc-account-button"
              type="button"
              disabled={loginBusy}
              onClick={() => void onLogout()}
            >
              {loginBusy ? "退出中..." : "退出"}
            </button>
          </div>
        ) : (
          <div className="lc-guest nc-guest">
            <span
              title={
                loginMessage ??
                "官方网页扫码或短信登录，同步做题状态、提交记录与收藏"
              }
            >
              {loginMessage ??
                (account.authorizationRequired
                  ? "已保存的登录凭据需要系统授权确认"
                  : "官方网页扫码或短信登录，同步做题状态、提交记录与收藏")}
            </span>
            {account.authorizationRequired ? (
              <>
                <button
                  type="button"
                  disabled={restoreBusy}
                  onClick={onRestore}
                >
                  {restoreBusy ? "等待系统授权..." : "恢复登录"}
                </button>
                <button type="button" disabled={restoreBusy} onClick={onLogin}>
                  重新登录
                </button>
              </>
            ) : loginBusy ? (
              <button type="button" onClick={onCancelLogin}>
                取消登录
              </button>
            ) : (
              <button type="button" onClick={onLogin}>
                登录牛客
              </button>
            )}
          </div>
        )}
      </header>

      <section className="panel lc-browser nc-browser">
        <header className="lc-toolbar nc-toolbar">
          <div className="search-box lc-search">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 5 5" />
            </svg>
            <input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="搜索题号、标题或标签"
              aria-label="搜索牛客题库"
            />
          </div>
          <select
            className="nc-topic-select"
            value={selectedTopicId ?? ""}
            onChange={(event) =>
              changeFilter(() => selectTopic(Number(event.target.value)))
            }
            aria-label="选择题单"
            title={selectedTopic ? knowledgeSectionTitle(selectedTopic) : "选择题单"}
            disabled={!catalog}
          >
            {!catalog && <option value="">加载题单...</option>}
            {catalog?.groups.map((group) => (
              <optgroup key={group.name} label={group.name}>
                {group.topics.map((topic) => (
                  <option key={topic.id} value={topic.id}>
                    {topic.name}
                    {topic.memberOnly ? " · 会员" : ""}
                    {topic.tips ? ` · ${topic.tips}` : ""}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <select
            value={difficulty}
            onChange={(event) =>
              changeFilter(() =>
                setDifficulty(event.target.value as DifficultyFilter),
              )
            }
            aria-label="难度筛选"
            title="难度筛选"
          >
            <option value="">全部难度</option>
            {DIFFICULTY_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
          <select
            value={status}
            disabled={!connected}
            onChange={(event) =>
              changeFilter(() =>
                setStatus(event.target.value as StatusFilter),
              )
            }
            aria-label="完成状态筛选"
            title={connected ? "完成状态筛选" : "登录后可按完成状态筛选"}
          >
            <option value="">全部状态</option>
            <option value="solved">已通过</option>
            <option value="attempted">未通过</option>
            <option value="todo">未提交</option>
          </select>
          <button
            className="nc-refresh"
            type="button"
            onClick={() => setRetryTick((current) => current + 1)}
            disabled={!selectedTopic || loading}
            title="刷新当前题单"
            aria-label="刷新当前题单"
          >
            <Icon name="reset" size={14} />
            刷新
          </button>
        </header>

        <div className="lc-result-meta nc-result-meta">
          <div className="lc-result-summary">
            {(loading || catalogLoading) && (
              <span className="account-spinner" aria-hidden="true" />
            )}
            <span>
              共 <strong>{total || (loading || catalogLoading ? "…" : 0)}</strong>{" "}
              题
            </span>
            {selectedTopic && (
              <span className="nc-topic-meta" title={selectedTopic.name}>
                {selectedTopic.name}
                {selectedTopic.memberOnly && (
                  <span className="nc-member-badge">会员题单</span>
                )}
              </span>
            )}
            {isTreeTopic && knowledge && (
              <span className="lc-page-range">
                {knowledgeSections.length} 个章节 · 完整展示
                {hasFilters
                  ? ` · 筛选后 ${treeFilteredTotal} 题`
                  : ` · ${treeTotal} 题`}
              </span>
            )}
            {!isTreeTopic && pageData && total > 0 && (
              <span className="lc-page-range">
                第 {rangeStart}–{rangeEnd} 题
              </span>
            )}
            {error && (
              <span className="lc-inline-error" title={error}>
                加载失败
                <button
                  type="button"
                  onClick={() => setRetryTick((current) => current + 1)}
                >
                  重试
                </button>
              </span>
            )}
          </div>
          {!isTreeTopic && pageData && (
            <div className="lc-pager">
              <button
                type="button"
                disabled={page <= 1 || loading}
                onClick={() => setPage((current) => Math.max(1, current - 1))}
              >
                上一页
              </button>
              <span
                className="lc-page-indicator"
                title={`每页 ${PAGE_SIZE} 题`}
              >
                {page} / {pageCount}
              </span>
              <button
                type="button"
                disabled={page >= pageCount || loading}
                onClick={() => setPage((current) => current + 1)}
              >
                下一页
              </button>
              <form className="lc-page-jump" onSubmit={jumpToPage}>
                <input
                  inputMode="numeric"
                  value={jumpValue}
                  onChange={(event) =>
                    setJumpValue(event.target.value.replace(/[^\d]/g, ""))
                  }
                  placeholder="页码"
                  aria-label="跳转到指定页"
                />
                <button type="submit" disabled={!jumpValue || loading}>
                  跳转
                </button>
              </form>
            </div>
          )}
        </div>

        <div className="lc-list nc-list" ref={listRef}>
          {catalogLoading && !catalog && (
            <div className="lc-list-state">
              <span className="account-spinner" />
              正在加载牛客题库目录...
            </div>
          )}
          {!catalogLoading && catalogError && !catalog && (
            <div className="lc-list-state is-error">
              <strong>题库目录加载失败</strong>
              <p>{catalogError}</p>
              <button
                type="button"
                onClick={() =>
                  setCatalogRetryTick((current) => current + 1)
                }
              >
                重新加载
              </button>
            </div>
          )}
          {catalog && !selectedTopic && !catalogLoading && (
            <div className="lc-list-state">
              <div>
                <Icon name="nowcoder" size={22} />
              </div>
              <strong>暂无可用题单</strong>
              <p>牛客题库目录返回为空，请稍后重试或打开牛客原站。</p>
              <button
                type="button"
                onClick={() =>
                  setCatalogRetryTick((current) => current + 1)
                }
              >
                重新加载
              </button>
            </div>
          )}
          {selectedTopic && loading && !hasData && (
            <div className="lc-list-state">
              <span className="account-spinner" />
              {isTreeTopic
                ? "正在展开完整题单..."
                : "正在加载题单列表..."}
            </div>
          )}
          {selectedTopic && error && !loading && !hasData && (
            <div className="lc-list-state is-error">
              <strong>题单加载失败</strong>
              <p>{error}</p>
              <button
                type="button"
                onClick={() => setRetryTick((current) => current + 1)}
              >
                重新加载
              </button>
            </div>
          )}
          {isTreeTopic
            ? knowledgeSections.map((section) => (
                <section key={section.key} className="nc-tree-section">
                  <header className="nc-tree-head">
                    <strong>{section.title}</strong>
                    <span>
                      {section.questions.length === section.total
                        ? `${section.total} 题`
                        : `${section.questions.length} / ${section.total} 题`}
                    </span>
                  </header>
                  {section.questions.map(renderQuestionRow)}
                </section>
              ))
            : pageData?.questions.map(renderQuestionRow)}
          {emptyStateVisible && (
            <div className="lc-list-state">
              <div>
                <Icon name="nowcoder" size={22} />
              </div>
              <strong>没有符合条件的题目</strong>
              <p>
                {hasFilters
                  ? "换一个关键词、难度或状态，或者清空当前筛选。"
                  : "当前题单暂时没有题目，请切换其他题单或刷新。"}
              </p>
              {hasFilters && (
                <button type="button" onClick={clearFilters}>
                  清空全部筛选
                </button>
              )}
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
