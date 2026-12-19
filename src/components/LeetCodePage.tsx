import { useEffect, useMemo, useRef, useState } from "react";
import { hot200Problems } from "../data/hot200";
import type { LeetCodeAccount } from "../lib/leetcode-account";
import {
  createJsonCodec,
  usePersistentValue,
} from "../lib/persistent-value";
import {
  dailyCheckIn,
  fetchDailyChallenge,
  fetchLeetCodeProblems,
  type LeetCodeDailyChallenge,
  type LeetCodeListQuery,
  type LeetCodeProblem,
  type LeetCodeProblemPage,
  type LeetCodeProgressStatus,
} from "../lib/leetcode-client";
import type { LeetCodeSyncState } from "../lib/use-leetcode-sync";
import type { LeetCodeTarget } from "../types";
import { Icon } from "./Icon";

type LeetCodePageProps = {
  leetcodeAccount: LeetCodeAccount;
  leetcodeSync: LeetCodeSyncState & { refresh: () => Promise<void> };
  onOpenProblem: (target: LeetCodeTarget) => void;
  onOpenSettings: () => void;
};

type DifficultyFilter = "" | "Easy" | "Medium" | "Hard";
type StatusFilter = "" | "TO_DO" | "ATTEMPTED" | "SOLVED";
type SortKey = "default" | "ac" | "difficulty" | "frequency";

type SortOption = {
  key: SortKey;
  label: string;
  sortField: NonNullable<LeetCodeListQuery["sortField"]>;
  sortOrder: NonNullable<LeetCodeListQuery["sortOrder"]>;
};

type ListPrefs = {
  category: string;
  difficulty: DifficultyFilter;
  status: StatusFilter;
  sortKey: SortKey;
  search: string;
  skip: number;
};

const PAGE_SIZE = 50;
const PREFS_STORAGE_KEY = "focuscode.leetcode.listPrefs";

const CATEGORY_OPTIONS = [
  { value: "all-code-essentials", label: "全部题目" },
  { value: "algorithms", label: "算法" },
  { value: "database", label: "数据库" },
  { value: "shell", label: "Shell" },
  { value: "concurrency", label: "多线程" },
  { value: "javascript", label: "JavaScript" },
  { value: "pandas", label: "Pandas" },
];

const SORT_OPTIONS: SortOption[] = [
  {
    key: "default",
    label: "按题号",
    sortField: "FRONTEND_ID",
    sortOrder: "ASCENDING",
  },
  {
    key: "ac",
    label: "通过率最高",
    sortField: "AC_RATE",
    sortOrder: "DESCENDING",
  },
  {
    key: "difficulty",
    label: "难度从易到难",
    sortField: "DIFFICULTY",
    sortOrder: "ASCENDING",
  },
  {
    key: "frequency",
    label: "高频优先",
    sortField: "FREQUENCY",
    sortOrder: "DESCENDING",
  },
];

const STATUS_LABELS: Record<LeetCodeProgressStatus, string> = {
  solved: "已通过",
  attempted: "尝试过",
  new: "未做",
};

const defaultPrefs: ListPrefs = {
  category: "all-code-essentials",
  difficulty: "",
  status: "",
  sortKey: "default",
  search: "",
  skip: 0,
};

function normalizeListPrefs(value: unknown): ListPrefs {
  const parsed =
    value && typeof value === "object" ? (value as Partial<ListPrefs>) : {};
  return {
    category:
      typeof parsed.category === "string" &&
      CATEGORY_OPTIONS.some((item) => item.value === parsed.category)
        ? parsed.category
        : defaultPrefs.category,
    difficulty:
      parsed.difficulty === "Easy" ||
      parsed.difficulty === "Medium" ||
      parsed.difficulty === "Hard"
        ? parsed.difficulty
        : "",
    status:
      parsed.status === "TO_DO" ||
      parsed.status === "ATTEMPTED" ||
      parsed.status === "SOLVED"
        ? parsed.status
        : "",
    sortKey: SORT_OPTIONS.some((item) => item.key === parsed.sortKey)
      ? (parsed.sortKey as SortKey)
      : defaultPrefs.sortKey,
    search: typeof parsed.search === "string" ? parsed.search : "",
    skip:
      typeof parsed.skip === "number" &&
      Number.isFinite(parsed.skip) &&
      parsed.skip >= 0 &&
      parsed.skip % PAGE_SIZE === 0
        ? parsed.skip
        : 0,
  };
}

const listPrefsCodec = createJsonCodec(normalizeListPrefs);

