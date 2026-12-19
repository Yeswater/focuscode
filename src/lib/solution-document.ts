import type { ArchivedSolutionAsset } from "../types";

export const DIAGRAM_SECTION_START = "<!-- focuscode:diagrams:start -->";
export const DIAGRAM_SECTION_END = "<!-- focuscode:diagrams:end -->";

export function diagramAssetPath(diagramIndex: number, pageIndex: number) {
  const diagram = String(diagramIndex + 1).padStart(2, "0");
  const page = String(pageIndex + 1).padStart(2, "0");
  return `assets/diagram-${diagram}-${page}.png`;
}

function escapeMarkdownLabel(value: string) {
  return value
    .replace(/[\r\n]+/g, " ")
    .replace(/([\\[\]])/g, "\\$1")
    .trim();
}

export function diagramName(title: string, pageIndex: number, pageCount: number) {
  const clean = title.replace(/[\r\n]+/g, " ").trim() || "题解图示";
  return pageCount > 1 ? `${clean} · 第 ${pageIndex + 1} 页` : clean;
}

export function buildDiagramImageSection(assets: ArchivedSolutionAsset[]) {
  const diagramAssets = assets
    .filter(
      (asset) =>
        typeof asset.diagramIndex === "number" &&
        typeof asset.pageIndex === "number",
    )
    .sort(
      (left, right) =>
        (left.diagramIndex ?? 0) - (right.diagramIndex ?? 0) ||
        (left.pageIndex ?? 0) - (right.pageIndex ?? 0),
    );
  if (diagramAssets.length === 0) return "";
  const lines = [DIAGRAM_SECTION_START, "", "## 图示", ""];
  for (const asset of diagramAssets) {
    const title = escapeMarkdownLabel(asset.title) || "题解图示";
    lines.push(
      `### ${title}`,
      "",
      `![${title}](${asset.path})`,
      "",
    );
  }
  lines.push(DIAGRAM_SECTION_END);
  return lines.join("\n").trim();
}

export function replaceDiagramSection(
  content: string,
  assets: ArchivedSolutionAsset[],
) {
  const section = buildDiagramImageSection(assets);
  if (!section) return content.trim();
  const start = content.indexOf(DIAGRAM_SECTION_START);
  const endMarker = content.indexOf(DIAGRAM_SECTION_END);
  if (start >= 0 && endMarker > start) {
    const end = endMarker + DIAGRAM_SECTION_END.length;
    const before = content.slice(0, start).trimEnd();
    const after = content.slice(end).trimStart();
    return [before, section, after].filter(Boolean).join("\n\n");
  }
  const body = content.trimEnd();
  return body ? `${body}\n\n${section}` : section;
}

function decodeUrlPath(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

export function embedSolutionAssetsInMarkdown(
  content: string,
  assets: ArchivedSolutionAsset[],
) {
  const byPath = new Map(assets.map((asset) => [asset.path, asset.dataUrl]));
  return content.replace(
    /(!\[[^\]]*\]\(\s*<?)([^)\s>]+)(>?(?:\s+"[^"]*")?\s*\))/g,
    (match, prefix: string, rawPath: string, suffix: string) => {
      const asset =
        byPath.get(rawPath) ?? byPath.get(decodeUrlPath(rawPath));
      return asset ? `${prefix}${asset}${suffix}` : match;
    },
  );
}

export function resolveSolutionImageUrl(
  src: string,
  assets: ArchivedSolutionAsset[],
): string | null {
  const value = src.trim();
  if (!value) return null;
  const asset = assets.find(
    (item) => item.path === value || item.path === decodeUrlPath(value),
  );
  if (asset) return asset.dataUrl;
  if (
    /^data:image\/(?:png|jpe?g|webp|gif);base64,[A-Za-z0-9+/=]+$/i.test(value)
  ) {
    return value;
  }
  if (/^https?:\/\//i.test(value)) return value;
  return null;
}

export function solutionMarkdownFilename(title: string) {
  const clean = title
    .replace(/[\\/:*?"<>|]+/g, "-")
    .replace(/\s+/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 80);
  return `${clean || "focuscode-solution"}.md`;
}

export function downloadSolutionMarkdown(content: string, filename: string) {
  const blob = new Blob([content], {
    type: "text/markdown;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
