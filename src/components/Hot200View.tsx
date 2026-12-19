import { useEffect, useMemo, useState } from "react";
import {
  hot200Problems,
  hot200StageMeta,
  type Hot200Problem,
  type Hot200Stage,
} from "../data/hot200";
import type { LeetCodeAccount } from "../lib/leetcode-account";
import {
  collectArchivedSolutionNotes,
  solutionNoteStorageKeys,
} from "../lib/solution-notes";
import type { LeetCodeSyncState } from "../lib/use-leetcode-sync";
import type {
  AppSnapshot,
  Difficulty,
  Hot200Status,
  LeetCodeTarget,
  Topic,
} from "../types";
import { CodexSelect } from "./CodexSelect";
import { Icon } from "./Icon";
import { LinkedSolutionButton } from "./LinkedSolutionButton";
import { SolutionNotesModal } from "./SolutionNotesModal";

type Hot200ViewProps = {
  snapshot: AppSnapshot;
  topics: Topic[];
  leetcodeAccount: LeetCodeAccount;
  leetcodeSync: Pick<LeetCodeSyncState, "solved" | "attempted">;
  onPractice: (topicId: string) => void;
  onOpenLeetCode: (target: LeetCodeTarget) => void;
  onSetStatus: (questionNumber: number, status: Hot200Status) => void;
  onDeleteArchivedNote?: (topicId: string, noteId: string) => void;
};

type StageFilter = "全部" | Hot200Stage;
type DifficultyFilter = "全部" | Difficulty;
type StatusFilter = "all" | Hot200Status | "lc-solved";

const PAGE_SIZE = 30;

const statusLabels: Record<Hot200Status, string> = {
  todo: "未开始",
  doing: "在练",
  done: "已通过",
};

const difficultyOptions = [
  { value: "全部", label: "全部难度" },
  { value: "Easy", label: "简单" },
  { value: "Medium", label: "中等" },
  { value: "Hard", label: "困难" },
];

const statusOptions = (Object.keys(statusLabels) as Hot200Status[]).map(
  (value) => ({ value, label: statusLabels[value] }),
);

function solutionNoteKeysForProblem(problem: Hot200Problem) {
  return solutionNoteStorageKeys({
    topicId: problem.localTopicId,
    leetcodeSlug: problem.slug,
  });
}

