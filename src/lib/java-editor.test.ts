import assert from "node:assert/strict";
import test from "node:test";
import { getJavaCompletions, JAVA_COMPLETIONS } from "./java-completions";
import { isJavaCodeContext, tokenizeJava } from "./java-highlight";

test("Java 高亮区分注释、字符串、关键字、类型与函数调用", () => {
  const tokens = tokenizeJava(
    '// 说明\npublic int[] twoSum(int[] nums, String text) { return null; }',
  );
  assert.equal(tokens.find((token) => token.type === "comment")?.value, "// 说明");
  assert.equal(tokens.filter((token) => token.type === "keyword").length >= 4, true);
  assert.equal(
    tokens.find((token) => token.type === "function")?.value,
    "twoSum",
  );
  assert.equal(
    tokens.find((token) => token.type === "type")?.value,
    "String",
  );
});

test("Java 高亮不会把字符串内部识别为关键字", () => {
  const tokens = tokenizeJava('String s = "public return";');
  assert.equal(
    tokens.some(
      (token) =>
        token.type === "keyword" &&
        (token.value === "public" || token.value === "return"),
    ),
    false,
  );
  assert.equal(
    tokens.find((token) => token.type === "string")?.value,
    '"public return"',
  );
});

test("判断光标是否位于可补全的 Java 代码上下文", () => {
  const code = 'int a = 1; // 注释\nString s = "text";\nreturn a;';
  assert.equal(isJavaCodeContext(code, 5), true);
  assert.equal(isJavaCodeContext(code, code.indexOf("注释")), false);
  assert.equal(isJavaCodeContext(code, code.indexOf("text")), false);
  assert.equal(isJavaCodeContext(code, code.lastIndexOf("return")), true);
});

test("常见 Java 关键字、类型、方法与片段可被前缀触发", () => {
  assert.equal(getJavaCompletions("ret")[0]?.label, "return");
  assert.equal(getJavaCompletions("HashM")[0]?.label, "HashMap");
  assert.equal(getJavaCompletions("map.getO")[0]?.label, "map.getOrDefault");
  assert.equal(getJavaCompletions("fori")[0]?.label, "fori");
  assert.equal(getJavaCompletions("fori")[0]?.insert.includes("$0"), true);
  assert.equal(new Set(JAVA_COMPLETIONS.map((item) => item.label)).size, JAVA_COMPLETIONS.length);
});
