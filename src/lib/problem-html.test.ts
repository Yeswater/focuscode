import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeProblemHtml } from "./problem-html";

test("sanitizeProblemHtml 移除脚本、内嵌框架与事件属性", () => {
  const dirty = [
    "<p>题目 <strong>描述</strong></p>",
    "<script>alert('xss')</script>",
    "<iframe src='https://evil.example'></iframe>",
    "<style>body { display: none }</style>",
    "<img src=\"https://assets.leetcode.cn/a.png\" onerror=\"alert(1)\" />",
    "<a href=\"javascript:alert(1)\" onclick=\"steal()\">点我</a>",
    "<a href=\"data:text/html,<script>alert(1)</script>\">坏链接</a>",
    "<a href=\"https://leetcode.cn/problems/two-sum/\">原题链接</a>",
    "<form action=\"/submit\"><input value=\"x\"><button>提交</button></form>",
  ].join("");

  const clean = sanitizeProblemHtml(dirty);

  assert.doesNotMatch(clean, /<script/i);
  assert.doesNotMatch(clean, /alert\('xss'\)/);
  assert.doesNotMatch(clean, /<iframe/i);
  assert.doesNotMatch(clean, /<style/i);
  assert.doesNotMatch(clean, /display:\s*none/);
  assert.doesNotMatch(clean, /\sonerror\s*=/i);
  assert.doesNotMatch(clean, /\sonclick\s*=/i);
  assert.doesNotMatch(clean, /javascript:/i);
  assert.doesNotMatch(clean, /data:text\/html/i);
  assert.doesNotMatch(clean, /<form|<input|<button/i);
  assert.match(clean, /<p>题目 <strong>描述<\/strong><\/p>/);
  assert.match(clean, /<img src="https:\/\/assets\.leetcode\.cn\/a\.png"\s*\/>/);
  assert.match(clean, /<a href="https:\/\/leetcode\.cn\/problems\/two-sum\/">原题链接<\/a>/);
});

test("sanitizeProblemHtml 保留正常题面结构与代码块", () => {
  const raw =
    "<h3>示例</h3><pre><code>输入：nums = [2,7,11,15]</code></pre><ul><li>哈希表</li></ul>";
  assert.equal(sanitizeProblemHtml(raw), raw);
  assert.equal(sanitizeProblemHtml(null), "");
  assert.equal(sanitizeProblemHtml(undefined), "");
});
