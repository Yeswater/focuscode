import type {
  AppSnapshot,
  Confidence,
  LearningStatus,
  Topic,
  TopicProgress,
  TrainingSession,
} from "../types";
import {
  canonicalProblemIdForTopic,
  leetcodeProblemId,
  normalizeProblemId,
} from "./problem-identity";
import type { LeetCodeDailyChallenge } from "./leetcode-client";

export const MINUTE_MS = 60 * 1000;
export const DAY_MS = 24 * 60 * MINUTE_MS;

const masteryByStatus: Record<LearningStatus, number> = {
  new: 0,
  learning: 35,
  reviewing: 72,
  mastered: 100,
};

export function createTopicProgress(): TopicProgress {
  return {
    status: "new",
    attempts: 0,
    passes: 0,
    lastPracticedAt: null,
    lastPassedAt: null,
    nextReviewAt: null,
    confidence: null,
    oralReady: false,
  };
}

export function getTopicProgress(
  snapshot: Pick<AppSnapshot, "progress">,
  topicOrId: string | Pick<Topic, "id" | "slug">,
): TopicProgress {
  if (typeof topicOrId === "string") {
    return (
      snapshot.progress[normalizeProblemId(topicOrId)] ??
      snapshot.progress[topicOrId] ??
      createTopicProgress()
    );
  }
  return (
    snapshot.progress[canonicalProblemIdForTopic(topicOrId)] ??
    snapshot.progress[topicOrId.id] ??
    snapshot.progress[`leetcode:${topicOrId.slug ?? topicOrId.id}`] ??
    createTopicProgress()
  );
}

export function startOfDay(timestamp: number) {
  const date = new Date(timestamp);
  date.setHours(0, 0, 0, 0);
  return date.getTime();
}

export function isSameDay(left: number, right: number) {
  return startOfDay(left) === startOfDay(right);
}

export function daysUntil(timestamp: number, now = Date.now()) {
  return Math.max(0, Math.ceil((timestamp - now) / DAY_MS));
}

export function getNextReviewAt(rating: Confidence, now = Date.now()) {
  const delays: Record<Confidence, number> = {
    again: 10 * MINUTE_MS,
    hard: DAY_MS,
    good: 3 * DAY_MS,
    easy: 7 * DAY_MS,
  };
  return now + delays[rating];
}

export function getReviewLabel(rating: Confidence) {
  return {
    again: "10 分钟后再练",
    hard: "明天复习",
    good: "3 天后复习",
    easy: "7 天后复习",
  }[rating];
}

export function getDueTopics(
  snapshot: AppSnapshot,
  topicList: Topic[],
  now = Date.now(),
) {
  return topicList
    .filter((topic) => {
      const progress = getTopicProgress(snapshot, topic);
      return (
        progress.status !== "new" &&
        progress.nextReviewAt !== null &&
        progress.nextReviewAt <= now
      );
    })
    .sort((left, right) => {
      const leftTime = getTopicProgress(snapshot, left).nextReviewAt ?? 0;
      const rightTime = getTopicProgress(snapshot, right).nextReviewAt ?? 0;
      return leftTime - rightTime;
    });
}

export type Recommendation = {
  topic: Topic;
  reason: string;
  kind: "focused" | "review";
  estimateMinutes: number;
};