function describeError(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

function statusLabelFor(
  status: LeetCodeProgressStatus,
  connected: boolean,
) {
  if (!connected) return "—";
  return STATUS_LABELS[status];
}

export function LeetCodePage({
  leetcodeAccount,
  leetcodeSync,
  onOpenProblem,
  onOpenSettings,
}: LeetCodePageProps) {
  const [prefs, setPrefs] = usePersistentValue(
    "learning",
    `setting:${PREFS_STORAGE_KEY}`,
    defaultPrefs,
    listPrefsCodec,
    {
      debounceMs: 250,
      legacyLocalStorage: true,
      legacyKey: PREFS_STORAGE_KEY,
    },
  );
  function updatePref<K extends keyof ListPrefs>(
    key: K,
    next: ListPrefs[K] | ((current: ListPrefs[K]) => ListPrefs[K]),
  ) {
    setPrefs((current) => ({
      ...current,
      [key]:
        typeof next === "function"
          ? (next as (current: ListPrefs[K]) => ListPrefs[K])(current[key])
          : next,
    }));
  }
  const setSearch = (next: string) => updatePref("search", next);
  const setCategory = (next: string) => updatePref("category", next);
  const setDifficulty = (next: DifficultyFilter) =>
    updatePref("difficulty", next);
  const setStatus = (next: StatusFilter) => updatePref("status", next);
  const setSortKey = (next: SortKey) => updatePref("sortKey", next);
  const setSkip = (next: number | ((current: number) => number)) =>
    updatePref("skip", next);
  const [debouncedSearch, setDebouncedSearch] = useState(prefs.search);
  const { category, difficulty, status, sortKey, skip, search } = prefs;
  const [pageData, setPageData] = useState<LeetCodeProblemPage | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [daily, setDaily] = useState<LeetCodeDailyChallenge | null>(null);
  const [checkinBusy, setCheckinBusy] = useState(false);
  const [checkinMessage, setCheckinMessage] = useState<string | null>(null);
  const [jumpValue, setJumpValue] = useState("");
  const listRef = useRef<HTMLDivElement | null>(null);

  const connected = leetcodeAccount.connected;
  const overview = leetcodeSync.overview;
  const hotBySlug = useMemo(
    () => new Map(hot200Problems.map((problem) => [problem.slug, problem])),
    [],
  );

  useEffect(() => {
    const next = search.trim();
    if (next === debouncedSearch) return;
    const timer = window.setTimeout(() => {
      setDebouncedSearch(next);
      setSkip(0);
    }, 280);
    return () => window.clearTimeout(timer);
  }, [debouncedSearch, search]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    const sort = SORT_OPTIONS.find((item) => item.key === sortKey);
    void fetchLeetCodeProblems({
      skip,
      limit: PAGE_SIZE,
      categorySlug: category,
      searchKeyword: debouncedSearch || undefined,
      difficulty: difficulty || undefined,
      status: status || undefined,
      sortField: sort?.sortField ?? "FRONTEND_ID",
      sortOrder: sort?.sortOrder ?? "ASCENDING",
    })
      .then((payload) => {
        if (cancelled) return;
        setPageData(payload);
        if (payload.total > 0 && skip >= payload.total && skip > 0) {
          setSkip(0);
        }
      })
      .catch((reason: unknown) => {
        if (!cancelled) setError(describeError(reason));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [
    category,
    connected,
    debouncedSearch,
    difficulty,
    retryTick,
    skip,
    sortKey,
    status,
  ]);

  useEffect(() => {
    let cancelled = false;
    void fetchDailyChallenge()
      .then((payload) => {
        if (!cancelled) setDaily(payload);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [connected]);

  useEffect(() => {
    listRef.current?.scrollTo({ top: 0 });
  }, [skip, category, difficulty, debouncedSearch, sortKey, status]);

  async function handleCheckIn() {
    if (!connected) {
      onOpenSettings();
      return;
    }
    if (checkinBusy || overview?.checkedInToday) return;
    setCheckinBusy(true);
    setCheckinMessage(null);
    try {
      await dailyCheckIn();
      await leetcodeSync.refresh();
    } catch (reason) {
      setCheckinMessage(describeError(reason));
    } finally {
      setCheckinBusy(false);
    }
  }

  function openProblem(problem: LeetCodeProblem) {
    onOpenProblem({
      slug: problem.slug,
      title: problem.title,
      difficulty: problem.difficulty,
      paidOnly: problem.paidOnly,
      questionNumber: problem.frontendId,
      isFavorite: problem.isFavorite,
      source: "list",
    });
  }

  function effectiveStatus(
    problem: LeetCodeProblem,
  ): LeetCodeProgressStatus {
    if (!connected) return "new";
    if (leetcodeSync.solved.has(problem.slug)) return "solved";
    if (leetcodeSync.attempted.has(problem.slug)) return "attempted";
    return problem.status;
  }

  const total = pageData?.total ?? 0;
  const pageCount = Math.max(1, Math.ceil(total / PAGE_SIZE));
  const currentPage = Math.min(
    pageCount,
    Math.floor(skip / PAGE_SIZE) + 1,
  );
  const rangeStart = total === 0 ? 0 : skip + 1;
  const rangeEnd = Math.min(skip + PAGE_SIZE, total);

  function changeFilter(apply: () => void) {
    apply();
    setSkip(0);
  }

  function jumpToPage(event: React.FormEvent) {
    event.preventDefault();
    const parsed = Number.parseInt(jumpValue, 10);
    if (!Number.isFinite(parsed)) return;
    const targetPage = Math.min(pageCount, Math.max(1, parsed));
    setSkip((targetPage - 1) * PAGE_SIZE);
    setJumpValue("");
  }

  return (
    <main className="page leetcode-page">
      <header className="lc-list-head">
        <div className="lc-list-title">
          <span className="eyebrow">LeetCode CN · 全量题库</span>
          <h1>LeetCode 题库</h1>
        </div>

        {daily && (
          <button
            className="lc-daily"
            type="button"
            onClick={() =>
              onOpenProblem({
                slug: daily.slug,
                title: daily.title,
                difficulty: daily.difficulty,
                paidOnly: daily.paidOnly,
                questionNumber: daily.frontendId,
                isFavorite: daily.isFavorite,
                source: "daily",
              })
            }
            title={`每日一题 · ${daily.date} · ${daily.titleEn}`}
          >
            <span className="lc-daily-kicker">
              <Icon name="flame" size={12} />
              每日一题 · {daily.date.slice(5)}
            </span>
            <span className="lc-daily-title">
              <strong>{daily.title}</strong>
              <i
                className={`difficulty-badge ${daily.difficulty.toLowerCase()}`}
              >
                {daily.difficulty}
              </i>
            </span>
          </button>
        )}

        {connected ? (
          <div className="lc-overview">
            <div className="lc-overview-stats">
              <div
                title={
                  overview?.beatsPercentage != null
                    ? `LeetCode 已通过 ${overview.solvedTotal} 题，总击败 ${overview.beatsPercentage.toFixed(1)}%`
                    : "LeetCode 已通过题目总数"
                }
              >
                <strong>{overview ? overview.solvedTotal : "—"}</strong>
                <span>已解</span>
              </div>
              <div className="is-easy" title="简单题已通过">
                <strong>{overview ? overview.easy : "—"}</strong>
                <span>简单</span>
              </div>
              <div className="is-medium" title="中等题已通过">
                <strong>{overview ? overview.medium : "—"}</strong>
                <span>中等</span>
              </div>
              <div className="is-hard" title="困难题已通过">
                <strong>{overview ? overview.hard : "—"}</strong>
                <span>困难</span>
              </div>
              <div
                title={`连续 ${overview?.streak ?? 0} 天，累计活跃 ${overview?.totalActiveDays ?? 0} 天`}
              >
                <strong>{overview ? `${overview.streak}天` : "—"}</strong>
                <span>连胜</span>
              </div>
            </div>
            {leetcodeSync.error ? (
              <button
                className="lc-sync-error"
                type="button"
                title={leetcodeSync.error}
                onClick={() => void leetcodeSync.refresh()}
              >
                同步失败 · 重试
              </button>
            ) : (
              <button
                className={`lc-checkin ${
                  overview?.checkedInToday ? "is-done" : ""
                }`}
                type="button"
                disabled={checkinBusy}
                onClick={() => void handleCheckIn()}
                title={checkinMessage ?? "在 LeetCode 完成每日打卡"}
              >
                <Icon
                  name={overview?.checkedInToday ? "check" : "calendar"}
                  size={13}
                />
                {checkinBusy
                  ? "打卡中..."
                  : overview?.checkedInToday
                    ? "已打卡"
                    : "每日打卡"}
              </button>
            )}
          </div>
        ) : (
          <div className="lc-guest">
            <span>未登录可浏览全部题面 · 登录后同步进度与提交</span>
            <button type="button" onClick={onOpenSettings}>
              登录 LeetCode
            </button>
          </div>
        )}
      </header>

      <section className="panel lc-browser">
        <header className="lc-toolbar">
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
              aria-label="搜索 LeetCode 题库"
            />
          </div>
          <select
            value={category}
            onChange={(event) =>
              changeFilter(() => setCategory(event.target.value))
            }
            aria-label="题目分类"
            title="题目分类"
          >
            {CATEGORY_OPTIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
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
            <option value="Easy">简单</option>
            <option value="Medium">中等</option>
            <option value="Hard">困难</option>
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
            <option value="TO_DO">未做</option>
            <option value="ATTEMPTED">尝试过</option>
            <option value="SOLVED">已通过</option>
          </select>
          <select
            value={sortKey}
            onChange={(event) =>
              changeFilter(() => setSortKey(event.target.value as SortKey))
            }
            aria-label="题目排序"
            title="题目排序"
          >
            {SORT_OPTIONS.map((item) => (
              <option key={item.key} value={item.key}>
                {item.label}
              </option>
            ))}
          </select>
        </header>

        <div className="lc-result-meta">
          <div className="lc-result-summary">
            {loading && <span className="account-spinner" aria-hidden="true" />}
            <span>
              共 <strong>{total || (loading ? "…" : 0)}</strong> 题
            </span>
            {total > 0 && (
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
          <div className="lc-pager">
            <button
              type="button"
              disabled={skip === 0 || loading}
              onClick={() =>
                setSkip((current) => Math.max(0, current - PAGE_SIZE))
              }
            >
              上一页
            </button>
            <span className="lc-page-indicator" title={`每页 ${PAGE_SIZE} 题`}>
              {currentPage} / {pageCount}
            </span>
            <button
              type="button"
              disabled={!pageData?.hasMore || loading}
              onClick={() => setSkip((current) => current + PAGE_SIZE)}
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
        </div>

        <div className="lc-list" ref={listRef}>
          {!pageData && loading && (
            <div className="lc-list-state">
              <span className="account-spinner" />
              正在连接 LeetCode 题库...
            </div>
          )}
          {!pageData && !loading && error && (
            <div className="lc-list-state is-error">
              <strong>题库加载失败</strong>
              <p>{error}</p>
              <button
                type="button"
                onClick={() => setRetryTick((current) => current + 1)}
              >
                重新加载
              </button>
            </div>
          )}
          {pageData?.problems.map((problem) => {
            const currentStatus = effectiveStatus(problem);
            const hot = hotBySlug.get(problem.slug);
            return (
              <button
                key={problem.slug}
                type="button"
                className={`lc-row is-${currentStatus}`}
                onClick={() => openProblem(problem)}
              >
                <span className="lc-row-id">{problem.frontendId}</span>
                <span className="lc-row-main">
                  <span className="lc-row-title">
                    <strong>{problem.title}</strong>
                    {problem.paidOnly && (
                      <span
                        className="paid-only"
                        title="LeetCode 会员题，仅标记，不读取付费内容"
                      >
                        会员
                      </span>
                    )}
                    {hot && (
                      <span
                        className="lc-hot-chip"
                        title={`Hot 200 第 ${hot.rank} 题 · ${hot.stage}阶段 · ${hot.tags.join("、")}`}
                      >
                        Hot 200 #{hot.rank}
                      </span>
                    )}
                  </span>
                  <span className="lc-row-tags">
                    {problem.tags.slice(0, 3).map((tag) => (
                      <span key={tag}>{tag}</span>
                    ))}
                    {!problem.tags.length && <span>LeetCode 公开题</span>}
                  </span>
                </span>
                <span
                  className="lc-row-rate"
                  title={
                    problem.acRate != null
                      ? `平台通过率 ${problem.acRate.toFixed(1)}%`
                      : "暂无通过率"
                  }
                >
                  {problem.acRate != null
                    ? `${problem.acRate.toFixed(1)}%`
                    : "—"}
                </span>
                <span
                  className={`difficulty-badge ${problem.difficulty.toLowerCase()}`}
                >
                  {problem.difficulty}
                </span>
                <span className={`lc-row-status is-${currentStatus}`}>
                  {statusLabelFor(currentStatus, connected)}
                </span>
                <span className="lc-row-open" aria-hidden="true">
                  <Icon name="chevron" size={14} />
                </span>
              </button>
            );
          })}
          {pageData && !pageData.problems.length && !loading && (
            <div className="lc-list-state">
              <div>
                <Icon name="library" size={22} />
              </div>
              <strong>没有符合条件的题目</strong>
              <p>换一个关键词、难度或状态，或者切回全部题目。</p>
              <button
                type="button"
                onClick={() => {
                  changeFilter(() => {
                    setSearch("");
                    setDebouncedSearch("");
                    setCategory("all-code-essentials");
                    setDifficulty("");
                    setStatus("");
                    setSortKey("default");
                  });
                }}
              >
                清空全部筛选
              </button>
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
