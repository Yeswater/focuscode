import type { PatternGuide } from "../data/patterns";
import type { ArchivedSolutionNote, Topic } from "../types";
import {
  collectAiSolutionNotes,
  solutionNoteStorageKeys,
} from "./solution-notes";

export type PatternTopicSolutions = {
  topic: Topic;
  notes: ArchivedSolutionNote[];
};

export function solutionKeysForTopic(topic: Pick<Topic, "id" | "slug">) {
  const slug = topic.slug ?? topic.id;
  return solutionNoteStorageKeys({
    topicId: topic.id,
    leetcodeSlug: slug,
  });
}

export function relatedPatternTopics(
  pattern: Pick<PatternGuide, "topicIds">,
  topics: Topic[],
) {
  const byId = new Map(topics.map((topic) => [topic.id, topic] as const));
  return pattern.topicIds.flatMap((topicId) => {
    const topic = byId.get(topicId);
    return topic ? [topic] : [];
  });
}

export function collectPatternAiSolutions(
  pattern: Pick<PatternGuide, "topicIds">,
  topics: Topic[],
  archivedNotes: Record<string, ArchivedSolutionNote[]>,
): PatternTopicSolutions[] {
  return relatedPatternTopics(pattern, topics).map((topic) => ({
    topic,
    notes: collectAiSolutionNotes(
      archivedNotes,
      solutionKeysForTopic(topic),
    ),
  }));
}

export function countPatternAiSolutions(
  pattern: Pick<PatternGuide, "topicIds">,
  topics: Topic[],
  archivedNotes: Record<string, ArchivedSolutionNote[]>,
) {
  return collectPatternAiSolutions(pattern, topics, archivedNotes).reduce(
    (total, item) => total + item.notes.length,
    0,
  );
}
