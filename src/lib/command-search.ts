import type { IconName } from "../components/Icon";
import type { Hot200Problem } from "../data/hot200";
import type { PatternGuide } from "../data/patterns";
import { viewRegistry } from "./navigation";
import {
  canonicalProblemIdForTopic,
  normalizeProblemId,
} from "./problem-identity";
import type {
  AppSnapshot,
  AppView,
  Difficulty,
  LeetCodeTarget,
  Topic,
} from "../types";

export type CommandAction =
  | { type: "navigate"; view: AppView }
  | { type: "practice-topic"; topicId: string }
  | { type: "open-pattern"; patternId: string }
  | { type: "open-leetcode"; target: LeetCodeTarget }
  | { type: "open-settings" }
  | { type: "open-shortcuts" }
  | { type: "new-agent" }
  | { type: "toggle-sidebar" };

export type CommandGroup = "recent" | "page" | "action" | "topic" | "pattern";

export type CommandEntry = {
  id: string;
  group: CommandGroup;
  title: string;
  subtitle?: string;
  keywords: string[];
  number?: number;
  badge?: string;
  badgeTone?: "easy" | "medium" | "hard";
  statusLabel?: string;
  icon?: IconName;
  monogram?: string;
  accent?: string;
  soft?: string;
  action: CommandAction;
};

export type CommandSearchSection = {
  id: CommandGroup;
  label: string;
  items: CommandEntry[];
  total: number;
};

export type CommandSearchOptions = {
  limitPerGroup?: number;
};

export const commandGroupLabels: Record<CommandGroup, string> = {
  recent: "最近练习",
  page: "页面",
  action: "操作",
  topic: "题目",
  pattern: "题型速查",
};

const groupOrder: CommandGroup[] = [
  "recent",
  "page",
  "action",
  "topic",
  "pattern",
];

const emptyQueryGroups: CommandGroup[] = ["recent", "page", "action"];

const difficultyLabels: Record<Difficulty, string> = {
  Easy: "简单",
  Medium: "中等",
  Hard: "困难",
};

const difficultyTones: Record<Difficulty, "easy" | "medium" | "hard"> = {
  Easy: "easy",
  Medium: "medium",
  Hard: "hard",
};

const pageEntries: CommandEntry[] = viewRegistry.map((item) => ({
  id: `page:${item.view}`,
  group: "page",
  title: item.label,
  subtitle: item.subtitle,
  keywords: item.keywords,
  icon: item.icon,
  action: { type: "navigate", view: item.view },
}));

const actionEntries: CommandEntry[] = [
  {
    id: "action:new-agent",
    group: "action",
    title: "新建 Agent 页面",
    subtitle: "在新标签页打开一个空白 Agent 对话",
    keywords: ["new agent", "新建", "新对话", "agent", "cmd n", "⌘n"],
    icon: "spark",
    action: { type: "new-agent" },
  },
  {
    id: "action:settings",
    group: "action",
    title: "打开设置",
    subtitle: "调整备考目标、重点题型与账号登录",
    keywords: ["settings", "设置", "账号", "登录", "目标", "偏好"],
    icon: "settings",
    action: { type: "open-settings" },
  },
  {
    id: "action:shortcuts",
    group: "action",
    title: "查看快捷键",
    subtitle: "查看全部键盘快捷键与操作说明",
    keywords: ["keyboard", "shortcuts", "快捷键", "键盘"],
    icon: "keyboard",
    action: { type: "open-shortcuts" },
  },
  {
    id: "action:sidebar",
    group: "action",
    title: "收起 / 展开侧边栏",
    subtitle: "切换左侧导航栏的显示状态",
    keywords: ["sidebar", "侧边栏", "导航", "收起", "展开"],
    icon: "panel",
    action: { type: "toggle-sidebar" },
  },
];

function uniqueParts(parts: Array<string | undefined | null>) {
  const result: string[] = [];
  for (const part of parts) {
    const value = part?.trim();
    if (!value || result.includes(value)) continue;
    result.push(value);
  }
  return result;
}

function topicStatusLabel(
  snapshot: Pick<AppSnapshot, "progress"> | undefined,
  topic: Topic,
) {
  const progress =
    snapshot?.progress[canonicalProblemIdForTopic(topic)] ??
    snapshot?.progress[topic.id];
  if (!progress) return undefined;
  if (progress.status === "mastered") return "已掌握";
  if (progress.status === "learning" || progress.status === "reviewing") {
    return "在练";
  }
  return undefined;
}

function hotTopicSubtitle(topic: Topic, hot: Hot200Problem | undefined) {
  const parts = uniqueParts([
    hot?.titleEn,
    topic.pattern,
    ...topic.tags.slice(0, 3),
  ]);
  return parts.join(" · ");
}

