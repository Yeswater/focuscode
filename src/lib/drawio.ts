import type {
  DiagramTone,
  VisualTutorial,
} from "../data/visualTutorials";

const toneStyles: Record<DiagramTone, { fill: string; stroke: string }> = {
  start: { fill: "#EAF7F2", stroke: "#176951" },
  process: { fill: "#F5F7F5", stroke: "#8DA096" },
  action: { fill: "#E8F1FA", stroke: "#2E6FA6" },
  result: { fill: "#DDF4E9", stroke: "#16805F" },
  warning: { fill: "#F9E8E4", stroke: "#B94A3E" },
};

function escapeXml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&apos;");
}

export function buildDrawioXml(tutorial: VisualTutorial) {
  const pages = tutorial.chapters
    .map((chapter, chapterIndex) => {
      const nodeCells = chapter.nodes
        .map((node, nodeIndex) => {
          const style = toneStyles[node.tone];
          const x = 55 + nodeIndex * 270;
          return `<mxCell id="${escapeXml(node.id)}" value="&lt;b&gt;${escapeXml(node.title)}&lt;/b&gt;&lt;br&gt;&lt;font style=&quot;font-size:13px;color:#52645c&quot;&gt;${escapeXml(node.detail)}&lt;/font&gt;" style="rounded=1;whiteSpace=wrap;html=1;fillColor=${style.fill};strokeColor=${style.stroke};fontColor=#20332c;fontSize=17;fontFamily=Helvetica;arcSize=14;spacing=16;shadow=0;" vertex="1" parent="1"><mxGeometry x="${x}" y="170" width="190" height="140" as="geometry" /></mxCell>`;
        })
        .join("");

      const edgeCells = chapter.nodes
        .slice(1)
        .map((node, index) => {
          const previous = chapter.nodes[index];
          return `<mxCell id="${escapeXml(chapter.id)}-edge-${index + 1}" style="edgeStyle=orthogonalEdgeStyle;rounded=1;orthogonalLoop=1;jettySize=auto;html=1;strokeColor=#6D8379;strokeWidth=2;endArrow=block;endFill=1;exitX=1;exitY=0.5;entryX=0;entryY=0.5;" edge="1" parent="1" source="${escapeXml(previous.id)}" target="${escapeXml(node.id)}"><mxGeometry relative="1" as="geometry" /></mxCell>`;
        })
        .join("");

      const noteCells = chapter.steps
        .map((step, index) => {
          const x = 55 + index * 245;
          return `<mxCell id="${escapeXml(chapter.id)}-note-${index + 1}" value="&lt;b&gt;0${index + 1}&lt;/b&gt;  ${escapeXml(step)}" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#F7F8F4;strokeColor=#DFE6DF;fontColor=#52645c;fontSize=12;fontFamily=Helvetica;align=left;verticalAlign=middle;spacing=12;arcSize=12;" vertex="1" parent="1"><mxGeometry x="${x}" y="410" width="225" height="94" as="geometry" /></mxCell>`;
        })
        .join("");

      const insightX = 55 + chapter.steps.length * 245;
      const insightCell = `<mxCell id="${escapeXml(chapter.id)}-insight" value="&lt;b&gt;面试提示&lt;/b&gt;&lt;br&gt;${escapeXml(chapter.insight)}" style="rounded=1;whiteSpace=wrap;html=1;fillColor=#EDF7F2;strokeColor=#BFDCCF;fontColor=#174F3F;fontSize=12;fontFamily=Helvetica;align=left;verticalAlign=middle;spacing=12;arcSize=12;" vertex="1" parent="1"><mxGeometry x="${insightX}" y="410" width="255" height="94" as="geometry" /></mxCell>`;

      const codeCell = chapter.code
        ? `<mxCell id="${escapeXml(chapter.id)}-code" value="${escapeXml(chapter.code)}" style="rounded=1;whiteSpace=wrap;html=0;fillColor=#13251F;strokeColor=#13251F;fontColor=#E8F4EF;fontSize=12;fontFamily=Menlo;align=left;verticalAlign=top;spacing=14;arcSize=8;" vertex="1" parent="1"><mxGeometry x="55" y="530" width="990" height="250" as="geometry" /></mxCell>`
        : "";

      return `<diagram id="page-${chapterIndex + 1}" name="${escapeXml(chapter.title)}">
        <mxGraphModel dx="1200" dy="800" grid="1" gridSize="10" guides="1" tooltips="1" connect="1" arrows="1" fold="1" page="1" pageScale="1" pageWidth="1120" pageHeight="820" math="0" shadow="0">
          <root>
            <mxCell id="0" />
            <mxCell id="1" parent="0" />
            <mxCell id="title-${chapterIndex}" value="&lt;b&gt;${escapeXml(chapter.title)}&lt;/b&gt;" style="text;html=1;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;fontSize=28;fontColor=#13251F;fontFamily=Helvetica;fontStyle=1;" vertex="1" parent="1"><mxGeometry x="55" y="42" width="700" height="44" as="geometry" /></mxCell>
            <mxCell id="kicker-${chapterIndex}" value="${escapeXml(chapter.kicker)}" style="text;html=1;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;fontSize=12;fontColor=#176951;fontFamily=Helvetica;fontStyle=1;" vertex="1" parent="1"><mxGeometry x="55" y="86" width="300" height="24" as="geometry" /></mxCell>
            <mxCell id="summary-${chapterIndex}" value="${escapeXml(chapter.summary)}" style="text;html=1;strokeColor=none;fillColor=none;align=left;verticalAlign=middle;fontSize=15;fontColor=#52645c;fontFamily=Helvetica;whiteSpace=wrap;" vertex="1" parent="1"><mxGeometry x="55" y="112" width="980" height="40" as="geometry" /></mxCell>
            ${nodeCells}
            ${edgeCells}
            ${noteCells}
            ${insightCell}
            ${codeCell}
          </root>
        </mxGraphModel>
      </diagram>`;
    })
    .join("\n");

  return `<?xml version="1.0" encoding="UTF-8"?>
<mxfile host="app.diagrams.net" agent="FocusCode" version="24.7.17" type="device">
${pages}
</mxfile>`;
}

export function suggestsDrawioFilename(tutorial: VisualTutorial) {
  return `${tutorial.topicId}-visual-tutorial.drawio`;
}

export function downloadDrawio(xml: string, filename: string) {
  const blob = new Blob([xml], { type: "application/vnd.jgraph.mxfile" });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