export function getRecommendation(
  snapshot: AppSnapshot,
  topicList: Topic[],
  now = Date.now(),
): Recommendation {
  const due = getDueTopics(snapshot, topicList, now);
  if (due.length) {
    const topic = due[0];
    return {
      topic,
      reason: "到期的间隔复习优先，先把它从短期记忆变成长期记忆。",
      kind: "review",
      estimateMinutes: Math.min(15, topic.timeLimitMinutes),
    };
  }

  const focusPatterns = snapshot.profile.focusPatterns;
  const focusedNew = topicList.find((topic) => {
    const progress = getTopicProgress(snapshot, topic);
    return progress.status === "new" && focusPatterns.includes(topic.patternId);
  });
  if (focusedNew) {
    return {
      topic: focusedNew,
      reason: "它属于你选择的重点题型，而且还没开始练习。",
      kind: "focused",
      estimateMinutes: focusedNew.timeLimitMinutes,
    };
  }

  const weak = topicList
    .filter((topic) => {
      const status = getTopicProgress(snapshot, topic).status;
      return status === "learning" || status === "reviewing";
    })
    .sort(
      (left, right) =>
        masteryByStatus[getTopicProgress(snapshot, left).status] -
        masteryByStatus[getTopicProgress(snapshot, right).status],
    )[0];
  if (weak) {
    return {
      topic: weak,
      reason: "上次还需要提示，现在重做一次，目标是独立写出并讲清楚。",
      kind: "focused",
      estimateMinutes: weak.timeLimitMinutes,
    };
  }

  const unsolved = topicList.find(
    (topic) => getTopicProgress(snapshot, topic).status === "new",
  );
  if (unsolved) {
    return {
      topic: unsolved,
      reason: "按高频核心题顺序推进，先覆盖最常见的识别信号与模板。",
      kind: "focused",
      estimateMinutes: unsolved.timeLimitMinutes,
    };
  }

  const leastRecent = [...topicList].sort((left, right) => {
    const leftTime = getTopicProgress(snapshot, left).lastPracticedAt ?? 0;
    const rightTime = getTopicProgress(snapshot, right).lastPracticedAt ?? 0;
    return leftTime - rightTime;
  })[0];
  return {
    topic: leastRecent,
    reason: "核心题已经覆盖，挑最久没碰的一题保持手感。",
    kind: "review",
    estimateMinutes: Math.min(15, leastRecent.timeLimitMinutes),
  };
}

export type Readiness = {
  score: number;
  label: string;
  summary: string;
  breakdown: Array<{
    key: "mastery" | "coverage" | "accuracy" | "interview";
    label: string;
    value: number;
    hint: string;
  }>;
};

export function getReadiness(
  snapshot: AppSnapshot,
  topicList: Topic[],
): Readiness {
  const total = Math.max(1, topicList.length);
  const progressList = topicList.map((topic) =>
    getTopicProgress(snapshot, topic),
  );
  const mastery =
    progressList.reduce(
      (sum, progress) => sum + masteryByStatus[progress.status],
      0,
    ) / total;
  const attempted = progressList.filter((progress) => progress.attempts > 0);
  const coverage = (attempted.length / total) * 100;
  const accuracy = attempted.length
    ? (attempted.filter((progress) => progress.passes > 0).length /
        attempted.length) *
      100
    : 0;
  const interview =
    (progressList.filter((progress) => progress.oralReady).length / total) *
    100;
  const score = Math.round(
    mastery * 0.5 + coverage * 0.2 + accuracy * 0.15 + interview * 0.15,
  );

  let label = "刚刚起步";
  let summary = "先完成一次限时训练，系统会开始校准你的薄弱点。";
  if (score >= 25) {
    label = "基础搭建中";
    summary = "高频模板正在成形，优先把“看懂”推进到“独立写出”。";
  }
  if (score >= 50) {
    label = "渐入佳境";
    summary = "已经具备基本手感，下一步重点练口述和边界自测。";
  }
  if (score >= 75) {
    label = "接近面试";
    summary = "大部分核心题型已掌握，用模拟面试打磨时间分配。";
  }
  if (score >= 90) {
    label = "状态在线";
    summary = "保持短时复习，把注意力放在表达清晰和稳定复现。";
  }

  return {
    score,
    label,
    summary,
    breakdown: [
      {
        key: "mastery",
        label: "题型掌握",
        value: Math.round(mastery),
        hint: "由练习后的自评和间隔复习状态决定",
      },
      {
        key: "coverage",
        label: "核心覆盖",
        value: Math.round(coverage),
        hint: "至少运行过一次的题型占比",
      },
      {
        key: "accuracy",
        label: "独立通过",
        value: Math.round(accuracy),
        hint: "练过的题中至少通过过一次的比例",
      },
      {
        key: "interview",
        label: "口述准备",
        value: Math.round(interview),
        hint: "复盘时确认能讲清思路的题目占比",
      },
    ],
  };
}

