import assert from "node:assert/strict";
import test from "node:test";
import { patterns } from "../data/patterns";
import { topics } from "../data/topics";
import type { ArchivedSolutionNote } from "../types";
import {
  collectPatternAiSolutions,
  countPatternAiSolutions,
} from "./pattern-solutions";

function note(
  id: string,
  topicId: string,
  kind: ArchivedSolutionNote["kind"],
  createdAt: number,
): ArchivedSolutionNote {
  return {
    id,
    topicId,
    kind,
    title: `笔记 ${id}`,
    content: "内容",
    diagrams: [],
    createdAt,
  };
}

test("pattern solutions follow canonical problem identity and exclude reflections", () => {
  const hash = patterns.find((pattern) => pattern.id === "hash");
  assert.ok(hash);
  const archivedNotes: Record<string, ArchivedSolutionNote[]> = {
    "leetcode:two-sum": [
      note("ai-canonical", "leetcode:two-sum", "ai", 100),
      note("reflection", "leetcode:two-sum", "reflection", 200),
    ],
    "two-sum": [
      note("ai-legacy", "two-sum", "solution", 150),
      note("ai-canonical", "two-sum", "ai", 100),
    ],
    "leetcode:valid-parentheses": [
      note("other-problem", "leetcode:valid-parentheses", "ai", 300),
    ],
  };

  const groups = collectPatternAiSolutions(hash, topics, archivedNotes);
  assert.equal(groups.length, 1);
  assert.equal(groups[0].topic.id, "two-sum");
  assert.deepEqual(
    groups[0].notes.map((item) => item.id),
    ["ai-legacy", "ai-canonical"],
  );
  assert.equal(
    countPatternAiSolutions(hash, topics, archivedNotes),
    2,
  );
});

test("pattern solutions return an empty state when no AI notes exist", () => {
  const binarySearch = patterns.find(
    (pattern) => pattern.id === "binary-search",
  );
  assert.ok(binarySearch);
  const groups = collectPatternAiSolutions(binarySearch, topics, {
    "leetcode:two-sum": [note("unrelated", "leetcode:two-sum", "ai", 1)],
  });
  assert.equal(groups.length, 1);
  assert.equal(groups[0].topic.id, "binary-search");
  assert.deepEqual(groups[0].notes, []);
  assert.equal(
    countPatternAiSolutions(binarySearch, topics, {}),
    0,
  );
});
