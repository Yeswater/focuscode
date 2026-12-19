import { topicById, topics } from "../data/localProblems";
import type { Topic } from "../types";

const topicBySlug = new Map(
  topics.map((topic) => [topic.slug ?? topic.id, topic] as const),
);

const canonicalIdByTopicId = new Map(
  topics.map((topic) => [
    topic.id,
    leetcodeProblemId(topic.slug ?? topic.id),
  ] as const),
);

const topicIdByCanonicalId = new Map(
  topics.map((topic) => [
    leetcodeProblemId(topic.slug ?? topic.id),
    topic.id,
  ] as const),
);

export function leetcodeProblemId(slug: string) {
  return `leetcode:${slug.trim()}`;
}

export function nowcoderProblemId(uuid: string) {
  return `nowcoder:${uuid.trim()}`;
}

export function canonicalProblemIdForTopic(
  topic: Pick<Topic, "id" | "slug">,
) {
  return leetcodeProblemId(topic.slug ?? topic.id);
}

export function canonicalProblemIdForTopicId(topicId: string) {
  return canonicalIdByTopicId.get(topicId) ?? normalizeProblemId(topicId);
}

export function normalizeProblemId(problemId: string) {
  const value = problemId.trim();
  if (!value) return value;
  if (value.startsWith("leetcode:") || value.startsWith("nowcoder:")) {
    return value;
  }
  if (value.startsWith("remote:")) {
    return leetcodeProblemId(value.slice("remote:".length));
  }
  const byTopicId = canonicalIdByTopicId.get(value);
  if (byTopicId) return byTopicId;
  const topic = topicBySlug.get(value);
  if (topic) return leetcodeProblemId(topic.slug ?? topic.id);
  return value;
}

export function leetcodeSlugFromProblemId(problemId: string) {
  const normalized = normalizeProblemId(problemId);
  return normalized.startsWith("leetcode:")
    ? normalized.slice("leetcode:".length)
    : null;
}

export function nowcoderUuidFromProblemId(problemId: string) {
  const normalized = normalizeProblemId(problemId);
  return normalized.startsWith("nowcoder:")
    ? normalized.slice("nowcoder:".length)
    : null;
}

export function localTopicForProblemId(problemId: string): Topic | undefined {
  const normalized = normalizeProblemId(problemId);
  const topicId = topicIdByCanonicalId.get(normalized);
  if (topicId) return topicById.get(topicId);
  const slug = leetcodeSlugFromProblemId(normalized);
  return slug ? topicBySlug.get(slug) : undefined;
}

export function isKnownLocalProblem(problemId: string) {
  return Boolean(localTopicForProblemId(problemId));
}
