import assert from "node:assert/strict";
import test from "node:test";
import {
  MAX_DRAWIO_XML_LENGTH,
  normalizeDrawioXml,
  summarizeDrawioXml,
} from "./drawio-diagram";

test("normalizeDrawioXml wraps bare compact cells into a standard mxfile", () => {
  const xml = normalizeDrawioXml(
    [
      '<mxCell id="2" value="prev&lt;br&gt;&lt;b&gt;null&lt;/b&gt;" style="rounded=1;fillColor=#E8F1FA;" x="40" y="80" w="120" h="56"/>',
      '<mxCell id="3" value="cur" style="rounded=1;" x="220" y="80" w="120" h="56"/>',
      '<mxCell id="4" value="next" style="edgeStyle=orthogonalEdgeStyle;endArrow=block;" source="3" target="2"/>',
    ].join("\n"),
    "反转链表 <第 1 步>",
  );
  assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
  assert.match(xml, /<mxfile\b[^>]*agent="FocusCode"/);
  assert.match(xml, /<diagram id="focuscode-diagram" name="反转链表 &lt;第 1 步&gt;">/);
  assert.match(xml, /<mxCell id="0"\/><mxCell id="1" parent="0"\/>/);
  assert.match(xml, /<mxCell id="2" value="prev&lt;br&gt;&lt;b&gt;null&lt;\/b&gt;" style="rounded=1;fillColor=#E8F1FA;" vertex="1" parent="1"><mxGeometry x="40" y="80" width="120" height="56" as="geometry"\/><\/mxCell>/);
  assert.match(xml, /<mxCell id="4" value="next" style="edgeStyle=orthogonalEdgeStyle;endArrow=block;" edge="1" parent="1" source="3" target="2"><mxGeometry relative="1" as="geometry"\/><\/mxCell>/);
  assert.equal(summarizeDrawioXml(xml), "3 个图元");
});

test("normalizeDrawioXml accepts code fences, named styles and full graph models", () => {
  const compactWithStyle = normalizeDrawioXml(
    "```xml\n" +
      '<mxStyle name="node" value="rounded=1;fillColor=#DDF4E9;strokeColor=#16805F;"/>\n' +
      '<mxCell id="2" value="A" style="node;fontStyle=1;" x="10" y="10" w="80" h="40"/>\n' +
      '<mxCell id="3" value="B" style="node;" x="160" y="10" w="80" h="40"/>\n' +
      '<mxCell id="4" style="node;" source="2" target="3"/>\n' +
      "```",
    "样式",
  );
  assert.doesNotMatch(compactWithStyle, /<mxStyle\b/);
  assert.match(
    compactWithStyle,
    /style="rounded=1;fillColor=#DDF4E9;strokeColor=#16805F;fontStyle=1;?"/,
  );
  assert.match(
    compactWithStyle,
    /<mxCell id="4" style="rounded=1;fillColor=#DDF4E9;strokeColor=#16805F;?" edge="1" parent="1" source="2" target="3">/,
  );

  const full = normalizeDrawioXml(
    '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/>' +
      '<mxCell id="2" value="A" x="10" y="10" w="80" h="40"/></root></mxGraphModel>',
    "整图",
  );
  assert.match(full, /^<\?xml/);
  assert.match(full, /<diagram id="focuscode-diagram-1" name="整图">/);
  assert.match(full, /<mxGraphModel dx="1200"/);
  assert.match(full, /vertex="1" parent="1"/);

  const twoPages = normalizeDrawioXml(
    '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="A" x="0" y="0" w="80" h="40"/></root></mxGraphModel>' +
      '<mxGraphModel><root><mxCell id="0"/><mxCell id="1" parent="0"/><mxCell id="2" value="B" x="0" y="0" w="80" h="40"/></root></mxGraphModel>',
    "多页",
  );
  assert.equal((twoPages.match(/<diagram\b/g) ?? []).length, 2);
  assert.match(twoPages, /name="多页 2"/);
});

test("normalizeDrawioXml rejects empty, oversized, scripted or cell-less input", () => {
  assert.throws(() => normalizeDrawioXml("   "), /为空/);
  assert.throws(() => normalizeDrawioXml("hello"), /没有可识别/);
  assert.throws(
    () => normalizeDrawioXml('<mxCell id="2" value="<script>x</script>" x="0" y="0" w="1" h="1"/>'),
    /脚本/,
  );
  assert.throws(
    () => normalizeDrawioXml("x".repeat(MAX_DRAWIO_XML_LENGTH + 1)),
    /过长/,
  );
  assert.throws(
    () => normalizeDrawioXml('<mxfile><diagram name="x"><mxGraphModel><root></root></mxGraphModel></diagram></mxfile>'),
    /没有 mxCell/,
  );
});