export type PlanTask = {
  key: "review" | "solve" | "explain";
  index: number;
  title: string;
  description: string;
  minutes: number;
  done: boolean;
  actionLabel: string;
  targetView: "practice" | "patterns" | "daily";
  topicId?: string;
  sessionKind?: "focused" | "review";
  startStep?: "understand" | "explain" | "code";
};

const dailyMinutesByDifficulty: Record<
  LeetCodeDailyChallenge["difficulty"],
  number
> = {
  Easy: 15,
  Medium: 25,
  Hard: 35,
};

const dailyDifficultyLabels: Record<
  LeetCodeDailyChallenge["difficulty"],
  string
> = {
  Easy: "简单",
  Medium: "中等",
  Hard: "困难",
};

export function getTodaySessions(snapshot: AppSnapshot, now = Date.now()) {
  return snapshot.sessions.filter((session) =>
    isSameDay(session.completedAt, now),
  );
}

export function getTodayPlan(
  snapshot: AppSnapshot,
  topicList: Topic[],
  now = Date.now(),
  daily?: LeetCodeDailyChallenge | null,
): PlanTask[] {
  const due = getDueTopics(snapshot, topicList, now);
  const recommendation = getRecommendation(snapshot, topicList, now);
  const todaySessions = getTodaySessions(snapshot, now);
  const reviewTopic = due[0] ?? recommendation.topic;
  const explainTopic =
    topicList.find(
      (topic) => getTopicProgress(snapshot, topic).status === "mastered",
    ) ??
    recommendation.topic;
  const reviewedToday = todaySessions.some(
    (session) => session.kind === "review",
  );
  const solvedToday = todaySessions.some((session) => session.passed);
  const explainedToday = todaySessions.some(
    (session) => session.rating === "good" || session.rating === "easy",
  );
  const dailyId = daily ? leetcodeProblemId(daily.slug) : null;
  const dailySolved = daily?.status === "solved";
  const dailyReviewed = Boolean(
    dailyId && (snapshot.notes[dailyId]?.length ?? 0) > 0,
  );
  const dailyTags = daily?.tags.slice(0, 3).join(" · ");

  return [
    {
      key: "review",
      index: 1,
      title: due.length ? `回炉「${reviewTopic.title}」` : "速查一个易混题型",
      description: due.length
        ? "先遮住答案讲思路，再补全最容易错的边界。"
        : "今天没有到期复习，用 3 分钟快速扫一遍识别信号和模板。",
      minutes: due.length ? 10 : 3,
      done: reviewedToday,
      actionLabel: due.length ? "开始回炉" : "打开速查",
      targetView: due.length ? "practice" : "patterns",
      topicId: due.length ? reviewTopic.id : undefined,
      sessionKind: due.length ? "review" : undefined,
      startStep: "understand",
    },
    ...(daily
      ? [
          {
            key: "solve" as const,
            index: 2,
            title: `拿下 LeetCode 每日一题「${daily.title}」`,
            description: `${dailyDifficultyLabels[daily.difficulty]}${dailyTags ? ` · ${dailyTags}` : ""}。先独立完成，再运行样例检查边界。`,
            minutes: dailyMinutesByDifficulty[daily.difficulty],
            done: dailySolved,
            actionLabel: dailySolved ? "再次练习" : "开始每日一题",
            targetView: "daily" as const,
            startStep: "understand" as const,
          },
          {
            key: "explain" as const,
            index: 3,
            title: `复盘每日一题「${daily.title}」`,
            description:
              "生成或整理一份题解，按“思路 → 复杂度 → 易错点”讲清 60 秒。",
            minutes: 8,
            done: dailyReviewed,
            actionLabel: dailyReviewed ? "继续完善" : "整理题解",
            targetView: "daily" as const,
            startStep: "explain" as const,
          },
        ]
      : [
          {
            key: "solve" as const,
            index: 2,
            title: `限时手撕「${recommendation.topic.title}」`,
            description: `${recommendation.topic.pattern} · ${recommendation.topic.timeLimitMinutes} 分钟。先独立写，再运行边界用例。`,
            minutes: recommendation.estimateMinutes,
            done: solvedToday,
            actionLabel: "进入手撕",
            targetView: "practice" as const,
            topicId: recommendation.topic.id,
            sessionKind: recommendation.kind,
            startStep: "understand" as const,
          },
          {
            key: "explain" as const,
            index: 3,
            title: `用面试官听懂的话讲清「${explainTopic.title}」`,
            description: "按“暴力解 → 优化关键 → 复杂度”说 60 秒，然后自评。",
            minutes: 8,
            done: explainedToday,
            actionLabel: "开始口述",
            targetView: "practice" as const,
            topicId: explainTopic.id,
            sessionKind: "review" as const,
            startStep: "explain" as const,
          },
        ]),
  ];
}