function topicKeywords(
  topic: Topic,
  hot: Hot200Problem | undefined,
  note: string | undefined,
) {
  return uniqueParts([
    topic.title,
    hot?.titleEn,
    topic.slug,
    topic.pattern,
    topic.patternId,
    ...topic.tags,
    ...(hot?.tags ?? []),
    topic.questionNumber ? `#${topic.questionNumber}` : undefined,
    topic.questionNumber ? `lc${topic.questionNumber}` : undefined,
    difficultyLabels[topic.difficulty],
    topic.difficulty,
    topic.brief?.insight,
    note,
  ]);
}

function buildTopicEntry(
  topic: Topic,
  hot: Hot200Problem | undefined,
  snapshot: Pick<AppSnapshot, "progress" | "notes"> | undefined,
): CommandEntry {
  const note = snapshot?.notes[canonicalProblemIdForTopic(topic)]
    ?.map((item) => item.content)
    .join(" ")
    .trim() || undefined;
  const action: CommandAction =
    hot && !hot.localTopicId
      ? {
          type: "open-leetcode",
          target: {
            slug: hot.slug,
            title: hot.title,
            difficulty: hot.difficulty,
            paidOnly: hot.paidOnly,
            questionNumber: String(hot.questionNumber),
            source: "hot200",
          },
        }
      : { type: "practice-topic", topicId: topic.id };
  return {
    id: `topic:${topic.id}`,
    group: "topic",
    title: topic.title,
    subtitle: hotTopicSubtitle(topic, hot),
    keywords: topicKeywords(topic, hot, note),
    number: topic.questionNumber,
    badge: difficultyLabels[topic.difficulty],
    badgeTone: difficultyTones[topic.difficulty],
    statusLabel: topicStatusLabel(snapshot, topic),
    action,
  };
}

function recentTopicIds(
  snapshot: Pick<AppSnapshot, "progress" | "sessions"> | undefined,
) {
  if (!snapshot) return [];
  const timestamps = new Map<string, number>();
  const record = (topicId: string | undefined, at: number | null | undefined) => {
    if (!topicId || !at) return;
    const key = normalizeProblemId(topicId);
    timestamps.set(key, Math.max(timestamps.get(key) ?? 0, at));
  };
  for (const session of snapshot.sessions ?? []) {
    if (session.topicId) record(session.topicId, session.completedAt);
  }
  for (const [topicId, progress] of Object.entries(snapshot.progress ?? {})) {
    record(topicId, progress.lastPracticedAt ?? progress.lastPassedAt);
  }
  return [...timestamps.entries()]
    .sort((left, right) => right[1] - left[1])
    .map(([topicId]) => topicId);
}

export function buildCommandEntries(input: {
  topics: Topic[];
  hot200: Hot200Problem[];
  patterns: PatternGuide[];
  snapshot?: Pick<AppSnapshot, "progress" | "sessions" | "notes">;
}): CommandEntry[] {
  const { topics, hot200, patterns, snapshot } = input;
  const hotBySlug = new Map(hot200.map((problem) => [problem.slug, problem]));
  const topicById = new Map(topics.map((topic) => [topic.id, topic]));
  const topicByCanonicalId = new Map(
    topics.map((topic) => [canonicalProblemIdForTopic(topic), topic]),
  );
  const hotByTopicId = new Map(
    hot200
      .filter((problem) => problem.localTopicId)
      .map((problem) => [problem.localTopicId as string, problem]),
  );

  const recentEntries: CommandEntry[] = [];
  for (const topicId of recentTopicIds(snapshot)) {
    if (recentEntries.length >= 5) break;
    const topic = topicByCanonicalId.get(topicId) ?? topicById.get(topicId);
    if (!topic) continue;
    const hot = hotByTopicId.get(topic.id) ?? hotBySlug.get(topic.slug ?? "");
    recentEntries.push({
      id: `recent:${topic.id}`,
      group: "recent",
      title: topic.title,
      subtitle: hotTopicSubtitle(topic, hot),
      keywords: topicKeywords(
        topic,
        hot,
        snapshot?.notes[canonicalProblemIdForTopic(topic)]
          ?.map((item) => item.content)
          .join(" "),
      ),
      number: topic.questionNumber,
      badge: difficultyLabels[topic.difficulty],
      badgeTone: difficultyTones[topic.difficulty],
      statusLabel: topicStatusLabel(snapshot, topic),
      icon: "clock",
      action: { type: "practice-topic", topicId: topic.id },
    });
  }

  const topicEntries = topics.map((topic) =>
    buildTopicEntry(
      topic,
      hotByTopicId.get(topic.id) ?? hotBySlug.get(topic.slug ?? ""),
      snapshot,
    ),
  );

  const patternEntries: CommandEntry[] = patterns.map((pattern) => ({
    id: `pattern:${pattern.id}`,
    group: "pattern",
    title: pattern.name,
    subtitle: uniqueParts([pattern.english, pattern.summary]).join(" · "),
    keywords: uniqueParts([
      pattern.name,
      pattern.english,
      pattern.summary,
      ...pattern.signals,
      pattern.complexity,
    ]),
    monogram: pattern.monogram,
    accent: pattern.accent,
    soft: pattern.soft,
    action: { type: "open-pattern", patternId: pattern.id },
  }));

  return [
    ...recentEntries,
    ...pageEntries,
    ...actionEntries,
    ...topicEntries,
    ...patternEntries,
  ];
}

