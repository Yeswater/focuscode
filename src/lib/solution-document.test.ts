import assert from "node:assert/strict";
import test from "node:test";
import type { ArchivedSolutionAsset } from "../types";
import {
  countDrawioPages,
  extractDrawioPages,
} from "./drawio-png";
import {
  DIAGRAM_SECTION_START,
  diagramAssetPath,
  embedSolutionAssetsInMarkdown,
  removeDiagramSection,
  replaceDiagramSection,
  resolveSolutionImageUrl,
  solutionMarkdownFilename,
  stripSolutionMarkup,
} from "./solution-document";

const pngDataUrl =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X8iKAAAAAElFTkSuQmCC";

const asset: ArchivedSolutionAsset = {
  path: "assets/diagram-01-01.png",
  mimeType: "image/png",
  dataUrl: pngDataUrl,
  title: "反转链表 · 第 1 页",
  diagramIndex: 0,
  pageIndex: 0,
};

test("extractDrawioPages reads all page ids and decoded names", () => {
  const xml =
    '<mxfile><diagram id="p1" name="步骤 &amp; 指针"><mxGraphModel/></diagram>' +
    "<diagram id='p2' name='边界 &lt;一&gt;'><mxGraphModel/></diagram></mxfile>";
  assert.deepEqual(extractDrawioPages(xml), [
    { id: "p1", name: "步骤 & 指针" },
    { id: "p2", name: "边界 <一>" },
  ]);
  assert.equal(countDrawioPages(xml), 2);
  assert.equal(countDrawioPages("<mxfile></mxfile>"), 1);
  assert.equal(diagramAssetPath(0, 0), "assets/diagram-01-01.png");
  assert.equal(diagramAssetPath(11, 2), "assets/diagram-12-03.png");
});

test("diagram images are inserted inline and refreshed without markers", () => {
  const body =
    "# 思路\n\n使用哈希表遍历数组并记录下标。\n\n" +
    "继续分析窗口移动时的不变量与边界。\n\n" +
    "## 复杂度\n\n时间复杂度 O(n)。\n\n" +
    "## Java 代码\n\n```java\nclass Solution {}\n```";
  const once = replaceDiagramSection(body, [asset]);
  assert.equal(once.includes(DIAGRAM_SECTION_START), false);
  assert.doesNotMatch(once, /## 图示/);
  assert.match(once, /!\[反转链表 · 第 1 页\]\(assets\/diagram-01-01\.png\)/);
  assert.ok(
    once.indexOf("assets/diagram-01-01.png") < once.indexOf("## 复杂度"),
  );

  const secondAsset: ArchivedSolutionAsset = {
    ...asset,
    dataUrl: `${pngDataUrl}AA`,
    title: "反转链表 · 第 2 页",
    pageIndex: 1,
    path: "assets/diagram-01-02.png",
  };
  const twice = replaceDiagramSection(
    `${once}\n\n## 易错点\n\n注意边界。`,
    [asset, secondAsset],
  );
  assert.equal(twice.includes(DIAGRAM_SECTION_START), false);
  assert.match(twice, /## 复杂度/);
  assert.equal(twice.split("assets/diagram-01-01.png").length - 1, 1);
  assert.equal(twice.split("assets/diagram-01-02.png").length - 1, 1);
  assert.match(twice, /assets\/diagram-01-02\.png/);
});

test("diagram placeholders are replaced exactly where the prose asks", () => {
  const content =
    "# 思路\n\n先观察窗口最大值的变化过程。\n\n" +
    "[[diagram:1]]\n\n" +
    "再分析单调队列为什么能保持 O(n)。\n\n" +
    "## 复杂度\n\nO(n)。";
  const next = replaceDiagramSection(content, [asset]);
  assert.equal(next.includes("[[diagram"), false);
  assert.match(
    next,
    /先观察窗口最大值的变化过程。\n\n!\[反转链表 · 第 1 页\]\(assets\/diagram-01-01\.png\)\n\n再分析/,
  );
});

test("legacy diagram markers are stripped and migrated to inline images", () => {
  const legacy =
    "# 思路\n\n使用哈希表。\n\n" +
    "<!-- focuscode:diagrams:start -->\n\n" +
    "## 图示\n\n![旧图示](assets/diagram-01-01.png)\n\n" +
    "<!-- focuscode:diagrams:end -->\n\n" +
    "## 复杂度\n\nO(n)。";
  const migrated = replaceDiagramSection(legacy, [asset]);
  assert.equal(migrated.includes("focuscode:diagrams"), false);
  assert.doesNotMatch(migrated, /## 图示/);
  assert.ok(
    migrated.indexOf("assets/diagram-01-01.png") <
      migrated.indexOf("## 复杂度"),
  );
  const stripped = stripSolutionMarkup(
    "前文\n\n<!-- focuscode:diagrams:start -->\n\n[[diagram:1]]\n\n后文",
  );
  assert.equal(stripped, "前文\n\n后文");
});

test("export embeds only saved PNG assets and blocks arbitrary image paths", () => {
  const content =
    "![哈希表](assets/diagram-01-01.png)\n\n" +
    "![未知](assets/missing.png)\n\n" +
    "![外链](https://example.com/a.png)";
  const embedded = embedSolutionAssetsInMarkdown(content, [asset]);
  assert.match(embedded, new RegExp(`!\\[哈希表\\]\\(${pngDataUrl.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\)`));
  assert.match(embedded, /assets\/missing\.png/);
  assert.match(embedded, /https:\/\/example\.com\/a\.png/);

  assert.equal(resolveSolutionImageUrl("assets/diagram-01-01.png", [asset]), pngDataUrl);
  assert.equal(resolveSolutionImageUrl("assets/missing.png", [asset]), null);
  assert.equal(resolveSolutionImageUrl("file:///etc/passwd", [asset]), null);
  assert.equal(resolveSolutionImageUrl("javascript:alert(1)", [asset]), null);
  assert.equal(
    resolveSolutionImageUrl("data:image/svg+xml;base64,PHN2Zz4=", [asset]),
    null,
  );
  assert.equal(
    resolveSolutionImageUrl("https://example.com/a.png", [asset]),
    "https://example.com/a.png",
  );
  assert.equal(
    solutionMarkdownFilename("两数之和 / AI 题解"),
    "两数之和-AI-题解.md",
  );
});

test("diagram section can be removed after its xml is edited", () => {
  const withSection = replaceDiagramSection(
    "# 思路\n\n使用哈希表遍历数组。\n\n## 复杂度\n\nO(n)。",
    [asset],
  );
  const without = removeDiagramSection(withSection);
  assert.equal(without.includes(DIAGRAM_SECTION_START), false);
  assert.equal(without.includes("assets/diagram-01-01.png"), false);
  assert.doesNotMatch(without, /## 图示/);
  assert.match(without, /^# 思路/);
  assert.match(without, /## 复杂度/);
  assert.equal(removeDiagramSection("# 思路\n\n无图"), "# 思路\n\n无图");
});
