import assert from "node:assert/strict";
import test from "node:test";
import { sanitizeProblemHtml } from "./problem-html";

const PAGE = "https://leetcode.cn/problems/two-sum/";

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

  const clean = sanitizeProblemHtml(dirty, PAGE);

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
  assert.match(
    clean,
    /<a href="https:\/\/leetcode\.cn\/problems\/two-sum\/" target="_blank" rel="noreferrer">原题链接<\/a>/,
  );
});

test("sanitizeProblemHtml 保留正常题面结构与代码块", () => {
  const raw =
    "<h3>示例</h3><pre><code>输入：nums = [2,7,11,15]</code></pre><ul><li>哈希表</li></ul>";
  assert.equal(sanitizeProblemHtml(raw, PAGE), raw);
  assert.equal(sanitizeProblemHtml(null, PAGE), "");
  assert.equal(sanitizeProblemHtml(undefined, PAGE), "");
});

test("题面链接补全为绝对地址，并统一改为在应用之外打开", () => {
  const raw = [
    "<p>参见 <a href=\"/problems/valid-parentheses/\">另一道题</a>、",
    '<a href="//leetcode.cn/problemset/">题库</a>、',
    "<a href='/playground/abc/'>Playground</a>、",
    '<a href="https://leetcode.com/problems/two-sum/">国际站</a>、',
    "<a href=https://leetcode.cn/explore/>探索</a>、",
    "<a href=\"./related/\">相对路径</a>。</p>",
  ].join("");

  assert.equal(
    sanitizeProblemHtml(raw, PAGE),
    "<p>参见 " +
      '<a href="https://leetcode.cn/problems/valid-parentheses/" target="_blank" rel="noreferrer">另一道题</a>、' +
      '<a href="https://leetcode.cn/problemset/" target="_blank" rel="noreferrer">题库</a>、' +
      '<a href="https://leetcode.cn/playground/abc/" target="_blank" rel="noreferrer">Playground</a>、' +
      '<a href="https://leetcode.com/problems/two-sum/" target="_blank" rel="noreferrer">国际站</a>、' +
      '<a href="https://leetcode.cn/explore/" target="_blank" rel="noreferrer">探索</a>、' +
      '<a href="https://leetcode.cn/problems/two-sum/related/" target="_blank" rel="noreferrer">相对路径</a>。</p>',
  );
});

test("题面链接已有的 target 与 rel 被替换，其余属性保留", () => {
  const raw =
    '<a class="note" href="/a/" target="_self" title="说明" rel="noopener">A</a>' +
    '<a href="/b/" target=_blank>B</a>' +
    '<a\n  href="/c/"\n  target="_top"\n>C</a>';

  assert.equal(
    sanitizeProblemHtml(raw, "https://www.nowcoder.com/practice/75e8"),
    '<a class="note" title="说明" href="https://www.nowcoder.com/a/" target="_blank" rel="noreferrer">A</a>' +
      '<a href="https://www.nowcoder.com/b/" target="_blank" rel="noreferrer">B</a>' +
      '<a href="https://www.nowcoder.com/c/" target="_blank" rel="noreferrer">C</a>',
  );
});

test("题面链接里的 HTML 实体被正确还原后重新转义", () => {
  const raw =
    '<a href="/search/?q=两数之和&amp;tags=array">搜索</a>' +
    '<a href="/problems/two-sum/?x=1&#38;y=2">数字实体</a>';

  assert.equal(
    sanitizeProblemHtml(raw, "https://leetcode.cn/"),
    '<a href="https://leetcode.cn/search/?q=%E4%B8%A4%E6%95%B0%E4%B9%8B%E5%92%8C&amp;tags=array" target="_blank" rel="noreferrer">搜索</a>' +
      '<a href="https://leetcode.cn/problems/two-sum/?x=1&amp;y=2" target="_blank" rel="noreferrer">数字实体</a>',
  );
});

test("非 http(s) 的题面链接被移除，含实体编码的伪协议", () => {
  const raw = [
    '<a href="javascript:alert(1)">明文</a>',
    '<a href="javascript&#58;alert(1)">编码冒号</a>',
    '<a href="j&#97;vascript:alert(1)">编码字母</a>',
    '<a href="data:text/html,<script>alert(1)</script>">数据地址</a>',
    '<a href="file:///etc/hosts">本地文件</a>',
    '<a href="mailto:someone@example.com">邮件</a>',
    '<a href="">空地址</a>',
  ].join("");

  const clean = sanitizeProblemHtml(raw, PAGE);

  assert.equal(
    clean,
    "<a>明文</a>" +
      "<a>编码冒号</a>" +
      "<a>编码字母</a>" +
      "<a>数据地址</a>" +
      "<a>本地文件</a>" +
      "<a>邮件</a>" +
      "<a>空地址</a>",
  );
  assert.doesNotMatch(clean, /javascript|data:|file:|mailto:/i);
});

test("纯锚点链接指向原题页面的对应位置，而不是应用页面", () => {
  const raw = '<a href="#提示">提示</a><a href="#footer">页脚</a>';

  assert.equal(
    sanitizeProblemHtml(raw, "https://leetcode.cn/problems/two-sum/"),
    '<a href="https://leetcode.cn/problems/two-sum/#%E6%8F%90%E7%A4%BA" target="_blank" rel="noreferrer">提示</a>' +
      '<a href="https://leetcode.cn/problems/two-sum/#footer" target="_blank" rel="noreferrer">页脚</a>',
  );
});

test("没有 href 的 a 标签与属性被截断的标签保持原样", () => {
  const raw =
    "<a name=\"hint\"></a>" +
    "<a></a>" +
    '<a href="/a/" title="未闭合>标题</a>' +
    "<A href='/b/'>大写标签</A>" +
    "<abbr title='a > b'>缩写</abbr>";

  assert.equal(
    sanitizeProblemHtml(raw, "https://leetcode.cn/"),
    "<a name=\"hint\"></a>" +
      "<a></a>" +
      '<a href="/a/" title="未闭合>标题</a>' +
      "<a href=\"https://leetcode.cn/b/\" target=\"_blank\" rel=\"noreferrer\">大写标签</A>" +
      "<abbr title='a > b'>缩写</abbr>",
  );
});
