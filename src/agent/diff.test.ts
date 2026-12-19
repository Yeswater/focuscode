import assert from "node:assert/strict";
import { test } from "node:test";
import { buildAgentDiff, diffStats } from "./diff";

test("diff keeps unchanged lines and marks additions and removals", () => {
  const diff = buildAgentDiff(
    "class A {\n  int value = 1;\n}\n",
    "class A {\n  int value = 2;\n  int extra = 3;\n}\n",
  );
  assert.deepEqual(diffStats(diff), { added: 2, removed: 1 });
  assert.ok(diff.some((line) => line.kind === "add" && line.text.includes("extra")));
  assert.ok(diff.some((line) => line.kind === "remove" && line.text.includes("value = 1")));
});
