import type { LeetCodeDailyChallenge } from "../lib/leetcode-client";
import type {
  AppSnapshot,
  LeetCodeTarget,
  Topic,
} from "../types";
import type { PlanTask, Readiness, Recommendation } from "../lib/training";
import { getTodayFocusSeconds } from "../lib/training";
import { Icon } from "./Icon";

type HomeViewProps = {
  snapshot: AppSnapshot;
  readiness: Readiness;
  recommendation: Recommendation;
  plan: PlanTask[];
  dueTopics: Topic[];
  solvedCount: number;
  daily: LeetCodeDailyChallenge | null;
  onOpenDailyProblem: (target: LeetCodeTarget) => void;
  onStartTopic: (
    topicId: string,
    kind: "focused" | "review" | "mock",
    startStep?: "understand" | "explain" | "code",
  ) => void;
  onOpenPatterns: (patternId?: string) => void;
  onOpenGoal: () => void;
};

const levelLabels = {
  foundation: "基础打底",
  improve: "稳定提分",
  sprint: "面试冲刺",
};

function formatMinutes(seconds: number) {
  if (seconds < 60) return "不足 1 分钟";
  return `${Math.round(seconds / 60)} 分钟`;
}

export function HomeView({
  snapshot,
  readiness,
  recommendation,
  plan,
  dueTopics,
  solvedCount,
  daily,
  onOpenDailyProblem,
  onStartTopic,
  onOpenPatterns,
  onOpenGoal,
}: HomeViewProps) {
  const now = new Date();
  const hour = now.getHours();
  const greeting =
    hour < 6 ? "夜深了" : hour < 12 ? "早上好" : hour < 18 ? "下午好" : "晚上好";
  const dateLabel = now.toLocaleDateString("zh-CN", {
    month: "long",
    day: "numeric",
    weekday: "long",
  });
  const todaySeconds = getTodayFocusSeconds(snapshot);
  const dailyTargetSeconds = snapshot.profile.dailyMinutes * 60;
  const dailyPercent = Math.min(
    100,
    Math.round((todaySeconds / dailyTargetSeconds) * 100),
  );
  const doneCount = plan.filter((task) => task.done).length;
  const nextReview = dueTopics[0];
  const dailyTarget: LeetCodeTarget | null = daily
    ? {
        slug: daily.slug,
        title: daily.title,
        difficulty: daily.difficulty,
        paidOnly: daily.paidOnly,
        questionNumber: daily.frontendId,
        isFavorite: daily.isFavorite,
        source: "daily",
      }
    : null;

  return (
    <main className="page home-page">
      <header className="page-heading home-heading">
        <div>
          <span className="eyebrow">
            {dateLabel}
            {snapshot.streakDays > 0 && (
              <span className="streak-inline">
                <Icon name="flame" size={14} />
                连续 {snapshot.streakDays} 天
              </span>
            )}
          </span>
          <h1>
            {greeting}
            {daily
              ? "，今天先拿下 LeetCode 每日一题。"
              : "，先完成今天这一题。"}
          </h1>
          <p className="page-lead">
            目标：{levelLabels[snapshot.profile.level]} · 每日{" "}
            {snapshot.profile.dailyMinutes} 分钟
          </p>
        </div>
        <div className="heading-actions">
          <button
            className="button secondary-button"
            type="button"
            onClick={onOpenGoal}
          >
            <Icon name="target" size={17} />
            目标
          </button>
        </div>
      </header>

      <section className="home-top-grid">
        <article className={`focus-hero ${daily ? "is-daily" : ""}`}>
          {daily ? (
            <>
              <div className="focus-hero-top">
                <span className="light-pill">
                  <Icon name="flame" size={14} />
                  LeetCode 每日一题 · {daily.date.slice(5)}
                </span>
                <span className="hero-frequency">
                  {daily.status === "solved"
                    ? "LeetCode 已通过"
                    : daily.status === "attempted"
                      ? "LeetCode 尝试过"
                      : "今日挑战"}
                </span>
              </div>
              <div className="focus-hero-copy">
                <span className="hero-pattern">
                  {daily.tags.length > 0
                    ? daily.tags.slice(0, 3).join(" · ")
                    : `#${daily.frontendId}`}
                </span>
                <h2>{daily.title}</h2>
                <p>
                  {daily.titleEn && daily.titleEn !== daily.title
                    ? daily.titleEn
                    : "每天一道 LeetCode 每日一题，保持手感，再继续今日训练路线。"}
                </p>
              </div>
              <div className="focus-hero-meta">
                <span>#{daily.frontendId}</span>
                <span>{daily.difficulty}</span>
                {daily.paidOnly && <span>LeetCode 会员题</span>}
              </div>
              <div className="focus-hero-actions">
                <button
                  className="button hero-button"
                  type="button"
                  onClick={() =>
                    dailyTarget && onOpenDailyProblem(dailyTarget)
                  }
                >
                  <Icon name="play" size={16} />
                  {daily.status === "solved" ? "再次练习" : "开始每日一题"}
                </button>
                <button
                  className="text-button hero-link"
                  type="button"
                  onClick={() =>
                    onStartTopic(
                      recommendation.topic.id,
                      recommendation.kind,
                      "understand",
                    )
                  }
                >
                  今日加练：{recommendation.topic.title}
                  <Icon name="arrow" size={15} />
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="focus-hero-top">
                <span className="light-pill">
                  <Icon name="spark" size={14} />
                  今日推荐
                </span>
                <span className="hero-frequency">
                  面频 {recommendation.topic.frequency}
                </span>
              </div>
              <div className="focus-hero-copy">
                <span className="hero-pattern">
                  {recommendation.topic.pattern}
                </span>
                <h2>{recommendation.topic.title}</h2>
                <p>{recommendation.reason}</p>
              </div>
              <div className="focus-hero-meta">
                <span>
                  <Icon name="clock" size={16} />
                  {recommendation.estimateMinutes} 分钟
                </span>
                <span>
                  <Icon name="practice" size={16} />
                  {recommendation.topic.difficulty}
                </span>
              </div>
              <div className="focus-hero-actions">
                <button
                  className="button hero-button"
                  type="button"
                  onClick={() =>
                    onStartTopic(
                      recommendation.topic.id,
                      recommendation.kind,
                      "understand",
                    )
                  }
                >
                  <Icon name="play" size={16} />
                  {recommendation.kind === "review" ? "开始回炉" : "开始手撕"}
                </button>
                <button
                  className="text-button hero-link"
                  type="button"
                  onClick={() =>
                    onOpenPatterns(recommendation.topic.patternId)
                  }
                >
                  查看{recommendation.topic.pattern}模板
                  <Icon name="arrow" size={15} />
                </button>
              </div>
            </>
          )}
        </article>

        <aside className="home-focus-panel panel">
          <header className="home-focus-head">
            <div>
              <span className="eyebrow">今日进度</span>
              <strong>{readiness.label}</strong>
            </div>
          </header>
          <div className="home-focus-stats">
            <div>
              <span>已通过</span>
              <strong>{solvedCount} 题</strong>
            </div>
            <div>
              <span>到期复习</span>
              <strong>{dueTopics.length} 题</strong>
            </div>
          </div>
          {nextReview ? (
            <button
              className="home-review-next"
              type="button"
              onClick={() => onStartTopic(nextReview.id, "review")}
            >
              <span>
                <small>现在复习</small>
                <strong>{nextReview.title}</strong>
              </span>
              <Icon name="arrow" size={16} />
            </button>
          ) : (
            <p className="home-review-empty">暂无到期复习，专注今日题单。</p>
          )}
        </aside>
      </section>

      <article className="today-plan panel">
        <header className="section-heading">
          <div>
            <span className="eyebrow">今日路线</span>
            <h2>按顺序完成这三件事</h2>
          </div>
          <div className="plan-progress">
            <strong>{doneCount}/3</strong>
            <span>已完成</span>
          </div>
        </header>
        <div className="plan-list">
          {plan.map((task) => (
            <div
              className={`plan-row ${task.done ? "is-done" : ""}`}
              key={task.key}
            >
              <div className="plan-index">
                {task.done ? <Icon name="check" size={17} /> : task.index}
              </div>
              <div className="plan-copy">
                <div className="plan-title-line">
                  <h3>{task.title}</h3>
                  <span>{task.minutes} 分钟</span>
                </div>
                <p>{task.description}</p>
              </div>
              <button
                className="plan-action"
                type="button"
                onClick={() => {
                  if (task.targetView === "patterns") {
                    onOpenPatterns();
                  } else if (task.targetView === "daily") {
                    if (dailyTarget) onOpenDailyProblem(dailyTarget);
                  } else if (task.topicId) {
                    onStartTopic(
                      task.topicId,
                      task.sessionKind ?? "focused",
                      task.startStep,
                    );
                  }
                }}
              >
                {task.done ? "再练一次" : task.actionLabel}
                <Icon name="arrow" size={15} />
              </button>
            </div>
          ))}
        </div>
        <div className="daily-focus-bar">
          <div>
            <span>今日专注</span>
            <strong>
              {formatMinutes(todaySeconds)}
              <small> / {snapshot.profile.dailyMinutes} 分钟</small>
            </strong>
          </div>
          <div className="daily-focus-track">
            <span style={{ width: `${dailyPercent}%` }} />
          </div>
          <b>{dailyPercent}%</b>
        </div>
      </article>
    </main>
  );
}
