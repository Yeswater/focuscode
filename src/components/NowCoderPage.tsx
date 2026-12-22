import { useEffect, useMemo, useRef, useState } from "react";
import type { NowCoderAccount } from "../lib/nowcoder-account";
import {
  nullablePositiveIntegerCodec,
  usePersistentValue,
} from "../lib/persistent-value";
import { useSessionQuery } from "../lib/query-cache";
import {
  collectAiSolutionNotes,
  solutionNoteStorageKeys,
} from "../lib/solution-notes";
import {
  collectNowCoderSectionQuestions,
  fetchNowCoderCatalog,
  fetchNowCoderKnowledge,
  fetchNowCoderProblem,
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
import {
  solutionGenerationContextFromNowCoder,
  type SolutionGenerationHandler,
  type SolutionGenerationSource,
} from "../lib/solution-generator";
import type { AppSnapshot, ArchivedSolutionNote } from "../types";
import { CodexSelect } from "./CodexSelect";
import { Icon } from "./Icon";
import { LinkedSolutionButton } from "./LinkedSolutionButton";
import { SolutionNotesModal } from "./SolutionNotesModal";

type NowCoderPageProps = {
  account: NowCoderAccount;
  loginBusy: boolean;
  restoreBusy: boolean;
  loginMessage: string | null;
  archivedNotes: AppSnapshot["notes"];
  onOpenProblem: (target: NowCoderProblemTarget) => void;
  onLogin: () => void;
  onRestore: () => void;
  onCancelLogin: () => void;
  onLogout: () => void | Promise<void>;
  onDeleteArchivedNote?: (topicId: string, noteId: string) => void;
  onUpdateArchivedNote?: (note: ArchivedSolutionNote) => void;
  onGenerateSolution?: SolutionGenerationHandler;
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
  archivedNotes,
  onOpenProblem,
  onLogin,
  onRestore,
  onCancelLogin,
  onLogout,
  onDeleteArchivedNote,
  onUpdateArchivedNote,
  onGenerateSolution,
}: NowCoderPageProps) {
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
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  const [difficulty, setDifficulty] = useState<DifficultyFilter>("");
  const [status, setStatus] = useState<StatusFilter>("");
  const [page, setPage] = useState(1);
  const [jumpValue, setJumpValue] = useState("");
  const [solutionTarget, setSolutionTarget] = useState<{
    title: string;
    keys: string[];
    question: NowCoderQuestion;
  } | null>(null);
  const solutionGenerationSource = useMemo<SolutionGenerationSource | null>(
    () => {
      if (!solutionTarget) return null;
      const target = toNowCoderProblemTarget(solutionTarget.question);
      return async () => {
        const detail = await fetchNowCoderProblem(target);
        if (!detail.statementHtml && detail.samples.length === 0) {
          throw new Error(
            "未能读取牛客题目内容，请打开原题后再生成题解。",
          );
        }
        return solutionGenerationContextFromNowCoder({
          uuid: detail.uuid || target.uuid,
          title: detail.title || solutionTarget.title,
          statementHtml: detail.statementHtml,
          difficulty: detail.difficultyLabel,
          tags: detail.tags,
          starterCode:
            detail.javaTemplate || detail.selectedLanguage?.template,
          samples: detail.samples,
        });
      };
    },
    [solutionTarget],
  );
  const listRef = useRef<HTMLDivElement | null>(null);

  const connected = account.connected;
  const accountScope = connected
    ? String(account.userId ?? account.username ?? "connected")
    : "anonymous";
  const catalogQuery = useSessionQuery<NowCoderCatalog>(
    `nowcoder:${accountScope}:catalog`,
    () => fetchNowCoderCatalog(),
    {
      enabled: selectedTopicSetting.hydrated,
      staleTimeMs: 10 * 60_000,
    },
  );
  const catalog = catalogQuery.data;
  const catalogLoading = catalogQuery.loading;
  const catalogError = catalogQuery.error;
  const username = account.username ?? "牛客用户";
  const avatarInitial = username.trim().charAt(0).toUpperCase() || "牛";
  const selectedTopic =
    catalog?.topics.find((topic) => topic.id === selectedTopicId) ?? null;

  useEffect(() => {
    if (!catalog) return;
    setSelectedTopicId((current) => {
      if (
        current != null &&
        catalog.topics.some((topic) => topic.id === current)
      ) {
        return current;
      }
      return catalog.defaultTopicId ?? catalog.topics[0]?.id ?? null;
    });
  }, [catalog, setSelectedTopicId]);

  useEffect(() => {
    const next = search.trim();
    if (next === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(next);
      setPage(1);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [debouncedSearch, search]);

  const treeTopic = selectedTopic?.kind === "tree" ? selectedTopic : null;
  const knowledgeQuery = useSessionQuery<NowCoderKnowledge>(
    treeTopic?.pid != null
      ? `nowcoder:${accountScope}:knowledge:${treeTopic.pid}`
      : null,
    () => fetchNowCoderKnowledge(treeTopic!.pid!),
    {
      enabled: Boolean(treeTopic && treeTopic.pid != null),
      staleTimeMs: 2 * 60_000,
    },
  );
  const knowledge = knowledgeQuery.data;

  const listTopic = selectedTopic?.kind === "list" ? selectedTopic : null;
  const judgeStatus: 1 | 2 | 3 | null = !connected
      ? null
      : status === "solved"
        ? 1
        : status === "attempted"
          ? 2
          : status === "todo"
            ? 3
            : null;
  const questionsQuery = useSessionQuery<NowCoderQuestionPage>(
    listTopic
      ? `nowcoder:${accountScope}:questions:${listTopic.id}:${JSON.stringify({
          difficulty,
          judgeStatus,
          page,
          search: debouncedSearch,
        })}`
      : null,
    () =>
      fetchNowCoderTopicQuestions({
        topicId: listTopic!.id,
        page,
        pageSize: PAGE_SIZE,
        difficulty: difficulty ? Number(difficulty) : null,
        judgeStatus,
        title: debouncedSearch || undefined,
        order: "questionId",
        asc: true,
      }),
    {
      enabled: Boolean(listTopic),
      staleTimeMs: 60_000,
    },
  );
  const pageData = questionsQuery.data;
  const isTreeTopic = Boolean(treeTopic);
  const activeQuery = isTreeTopic ? knowledgeQuery : questionsQuery;
  const loading = activeQuery.loading;
  const error = activeQuery.error;

  useEffect(() => {
    if (pageData && page > 1 && page > pageData.totalPage) {
      setPage(pageData.totalPage);
    }
  }, [page, pageData]);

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
    const noteKeys = solutionNoteStorageKeys({
      nowcoderUuid: question.uuid,
    });
    const linkedNotes = collectAiSolutionNotes(
      archivedNotes,
      noteKeys,
    );
    return (
      <div
        key={`${question.questionId}-${question.uuid}`}
        className={`lc-list-item is-${question.status} ${
          linkedNotes.length > 0 ? "has-solution-notes" : ""
        }`}
      >
        <button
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
        <LinkedSolutionButton
          count={linkedNotes.length}
          onClick={() =>
            setSolutionTarget({
              title: question.title,
              keys: noteKeys,
              question,
            })
          }
        />
      </div>
    );
  }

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
  const topicOptions = catalog
    ? catalog.groups.flatMap((group) =>
        group.topics.map((topic) => ({
          value: String(topic.id),
          label: `${topic.name}${topic.memberOnly ? " · 会员" : ""}${topic.tips ? ` · ${topic.tips}` : ""}`,
          group: group.name,
        })),
      )
    : [{ value: "", label: "加载题单...", disabled: true }];

  return (
    <main className="page leetcode-page nowcoder-page">
      <div className="page-top-zone nc-top-zone">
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
              <small title={loginMessage ?? "会话保存在本机凭据文件"}>
                {loginMessage ?? "会话保存在本机凭据文件"}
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

        <header className="lc-toolbar nc-toolbar nc-filterbar">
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
          <CodexSelect
            className="nc-topic-select"
            value={selectedTopicId == null ? "" : String(selectedTopicId)}
            options={topicOptions}
            onChange={(next) =>
              changeFilter(() => selectTopic(Number(next)))
            }
            ariaLabel="选择题单"
            title={selectedTopic ? knowledgeSectionTitle(selectedTopic) : "选择题单"}
            disabled={!catalog}
          />
          <CodexSelect
            className="nc-filter-select"
            value={difficulty}
            options={[
              { value: "", label: "全部难度" },
              ...DIFFICULTY_OPTIONS.map((item) => ({
                value: item.value,
                label: item.label,
              })),
            ]}
            onChange={(next) =>
              changeFilter(() => setDifficulty(next as DifficultyFilter))
            }
            ariaLabel="难度筛选"
            title="难度筛选"
          />
          <CodexSelect
            className="nc-filter-select"
            value={status}
            disabled={!connected}
            options={[
              { value: "", label: "全部状态" },
              { value: "solved", label: "已通过" },
              { value: "attempted", label: "未通过" },
              { value: "todo", label: "未提交" },
            ]}
            onChange={(next) =>
              changeFilter(() => setStatus(next as StatusFilter))
            }
            ariaLabel="完成状态筛选"
            title={connected ? "完成状态筛选" : "登录后可按完成状态筛选"}
          />
          <button
            className="nc-refresh"
            type="button"
            onClick={activeQuery.reload}
            disabled={!selectedTopic || loading || activeQuery.refreshing}
            title="刷新当前题单"
            aria-label="刷新当前题单"
          >
            <Icon name="reset" size={14} />
            刷新
          </button>
        </header>
      </div>

      <section className="panel lc-browser nc-browser">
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
                  onClick={activeQuery.reload}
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
                onClick={catalogQuery.reload}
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
                onClick={catalogQuery.reload}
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
                onClick={activeQuery.reload}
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
      {solutionTarget && (
        <SolutionNotesModal
          topic={{ title: solutionTarget.title }}
          notes={collectAiSolutionNotes(
            archivedNotes,
            solutionTarget.keys,
          )}
          onDelete={
            onDeleteArchivedNote
              ? (note) => onDeleteArchivedNote(note.topicId, note.id)
              : undefined
          }
          onUpdateNote={onUpdateArchivedNote}
          problem={solutionGenerationSource}
          onGenerateSolution={onGenerateSolution}
          onClose={() => setSolutionTarget(null)}
        />
      )}
    </main>
  );
}
