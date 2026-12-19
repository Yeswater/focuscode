import { expandCompactCells, expandNamedStyles } from "./drawio-compact";

export const MAX_DRAWIO_XML_LENGTH = 200_000;
export const MAX_DRAWIO_PAGES = 6;

function escapeXmlAttribute(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function stripCodeFence(raw: string) {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```[a-zA-Z0-9_-]*\s*\n([\s\S]*?)\n```\s*$/);
  return fenced ? fenced[1].trim() : trimmed;
}

const GRAPH_DEFAULTS: Record<string, string> = {
  dx: "1200",
  dy: "800",
  grid: "0",
  gridSize: "10",
  guides: "1",
  tooltips: "1",
  connect: "1",
  arrows: "1",
  fold: "1",
  page: "1",
  pageScale: "1",
  pageWidth: "1000",
  pageHeight: "700",
  math: "0",
  shadow: "0",
};

function withGraphDefaults(attrs: string) {
  let next = attrs.trimEnd();
  const additions: string[] = [];
  for (const [name, value] of Object.entries(GRAPH_DEFAULTS)) {
    if (!new RegExp(`\\s${name}\\s*=`).test(next)) {
      additions.push(` ${name}="${value}"`);
    }
  }
  if (additions.length === 0) return next;
  return next.endsWith("/")
    ? `${next.slice(0, -1).trimEnd()}${additions.join("")}/`
    : `${next}${additions.join("")}`;
}

function applyGraphDefaults(xml: string) {
  return xml.replace(
    /<mxGraphModel\b((?:[^<>"']|"[^"]*"|'[^']*')*?)(\/?)>/g,
    (_match, attrs: string, slash: string) =>
      `<mxGraphModel${withGraphDefaults(`${attrs}${slash}`)}>`,
  );
}

function wrapGraphModel(inner: string, name: string) {
  return `<diagram id="focuscode-diagram" name="${escapeXmlAttribute(
    name,
  )}"><mxGraphModel ${Object.entries(GRAPH_DEFAULTS)
    .map(([key, value]) => `${key}="${value}"`)
    .join(" ")}><root><mxCell id="0"/><mxCell id="1" parent="0"/>${inner}</root></mxGraphModel></diagram>`;
}

function countCells(xml: string) {
  return (xml.match(/<mxCell\b/g) ?? []).length;
}

/**
 * Turn model output into a complete draw.io file.
 *
 * Accepts a full <mxfile>, an <mxGraphModel>, a bare list of <mxCell>
 * elements (compact or standard), or a cell list wrapped in a code fence.
 * Compact attributes (x/y/w/h, source/target) and named styles are expanded
 * so draw.io can open the result directly.
 */
export function normalizeDrawioXml(raw: string, title = "题解图示"): string {
  const value = stripCodeFence(raw);
  if (!value) throw new Error("图示 XML 为空。");
  if (value.length > MAX_DRAWIO_XML_LENGTH) {
    throw new Error(
      `图示 XML 过长（${value.length} 字符），请拆分为多张图或简化布局。`,
    );
  }
  if (/<script\b|javascript:/i.test(value)) {
    throw new Error("图示 XML 不能包含脚本或 javascript: 链接。");
  }
  const withoutComments = value.replace(/<!--[\s\S]*?-->/g, "");
  const expanded = expandCompactCells(expandNamedStyles(withoutComments));
  const safeTitle = title.trim().slice(0, 80) || "题解图示";
  let mxfile: string;

  if (/<mxfile\b/.test(expanded)) {
    mxfile = expanded;
  } else if (/<mxGraphModel\b/.test(expanded)) {
    const models = expanded.match(/<mxGraphModel\b[\s\S]*?<\/mxGraphModel>/g) ?? [];
    if (models.length === 0) {
      throw new Error("图示 XML 中的 mxGraphModel 没有闭合。");
    }
    const pages = models
      .map((model, index) => {
        const pageTitle = index === 0 ? safeTitle : `${safeTitle} ${index + 1}`;
        return `<diagram id="focuscode-diagram-${index + 1}" name="${escapeXmlAttribute(
          pageTitle,
        )}">${applyGraphDefaults(model)}</diagram>`;
      })
      .join("");
    mxfile = `<mxfile host="app.diagrams.net" agent="FocusCode" version="32.0.2" type="device">${pages}</mxfile>`;
  } else if (/<mxCell\b/.test(expanded)) {
    mxfile = `<mxfile host="app.diagrams.net" agent="FocusCode" version="32.0.2" type="device">${wrapGraphModel(
      expanded,
      safeTitle,
    )}</mxfile>`;
  } else {
    throw new Error("图示 XML 中没有可识别的 mxCell 或 mxGraphModel。");
  }

  const pages = mxfile.match(/<diagram\b/g)?.length ?? 0;
  if (pages === 0) {
    throw new Error("图示 XML 中没有 diagram 页面。");
  }
  if (pages > MAX_DRAWIO_PAGES) {
    throw new Error(
      `图示最多支持 ${MAX_DRAWIO_PAGES} 页，当前为 ${pages} 页。`,
    );
  }
  if (countCells(mxfile) === 0) {
    throw new Error("图示 XML 中没有 mxCell 图元。");
  }
  if (!/^<\?xml\b/.test(mxfile)) {
    mxfile = `<?xml version="1.0" encoding="UTF-8"?>\n${mxfile}`;
  }
  return mxfile;
}

/** Human-readable summary of a normalized diagram for tool results. */
export function summarizeDrawioXml(xml: string) {
  const pages = xml.match(/<diagram\b/g)?.length ?? 1;
  const cells = Math.max(0, countCells(xml) - 2 * pages);
  return pages > 1 ? `${pages} 页，${cells} 个图元` : `${cells} 个图元`;
}