export function Hot200View({
  snapshot,
  topics,
  leetcodeAccount,
  leetcodeSync,
  onPractice,
  onOpenLeetCode,
  onSetStatus,
  onDeleteArchivedNote,
}: Hot200ViewProps) {
  const [stage, setStage] = useState<StageFilter>("全部");
  const [difficulty, setDifficulty] = useState<DifficultyFilter>("全部");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [solutionTarget, setSolutionTarget] = useState<{
    title: string;
    keys: string[];
  } | null>(null);

  const localTopics = useMemo(
    () =>
      new Map(
        topics.map((topic) => [topic.id, topic] as const),
      ),
    [topics],
  );

  function resolveStatus(problem: Hot200Problem): Hot200Status {
    const explicit = snapshot.hot200Progress[String(problem.questionNumber)];
    if (explicit) return explicit;
    if (!problem.localTopicId) return "todo";
    const progress = snapshot.progress[problem.localTopicId];
    if (!progress) return "todo";
    if (progress.status === "mastered") return "done";
    if (progress.status === "learning" || progress.status === "reviewing") {
      return "doing";
    }
    return "todo";
  }

  const statusCounts = useMemo(() => {
    const counts: Record<Hot200Status, number> = {
      todo: 0,
      doing: 0,
      done: 0,
    };
    for (const problem of hot200Problems) {
      const explicit = snapshot.hot200Progress[String(problem.questionNumber)];
      if (explicit) {
        counts[explicit]++;
        continue;
      }
      const localProgress = problem.localTopicId
        ? snapshot.progress[problem.localTopicId]
        : undefined;
      if (localProgress?.status === "mastered") counts.done++;
      else if (
        localProgress?.status === "learning" ||
        localProgress?.status === "reviewing"
      ) {
        counts.doing++;
      } else {
        counts.todo++;
      }
    }
    return counts;
  }, [snapshot.hot200Progress, snapshot.progress]);

  const stageCounts = useMemo(
    () =>
      Object.fromEntries(
        hot200StageMeta.map((item) => [
          item.name,
          hot200Problems.filter((problem) => problem.stage === item.name).length,
        ]),
      ) as Record<Hot200Stage, number>,
    [],
  );

  const linkedSolutionCount = useMemo(
    () =>
      hot200Problems.reduce(
        (count, problem) =>
          count +
          (collectArchivedSolutionNotes(
            snapshot.archivedNotes,
            solutionNoteKeysForProblem(problem),
          ).length > 0
            ? 1
            : 0),
        0,
      ),
    [snapshot.archivedNotes],
  );

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    return hot200Problems.filter((problem) => {
      if (stage !== "全部" && problem.stage !== stage) return false;
      if (difficulty !== "全部" && problem.difficulty !== difficulty) {
        return false;
      }
      if (status === "lc-solved") {
        if (!leetcodeSync.solved.has(problem.slug)) return false;
      } else if (status !== "all" && resolveStatus(problem) !== status) {
        return false;
      }
      if (!keyword) return true;
      return [
        String(problem.questionNumber),
        problem.title,
        problem.titleEn,
        problem.slug,
        ...problem.tags,
      ]
        .join(" ")
        .toLowerCase()
        .includes(keyword);
    });
  }, [
    difficulty,
    leetcodeSync.solved,
    query,
    snapshot.hot200Progress,
    snapshot.progress,
    stage,
    status,
  ]);

  const pageCount = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const safePage = Math.min(page, pageCount - 1);
  const pageItems = filtered.slice(
    safePage * PAGE_SIZE,
    safePage * PAGE_SIZE + PAGE_SIZE,
  );

  useEffect(() => {
    setPage(0);
  }, [difficulty, query, stage, status]);

  const completedPercent = Math.round(
    (statusCounts.done / hot200Problems.length) * 100,
  );

  return (
    <main className="page hot200-page">
      <div className="page-top-zone hot200-top-zone">
      <header className="page-heading hot200-heading">
        <div>
          <span className="eyebrow">LeetCode Hot 200 · 本地 Java 手撕</span>
          <h1>Hot 200 题单</h1>
        </div>
        <div className="hot200-heading-progress">
          <strong>{completedPercent}%</strong>
          <span>
            已完成 {statusCounts.done} / {hot200Problems.length}
          </span>
          <i>
            <b style={{ width: `${completedPercent}%` }} />
          </i>
        </div>
      </header>

      <section className="hot200-stage-panel panel">
        <div className="hot200-stage-tabs">
          <button
            type="button"
            className={stage === "全部" ? "is-active" : ""}
            onClick={() => setStage("全部")}
          >
            <span>全部</span>
            <strong>200</strong>
          </button>
          {hot200StageMeta.map((item, index) => (
            <button
              type="button"
              key={item.name}
              className={stage === item.name ? "is-active" : ""}
              onClick={() => setStage(item.name)}
            >
              <span>0{index + 1} · {item.name}</span>
              <strong>{stageCounts[item.name]}</strong>
            </button>
          ))}
        </div>
      </section>

        <header className="hot200-toolbar hot200-filterbar">
          <div className="search-box hot200-search">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 5 5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索题号、中文名、英文名或标签"
              aria-label="搜索 Hot 200"
            />
          </div>
          <CodexSelect
            className="hot200-difficulty-select"
            value={difficulty}
            options={difficultyOptions}
            onChange={(next) => setDifficulty(next as DifficultyFilter)}
            ariaLabel="按难度筛选"
          />
          <div className="hot200-status-filter" aria-label="按状态筛选">
            {(["all", "todo", "doing", "done"] as const).map((item) => (
              <button
                type="button"
                key={item}
                className={status === item ? "is-active" : ""}
                onClick={() => setStatus(item)}
              >
                {item === "all" ? "全部" : statusLabels[item]}
              </button>
            ))}
            {leetcodeAccount.connected && (
              <button
                type="button"
                className={status === "lc-solved" ? "is-active" : ""}
                onClick={() => setStatus("lc-solved")}
                title="只看 LeetCode 平台已通过的题目"
              >
                平台已过
              </button>
            )}
          </div>
        </header>
      </div>

      <div className="hot200-layout">
        <section className="hot200-browser panel">
          <div className="hot200-result-meta">
            <span>
              找到 <strong>{filtered.length}</strong> 道题
              {stage !== "全部" && ` · ${stage}阶段`}
            </span>
            <span>
              第 {safePage + 1} / {pageCount} 页
            </span>
            <span>
              已关联题解 <strong>{linkedSolutionCount}</strong> 道
            </span>
          </div>

          <div className="hot200-list">
            {pageItems.map((problem) => {
              const currentStatus = resolveStatus(problem);
              const localTopic = problem.localTopicId
                ? localTopics.get(problem.localTopicId)
                : undefined;
              const noteKeys = solutionNoteKeysForProblem(problem);
              const linkedNotes = collectArchivedSolutionNotes(
                snapshot.archivedNotes,
                noteKeys,
              );
              const solvedOnLeetCode = leetcodeSync.solved.has(problem.slug);
              const attemptedOnLeetCode =
                !solvedOnLeetCode &&
                leetcodeSync.attempted.has(problem.slug);
              return (
                <article
                  key={`${problem.rank}-${problem.questionNumber}`}
                  className={`hot200-row is-${currentStatus}`}
                >
                  <span className="hot200-number">
                    #{problem.questionNumber}
                  </span>
                  <div className="hot200-problem-copy">
                    <div>
                      <strong>{problem.title}</strong>
                      {problem.paidOnly && (
                        <span className="paid-only">会员题 · 本地自建题面与用例</span>
                      )}
                      <LinkedSolutionButton
                        count={linkedNotes.length}
                        onClick={() =>
                          setSolutionTarget({
                            title: problem.title,
                            keys: noteKeys,
                          })
                        }
                      />
                    </div>
                    {leetcodeAccount.connected && solvedOnLeetCode && (
                      <span
                        className="hot200-lc-chip is-solved"
                        title="已在 LeetCode 平台通过"
                      >
                        LC 已过
                      </span>
                    )}
                    {leetcodeAccount.connected && attemptedOnLeetCode && (
                      <span
                        className="hot200-lc-chip is-attempted"
                        title="已在 LeetCode 平台尝试过"
                      >
                        LC 尝试
                      </span>
                    )}
                    <div className="hot200-tags">
                      {problem.tags.slice(0, 3).map((tag) => (
                        <span key={tag}>{tag}</span>
                      ))}
                    </div>
                  </div>
                  <span className={`difficulty-badge ${problem.difficulty.toLowerCase()}`}>
                    {problem.difficulty}
                  </span>
                  <span className="hot200-stage-label">{problem.stage}</span>
                  <div className={`hot200-status is-${currentStatus}`}>
                    <CodexSelect
                      compact
                      value={currentStatus}
                      options={statusOptions}
                      onChange={(next) =>
                        onSetStatus(
                          problem.questionNumber,
                          next as Hot200Status,
                        )
                      }
                      ariaLabel={`${problem.title} 学习状态`}
                    />
                  </div>
                  <div className="hot200-row-actions">
                    {localTopic && (
                      <button
                        className="button primary-button"
                        type="button"
                        onClick={() => onPractice(localTopic.id)}
                      >
                        本地手撕
                      </button>
                    )}
                    <button
                      className={`button ${
                        localTopic ? "secondary-button" : "primary-button"
                      } hot200-lc-open`}
                      type="button"
                      onClick={() =>
                        onOpenLeetCode({
                          slug: problem.slug,
                          title: problem.title,
                          difficulty: problem.difficulty,
                          paidOnly: problem.paidOnly,
                          questionNumber: String(problem.questionNumber),
                          source: "hot200",
                        })
                      }
                      title="在 FocusCode 内打开 LeetCode 工作区"
                    >
                      LeetCode 刷题
                    </button>
                  </div>
                </article>
              );
            })}
            {!pageItems.length && (
              <div className="hot200-empty">
                <div><Icon name="hot200" size={24} /></div>
                <strong>当前筛选下没有题目</strong>
                <p>换一个难度、阶段或状态，或者清空搜索关键词。</p>
                <button
                  type="button"
                  onClick={() => {
                    setQuery("");
                    setDifficulty("全部");
                    setStatus("all");
                    setStage("全部");
                  }}
                >
                  清空全部筛选
                </button>
              </div>
            )}
          </div>

          {filtered.length > PAGE_SIZE && (
            <footer className="hot200-pagination">
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setPage((current) => Math.max(0, current - 1))}
              >
                上一页
              </button>
              <div>
                {Array.from({ length: pageCount }, (_, index) => (
                  <button
                    type="button"
                    key={index}
                    className={safePage === index ? "is-active" : ""}
                    onClick={() => setPage(index)}
                  >
                    {index + 1}
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={safePage >= pageCount - 1}
                onClick={() =>
                  setPage((current) => Math.min(pageCount - 1, current + 1))
                }
              >
                下一页
              </button>
            </footer>
          )}
        </section>
      </div>
      {solutionTarget && (
        <SolutionNotesModal
          topic={{ title: solutionTarget.title }}
          notes={collectArchivedSolutionNotes(
            snapshot.archivedNotes,
            solutionTarget.keys,
          )}
          onDelete={
            onDeleteArchivedNote
              ? (note) => onDeleteArchivedNote(note.topicId, note.id)
              : undefined
          }
          onClose={() => setSolutionTarget(null)}
        />
      )}
    </main>
  );
}
