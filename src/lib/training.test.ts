import assert from "node:assert/strict";
import test from "node:test";
import { topics } from "../data/topics";
import type { AppSnapshot, TopicProgress } from "../types";
import { runJavaFiles } from "../../server/java-runner";
import { buildJavaSources, evaluateJudgeOutput } from "./java-judge";
import {
  DAY_MS,
  MINUTE_MS,
  createTopicProgress,
  getNextReviewAt,
  getReadiness,
  getRecommendation,
  getTodayPlan,
} from "./training";

function snapshot(overrides: Partial<AppSnapshot> = {}): AppSnapshot {
  return {
    submissions: [],
    notes: {},
    studies: {},
    videos: {},
    failedReviewIds: [],
    totalFocusSeconds: 0,
    streakDays: 0,
    progress: {},
    sessions: [],
    profile: {
      targetDays: 14,
      dailyMinutes: 45,
      level: "improve",
      focusPatterns: ["hash"],
      createdAt: 1,
    },
    ...overrides,
  };
}

function progress(overrides: Partial<TopicProgress> = {}): TopicProgress {
  return { ...createTopicProgress(), ...overrides };
}

test("200 道题都带有可执行的 Java 判题配置与非空本地用例", () => {
  assert.equal(topics.length, 200);
  for (const topic of topics) {
    assert.ok(topic.judge, topic.id);
    assert.ok((topic.tests?.length ?? 0) >= 1, topic.id);
    assert.match(topic.canonicalSolution, /class /, topic.id);
    assert.equal(topic.functionName.length > 0, true, topic.id);
  }
});

for (const topicId of [
  "two-sum",
  "lru-cache",
  "binary-search",
  "serialize-and-deserialize-binary-tree",
  "course-schedule",
]) {
  test(`${topicId} 的 Java 标准答案通过全部本地用例`, async () => {
    const topic = topics.find((item) => item.id === topicId);
    assert.ok(topic?.judge && topic.tests?.length, topicId);
    const sources = buildJavaSources({
      className: topic.judge.className,
      judge: topic.judge,
      code: topic.canonicalSolution,
      tests: topic.tests,
    });
    const run = await runJavaFiles({
      files: sources.files,
      mainClass: sources.mainClass,
      stdin: sources.stdin,
    });
    assert.equal(run.ok, true, run.stderr || run.stdout);
    const result = evaluateJudgeOutput({
      tests: topic.tests,
      compare: topic.compare,
      stdout: run.stdout,
      stderr: run.stderr,
      durationMs: run.durationMs,
    });
    assert.equal(result.passed, true, result.output);
    assert.equal(result.passedCount, result.totalCount);
  });
}

test("间隔复习按自评安排 10 分钟到 7 天", () => {
  const now = 1_000_000;
  assert.equal(getNextReviewAt("again", now), now + 10 * MINUTE_MS);
  assert.equal(getNextReviewAt("hard", now), now + DAY_MS);
  assert.equal(getNextReviewAt("good", now), now + 3 * DAY_MS);
  assert.equal(getNextReviewAt("easy", now), now + 7 * DAY_MS);
});

test("全新用户就绪度为 0，全部掌握后达到 100", () => {
  assert.equal(getReadiness(snapshot(), topics).score, 0);

  const mastered = Object.fromEntries(
    topics.map((topic) => [
      topic.id,
      progress({
        status: "mastered",
        attempts: 2,
        passes: 2,
        oralReady: true,
      }),
    ]),
  );
  assert.equal(getReadiness(snapshot({ progress: mastered }), topics).score, 100);
});

test("到期复习优先于新题推荐", () => {
  const now = Date.now();
  const recommendation = getRecommendation(
    snapshot({
      progress: {
        "maximum-subarray": progress({
          status: "learning",
          nextReviewAt: now - 1,
        }),
      },
    }),
    topics,
    now,
  );
  assert.equal(recommendation.topic.id, "maximum-subarray");
  assert.equal(recommendation.kind, "review");
});

test("一次通过且能独立讲清的训练会完成今日三项任务", () => {
  const now = Date.now();
  const plan = getTodayPlan(
    snapshot({
      sessions: [
        {
          id: "session-1",
          topicId: "two-sum",
          kind: "review",
          passed: true,
          durationSeconds: 300,
          rating: "good",
          completedAt: now,
        },
      ],
    }),
    topics,
    now,
  );
  assert.deepEqual(
    plan.map((task) => task.done),
    [true, true, true],
  );
});

test("LeetCode 每日一题会替换今日路线的刷题与复盘任务", () => {
  const now = Date.now();
  const daily = {
    date: "2026-12-22",
    userStatus: "TO_DO",
    slug: "minimum-deletions-for-at-most-k-distinct-characters",
    frontendId: "3545",
    title: "不同字符数量最多为 K 时的最少删除数",
    titleEn: "Minimum Deletions for At Most K Distinct Characters",
    difficulty: "Medium" as const,
    paidOnly: false,
    tags: ["贪心", "哈希表", "字符串"],
    status: "new" as const,
    isFavorite: false,
  };
  const plan = getTodayPlan(snapshot(), topics, now, daily);

  assert.deepEqual(
    plan.map((task) => task.targetView),
    ["patterns", "daily", "daily"],
  );
  assert.match(plan[1].title, /LeetCode 每日一题.*不同字符数量最多为 K 时的最少删除数/);
  assert.equal(plan[1].minutes, 25);
  assert.equal(plan[1].done, false);
  assert.match(plan[2].title, /复盘每日一题.*不同字符数量最多为 K/);
  assert.equal(plan[2].done, false);

  const reviewedPlan = getTodayPlan(
    snapshot({
      notes: {
        "leetcode:minimum-deletions-for-at-most-k-distinct-characters": [
          {
            id: "note-1",
            topicId: "leetcode:minimum-deletions-for-at-most-k-distinct-characters",
            kind: "ai",
            title: "每日一题题解",
            content: "题解正文",
            diagrams: [],
            createdAt: now,
          },
        ],
      },
    }),
    topics,
    now,
    { ...daily, status: "solved" },
  );
  assert.equal(reviewedPlan[1].done, true);
  assert.equal(reviewedPlan[1].actionLabel, "再次练习");
  assert.equal(reviewedPlan[2].done, true);
});
