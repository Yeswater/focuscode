import assert from "node:assert/strict";
import test from "node:test";
import type { AgentSession } from "../agent/types";
import { topics } from "../data/topics";
import {
  extractGeneratedSolution,
  htmlToPlainText,
  solutionGenerationContextFromLeetCode,
  solutionGenerationContextFromNowCoder,
  solutionGenerationContextFromTopic,
} from "./solution-generator";

test("local topic context keeps canonical id, code and reference", () => {
  const topic = topics.find((item) => item.id === "two-sum") ?? topics[0];
  const context = solutionGenerationContextFromTopic(
    topic,
    "class Solution {}",
  );
  assert.equal(context.topicId, `leetcode:${topic.slug ?? topic.id}`);
  assert.equal(context.title, topic.title);
  assert.equal(context.prompt, topic.prompt);
  assert.equal(context.code, "class Solution {}");
  assert.equal(context.reference?.solution, topic.canonicalSolution);
  assert.ok(
    (context.reference?.approach ?? "").includes(topic.approachTitle),
  );
});

test("remote problem contexts keep ids and readable statements", () => {
  const leetcode = solutionGenerationContextFromLeetCode({
    slug: "two-sum",
    title: "Two Sum",
    prompt: "Given an array of integers.",
    hints: ["Use a hash map."],
    starterCode: "class Solution {}",
    difficulty: "Easy",
    tags: ["Array", "Hash Table"],
  });
  assert.equal(leetcode.topicId, "leetcode:two-sum");
  assert.match(leetcode.prompt, /1\. Use a hash map\./);

  const nowcoder = solutionGenerationContextFromNowCoder({
    uuid: "abc-123",
    title: "牛客题",
    statementHtml: "<p>给定数组&nbsp;a</p><ul><li>返回&amp;结果</li></ul>",
    samples: [
      { index: "1", input: "1 2", output: "3", note: "样例说明" },
    ],
  });
  assert.equal(nowcoder.topicId, "nowcoder:abc-123");
  assert.match(nowcoder.prompt, /给定数组 a/);
  assert.match(nowcoder.prompt, /返回&结果/);
  assert.match(nowcoder.prompt, /输入：1 2/);
  assert.match(nowcoder.prompt, /输出：3/);
  assert.equal(
    htmlToPlainText("<p>a &lt; b &amp;&amp; c&nbsp;d</p>"),
    "a < b && c d",
  );
});

function sessionWith(events: AgentSession["events"]): AgentSession {
  return {
    schemaVersion: 1,
    id: "session_12345678",
    title: "测试会话",
    mode: "coach",
    scope: {
      kind: "topic",
      topicId: "leetcode:two-sum",
      topicTitle: "两数之和",
    },
    model: "test-model",
    createdAt: 1,
    updatedAt: 1,
    events,
    proposals: [],
  };
}

test("extractGeneratedSolution returns the final answer and diagrams", () => {
  const session = sessionWith([
    { type: "user", id: "u1", at: 1, content: "生成题解" },
    {
      type: "assistant",
      id: "a1",
      at: 2,
      content: "",
      model: "test-model",
      toolCalls: [
        { id: "c1", name: "draw_diagram", arguments: "{}" },
      ],
    },
    {
      type: "tool",
      id: "t1",
      at: 3,
      callId: "c1",
      name: "draw_diagram",
      content: "ok",
      isError: false,
    },
    {
      type: "diagram",
      id: "d1",
      at: 4,
      callId: "c1",
      title: "步骤",
      xml: "<mxfile/>",
    },
    {
      type: "assistant",
      id: "a2",
      at: 5,
      content: "## 思路\n\n使用哈希表。",
      model: "test-model",
    },
    { type: "turn", id: "turn1", at: 6, status: "completed" },
  ]);
  const extracted = extractGeneratedSolution(session, "两数之和");
  assert.equal(extracted.title, "两数之和 · AI 题解");
  assert.match(extracted.content, /哈希表/);
  assert.deepEqual(extracted.diagrams, [
    { title: "步骤", xml: "<mxfile/>" },
  ]);
  assert.equal(extracted.sessionId, "session_12345678");
});

test("extractGeneratedSolution rejects failed or incomplete turns", () => {
  assert.throws(
    () =>
      extractGeneratedSolution(
        sessionWith([
          {
            type: "turn",
            id: "turn1",
            at: 1,
            status: "failed",
            error: "模型出错",
          },
        ]),
        "题",
      ),
    /模型出错/,
  );
  assert.throws(
    () =>
      extractGeneratedSolution(
        sessionWith([
          { type: "user", id: "u1", at: 1, content: "x" },
          { type: "turn", id: "turn1", at: 2, status: "completed" },
        ]),
        "题",
      ),
    /没有返回可保存的题解内容/,
  );
});
