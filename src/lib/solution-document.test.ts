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
  replaceDiagramSection,
  resolveSolutionImageUrl,
  solutionMarkdownFilename,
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

test("diagram images are appended once and can be refreshed without losing markdown", () => {
  const once = replaceDiagramSection("# 思路\n\n使用哈希表。", [asset]);
  assert.match(once, /^# 思路\n\n使用哈希表。\n\n<!-- focuscode:diagrams:start -->/);
  assert.match(once, /## 图示/);
  assert.match(once, /!\[反转链表 · 第 1 页\]\(assets\/diagram-01-01\.png\)/);

  const secondAsset: ArchivedSolutionAsset = {
    ...asset,
    dataUrl: `${pngDataUrl}AA`,
    title: "反转链表 · 第 2 页",
    pageIndex: 1,
    path: "assets/diagram-01-02.png",
  };
  const twice = replaceDiagramSection(
    `${once}\n\n## 复杂度\n\nO(n)。`,
    [asset, secondAsset],
  );
  assert.equal(
    twice.split(DIAGRAM_SECTION_START).length - 1,
    1,
  );
  assert.match(twice, /## 复杂度/);
  assert.match(twice, /assets\/diagram-01-02\.png/);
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
