import assert from "node:assert/strict";
import { test } from "node:test";
import { hot200Problems } from "../data/hot200";
import { patterns } from "../data/patterns";
import { topics } from "../data/localProblems";
import type { TopicProgress } from "../types";
import {
  buildCommandEntries,
  searchCommands,
  type CommandEntry,
} from "./command-search";
import { canonicalProblemIdForTopic } from "./problem-identity";

type SnapshotInput = NonNullable<
  Parameters<typeof buildCommandEntries>[0]["snapshot"]
>;

const emptySnapshot: SnapshotInput = {
  progress: {},
  sessions: [],
  notes: {},
};

function build(snapshot: SnapshotInput = emptySnapshot) {
  return buildCommandEntries({
    topics,
    hot200: hot200Problems,
    patterns,
    snapshot,
  });
}

function topicTitles(entries: CommandEntry[], query: string) {
  const section = searchCommands(entries, query).find(
    (item) => item.id === "topic",
  );
  return section?.items.map((item) => item.title) ?? [];
}

function makeProgress(lastPracticedAt: number): TopicProgress {
  return {
    status: "learning",
    attempts: 1,
    passes: 0,
    lastPracticedAt,
    lastPassedAt: null,
    nextReviewAt: null,
    confidence: null,
    oralReady: false,
  };
}

test("空查询展示页面与操作入口，不铺开全部题目", () => {
  const sections = searchCommands(build(), "  ");
  assert.deepEqual(
    sections.map((section) => section.id),
    ["page", "action"],
  );
  assert.ok(sections[0].items.some((item) => item.title === "题库"));
  assert.ok(sections[1].items.some((item) => item.title === "打开设置"));
});

test("题目标题精确匹配排在同名前缀题之前", () => {
  const titles = topicTitles(build(), "两数之和");
  assert.equal(titles[0], "两数之和");
  assert.ok(titles.includes("两数之和 II - 输入有序数组"));
});

test("支持题号与 #题号 搜索", () => {
  assert.equal(topicTitles(build(), "#15")[0], "三数之和");
  assert.equal(topicTitles(build(), "15")[0], "三数之和");
  assert.equal(topicTitles(build(), "1")[0], "两数之和");
});

test("支持英文标题、slug、标签与多关键词组合搜索", () => {
  assert.equal(topicTitles(build(), "two-sum")[0], "两数之和");
  assert.ok(topicTitles(build(), "滑动窗口").includes("无重复字符的最长子串"));
  assert.ok(topicTitles(build(), "哈希 两数").includes("两数之和"));
  assert.ok(topicTitles(build(), "困难 接雨水")[0] === "接雨水");
});

test("题型速查可按名称与识别信号搜索", () => {
  const sections = searchCommands(build(), "滑动窗口");
  const patternSection = sections.find((section) => section.id === "pattern");
  assert.ok(patternSection);
  assert.ok(
    patternSection.items.some((item) => item.title === "滑动窗口"),
  );
  const entry = patternSection.items.find((item) => item.title === "滑动窗口");
  assert.deepEqual(entry?.action, {
    type: "open-pattern",
    patternId: "sliding-window",
  });
});

test("页面与操作可被搜索并返回对应动作", () => {
  const settings = searchCommands(build(), "设置")
    .flatMap((section) => section.items)
    .find((item) => item.id === "action:settings");
  assert.deepEqual(settings?.action, { type: "open-settings" });

  const shortcuts = searchCommands(build(), "快捷键")
    .flatMap((section) => section.items)
    .find((item) => item.id === "action:shortcuts");
  assert.deepEqual(shortcuts?.action, { type: "open-shortcuts" });

  const newAgent = searchCommands(build(), "新建 Agent")
    .flatMap((section) => section.items)
    .find((item) => item.id === "action:new-agent");
  assert.deepEqual(newAgent?.action, { type: "new-agent" });

  const mock = searchCommands(build(), "模拟面试")
    .flatMap((section) => section.items)
    .find((item) => item.id === "page:mock");
  assert.deepEqual(mock?.action, { type: "navigate", view: "mock" });

  const agent = searchCommands(build(), "Agent")
    .flatMap((section) => section.items)
    .find((item) => item.id === "page:agent");
  assert.deepEqual(agent?.action, { type: "navigate", view: "agent" });
});

test("最近练习按时间倒序展示且不出现在带关键词的结果里", () => {
  const snapshot: SnapshotInput = {
    ...emptySnapshot,
    progress: {
      [topics[0].id]: makeProgress(300),
      [topics[1].id]: makeProgress(100),
    },
    sessions: [
      {
        id: "session-1",
        topicId: topics[2].id,
        kind: "focused",
        passed: true,
        durationSeconds: 120,
        rating: "good",
        completedAt: 500,
      },
    ],
  };
  const entries = build(snapshot);
  const sections = searchCommands(entries, "");
  assert.equal(sections[0].id, "recent");
  assert.deepEqual(
    sections[0].items.map((item) => item.title),
    [topics[2].title, topics[0].title, topics[1].title],
  );

  const searched = searchCommands(entries, "两数之和");
  assert.equal(
    searched.some((section) => section.id === "recent"),
    false,
  );
});

test("笔记内容可作为题目搜索线索", () => {
  const snapshot: SnapshotInput = {
    ...emptySnapshot,
    notes: {
      [canonicalProblemIdForTopic(topics[0])]: [
        {
          id: "note-1",
          topicId: canonicalProblemIdForTopic(topics[0]),
          kind: "reflection",
          title: "复盘笔记",
          content: "我的独特笔记关键词：先查再写",
          diagrams: [],
          createdAt: 1,
        },
      ],
    },
  };
  const titles = topicTitles(build(snapshot), "独特笔记");
  assert.deepEqual(titles, ["两数之和"]);
});

test("分组结果按上限截断并保留总数", () => {
  const sections = searchCommands(build(), "数组", { limitPerGroup: 3 });
  const topicSection = sections.find((section) => section.id === "topic");
  assert.ok(topicSection);
  assert.equal(topicSection.items.length, 3);
  assert.ok(topicSection.total > 3);
});