function isSubsequence(needle: string, haystack: string) {
  let cursor = 0;
  for (let index = 0; index < haystack.length && cursor < needle.length; index++) {
    if (haystack[index] === needle[cursor]) cursor++;
  }
  return cursor === needle.length;
}

function scoreToken(
  entry: CommandEntry,
  title: string,
  subtitle: string,
  keywords: string[],
  token: string,
) {
  const numeric = /^#?(\d+)$/.exec(token);
  if (numeric && entry.number !== undefined) {
    if (entry.number === Number(numeric[1])) return 1000;
    if (String(entry.number).startsWith(numeric[1])) return 480;
  }

  if (title === token) return 1000;
  if (title.startsWith(token)) return 800;
  if (title.includes(token)) return 620;
  if (numeric) {
    // 纯数字也可能是页面标题的一部分（例如 “Hot 200”）
    if (subtitle.includes(token)) return 430;
    return 0;
  }
  if (subtitle.includes(token)) return 430;

  let keywordScore = 0;
  for (const keyword of keywords) {
    if (keyword === token) return 400;
    if (keyword.startsWith(token)) keywordScore = Math.max(keywordScore, 350);
    else if (keyword.includes(token)) keywordScore = Math.max(keywordScore, 300);
  }
  if (keywordScore > 0) return keywordScore;

  if (token.length >= 2 && isSubsequence(token, title)) return 190;
  return 0;
}

function scoreEntry(entry: CommandEntry, query: string, tokens: string[]) {
  const title = entry.title.toLowerCase();
  const subtitle = (entry.subtitle ?? "").toLowerCase();
  const keywords = entry.keywords.map((keyword) => keyword.toLowerCase());
  let total = 0;
  for (const token of tokens) {
    const tokenScore = scoreToken(entry, title, subtitle, keywords, token);
    if (tokenScore <= 0) return 0;
    total += tokenScore;
  }
  if (title === query) total += 600;
  else if (title.startsWith(query)) total += 220;
  else if (title.includes(query)) total += 80;
  return total;
}

export function searchCommands(
  entries: CommandEntry[],
  rawQuery: string,
  options: CommandSearchOptions = {},
): CommandSearchSection[] {
  const limitPerGroup = options.limitPerGroup ?? 10;
  const query = rawQuery.trim().toLowerCase().replace(/\s+/g, " ");
  const byGroup = new Map<CommandGroup, Array<{ entry: CommandEntry; index: number }>>();
  entries.forEach((entry, index) => {
    const bucket = byGroup.get(entry.group) ?? [];
    bucket.push({ entry, index });
    byGroup.set(entry.group, bucket);
  });

  if (!query) {
    const sections: CommandSearchSection[] = [];
    for (const group of emptyQueryGroups) {
      const bucket = byGroup.get(group) ?? [];
      if (!bucket.length) continue;
      const limit = group === "recent" ? 5 : bucket.length;
      sections.push({
        id: group,
        label: commandGroupLabels[group],
        items: bucket.slice(0, limit).map((item) => item.entry),
        total: bucket.length,
      });
    }
    return sections;
  }

  const tokens = query.split(" ");
  const sections: Array<CommandSearchSection & { bestScore: number }> = [];
  for (const group of groupOrder) {
    if (group === "recent") continue;
    const bucket = byGroup.get(group) ?? [];
    const matches = bucket
      .map(({ entry, index }) => ({
        entry,
        index,
        score: scoreEntry(entry, query, tokens),
      }))
      .filter((item) => item.score > 0)
      .sort((left, right) => right.score - left.score || left.index - right.index);
    if (!matches.length) continue;
    sections.push({
      id: group,
      label: commandGroupLabels[group],
      items: matches.slice(0, limitPerGroup).map((item) => item.entry),
      total: matches.length,
      bestScore: matches[0].score,
    });
  }

  return sections
    .sort(
      (left, right) =>
        right.bestScore - left.bestScore ||
        groupOrder.indexOf(left.id) - groupOrder.indexOf(right.id),
    )
    .map(({ bestScore: _bestScore, ...section }) => section);
}