export function getTodayFocusSeconds(snapshot: AppSnapshot, now = Date.now()) {
  return getTodaySessions(snapshot, now).reduce(
    (sum, session) => sum + session.durationSeconds,
    0,
  );
}

export function getStreak(
  snapshot: Pick<AppSnapshot, "sessions">,
  now = Date.now(),
) {
  const activeDays = new Set(
    snapshot.sessions.map((session) => startOfDay(session.completedAt)),
  );
  if (!activeDays.size) return 0;
  let cursor = startOfDay(now);
  if (!activeDays.has(cursor)) cursor -= DAY_MS;
  let streak = 0;
  while (activeDays.has(cursor)) {
    streak++;
    cursor -= DAY_MS;
  }
  return streak;
}

export function getWeeklyActivity(snapshot: AppSnapshot, now = Date.now()) {
  const labels = ["日", "一", "二", "三", "四", "五", "六"];
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  return Array.from({ length: 7 }, (_, index) => {
    const date = new Date(today);
    date.setDate(today.getDate() - (6 - index));
    const dayStart = date.getTime();
    const dayEnd = dayStart + DAY_MS;
    const seconds = snapshot.sessions
      .filter(
        (session) =>
          session.completedAt >= dayStart && session.completedAt < dayEnd,
      )
      .reduce((sum, session) => sum + session.durationSeconds, 0);
    return {
      label: labels[date.getDay()],
      date: `${date.getMonth() + 1}/${date.getDate()}`,
      minutes: Math.round(seconds / 60),
      isToday: index === 6,
    };
  });
}

export function getMistakePatterns(
  snapshot: AppSnapshot,
  topicList: Topic[],
): string[] {
  const counts = new Map<string, number>();
  for (const session of snapshot.sessions) {
    if (session.passed && (session.rating === "good" || session.rating === "easy")) {
      continue;
    }
    const topic = topicList.find(
      (item) =>
        canonicalProblemIdForTopic(item) === session.topicId ||
        item.id === session.topicId,
    );
    if (topic) counts.set(topic.pattern, (counts.get(topic.pattern) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort((left, right) => right[1] - left[1])
    .slice(0, 3)
    .map(([pattern]) => pattern);
}

export function getLocalSolvedCount(
  snapshot: Pick<AppSnapshot, "progress">,
  topicList: Topic[],
) {
  return topicList.filter((topic) => {
    const progress = getTopicProgress(snapshot, topic);
    return progress.passes > 0 || progress.status === "mastered";
  }).length;
}

export function createTrainingSession(input: {
  topicId: string;
  kind: TrainingSession["kind"];
  passed: boolean;
  durationSeconds: number;
  rating: Confidence;
}): TrainingSession {
  return {
    ...input,
    id: crypto.randomUUID(),
    completedAt: Date.now(),
  };
}
