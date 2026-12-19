import assert from "node:assert/strict";
import test from "node:test";
import { topics } from "../data/topics";
import {
  buildProblemStatement,
  parseJavaSignatures,
} from "./problem-statement";

test("Java 签名解析忽略注释并保留参数名", () => {
  const topic = topics.find((item) => item.id === "reverse-linked-list");
  assert.ok(topic);
  const signatures = parseJavaSignatures(topic.starterCode);
  assert.equal(signatures.length, 1);
  assert.equal(signatures[0].returnType, "ListNode");
  assert.deepEqual(signatures[0].params, [
    { type: "ListNode", name: "head" },
  ]);
  assert.equal(
    signatures[0].text,
    "public ListNode reverseList(ListNode head)",
  );
});

test("普通题题面包含输入输出、签名与带标签示例", () => {
  const topic = topics.find((item) => item.id === "two-sum");
  assert.ok(topic);
  const model = buildProblemStatement(topic);
  assert.equal(model.input, "nums: int[] · target: int");
  assert.equal(model.output, "int[]");
  assert.deepEqual(model.signatures, [
    "public int[] twoSum(int[] nums, int target)",
  ]);
  assert.equal(model.examples[0].input, "nums = [2,7,11,15]，target = 9");
  assert.equal(model.examples[0].output, "[0,1]");
});

test("设计题题面展示类方法与操作序列示例", () => {
  const topic = topics.find((item) => item.id === "min-stack");
  assert.ok(topic);
  const model = buildProblemStatement(topic);
  assert.equal(model.signatures.length, 5);
  assert.match(model.signatures[0], /^public MinStack\(\)$/);
  assert.match(model.examples[0].input, /^operations = /);
  assert.match(model.examples[0].input, /\nargs = /);
  assert.match(model.examples[0].output, /-3/);
});

test("200 道题都生成完整可见的题面模型", () => {
  for (const topic of topics) {
    const model = buildProblemStatement(topic);
    assert.ok(model.prompt.trim().length > 0, topic.id);
    assert.ok(model.input.trim().length > 0, topic.id);
    assert.ok(model.output.trim().length > 0, topic.id);
    assert.ok(model.signatures.length > 0, topic.id);
    assert.ok(model.examples.length > 0, topic.id);
    assert.ok(
      model.examples.every(
        (example) =>
          example.label.length > 0 &&
          example.input.length > 0 &&
          example.output.length > 0,
      ),
      topic.id,
    );
  }
});
