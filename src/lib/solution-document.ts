import type { ArchivedSolutionAsset } from "../types";

export const DIAGRAM_SECTION_START = "<!-- focuscode:diagrams:start -->";
export const DIAGRAM_SECTION_END = "<!-- focuscode:diagrams:end -->";
const DIAGRAM_PLACEHOLDER_PATTERN = /\[\[\s*diagram\s*:\s*([^\]]+?)\s*\]\]/gi;
const FOCUSCODE_COMMENT_PATTERN = /<!--\s*focuscode:[\s\S]*?-->/gi;
const GENERATED_IMAGE_PATTERN =
  /!\[[^\]]*\]\(\s*<?assets\/diagram-\d+-\d+\.png>?(?:\s+"[^"]*")?\s*\)/g;
const NON_NARRATIVE_HEADING_PATTERN =
  /(复杂度|代码|实现|易错|注意|总结|面试|参考|图示)/;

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

function cleanupMarkdown(value: string) {
  return value
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function stripLegacyDiagramSection(content: string) {
  let result = content;
  while (true) {
    const start = result.indexOf(DIAGRAM_SECTION_START);
    if (start < 0) break;
    const endMarker = result.indexOf(DIAGRAM_SECTION_END, start);
    if (endMarker < 0) break;
    const end = endMarker + DIAGRAM_SECTION_END.length;
    const before = result.slice(0, start).trimEnd();
    const after = result.slice(end).trimStart();
    result = [before, after].filter(Boolean).join("\n\n");
  }
  return result.replace(FOCUSCODE_COMMENT_PATTERN, "");
}

export function stripSolutionMarkup(content: string) {
  return cleanupMarkdown(
    stripLegacyDiagramSection(content)
      .replace(FOCUSCODE_COMMENT_PATTERN, "")
      .replace(DIAGRAM_PLACEHOLDER_PATTERN, ""),
  );
}

function groupDiagramAssets(assets: ArchivedSolutionAsset[]) {
  const groups = new Map<number, ArchivedSolutionAsset[]>();
  for (const asset of assets) {
    if (
      typeof asset.diagramIndex !== "number" ||
      typeof asset.pageIndex !== "number"
    ) {
      continue;
    }
    const group = groups.get(asset.diagramIndex) ?? [];
    group.push(asset);
    groups.set(asset.diagramIndex, group);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left - right)
    .map(([, group]) =>
      [...group].sort(
        (left, right) => (left.pageIndex ?? 0) - (right.pageIndex ?? 0),
      ),
    );
}

function diagramGroupTitle(group: ArchivedSolutionAsset[]) {
  const title = group[0]?.title?.trim() || "题解图示";
  return title.replace(/\s*·\s*第\s*\d+\s*页\s*$/, "").trim() || "题解图示";
}

function formatDiagramGroup(group: ArchivedSolutionAsset[]) {
  return group
    .map((asset) => {
      const title = escapeMarkdownLabel(asset.title) || "题解图示";
      return `![${title}](${asset.path})`;
    })
    .join("\n\n");
}

function replaceDiagramPlaceholders(
  content: string,
  groups: ArchivedSolutionAsset[][],
) {
  const used = new Set<number>();
  if (groups.length === 0) {
    return {
      content: content.replace(DIAGRAM_PLACEHOLDER_PATTERN, ""),
      used,
    };
  }
  const next = content.replace(
    DIAGRAM_PLACEHOLDER_PATTERN,
    (_match, rawKey: string) => {
      const key = rawKey.trim();
      let index = -1;
      if (/^\d+$/.test(key)) {
        index = Number(key) - 1;
      } else if (key) {
        const normalized = key.toLowerCase();
        index = groups.findIndex(
          (group, groupIndex) =>
            !used.has(groupIndex) &&
            diagramGroupTitle(group).toLowerCase().includes(normalized),
        );
      }
      if (index < 0 || index >= groups.length || used.has(index)) return "";
      used.add(index);
      return formatDiagramGroup(groups[index]);
    },
  );
  return { content: cleanupMarkdown(next), used };
}

type MarkdownBlock = {
  start: number;
  end: number;
  text: string;
  heading: string;
  isHeading: boolean;
  isCode: boolean;
};

function scanMarkdownBlocks(content: string): MarkdownBlock[] {
  const lines = content.split("\n");
  const blocks: MarkdownBlock[] = [];
  let offset = 0;
  let heading = "";
  let fence: string | null = null;
  let fenceStart = 0;
  let paragraphStart = -1;
  let paragraphHeading = "";
  let paragraphLines: string[] = [];

  function flushParagraph(end: number) {
    if (paragraphStart < 0) return;
    const text = paragraphLines.join("\n").trim();
    if (text) {
      blocks.push({
        start: paragraphStart,
        end,
        text,
        heading: paragraphHeading,
        isHeading: false,
        isCode: false,
      });
    }
    paragraphStart = -1;
    paragraphLines = [];
  }

  for (const line of lines) {
    const start = offset;
    const end = start + line.length;
    offset = end + 1;
    const trimmed = line.trim();
    if (fence) {
      if (trimmed.startsWith(fence)) {
        blocks.push({
          start: fenceStart,
          end,
          text: "",
          heading,
          isHeading: false,
          isCode: true,
        });
        fence = null;
      }
      continue;
    }
    if (trimmed.startsWith("```") || trimmed.startsWith("~~~")) {
      flushParagraph(start);
      fence = trimmed.slice(0, 3);
      fenceStart = start;
      continue;
    }
    if (!trimmed) {
      flushParagraph(start);
      continue;
    }
    const headingMatch = /^#{1,6}\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      flushParagraph(start);
      heading = headingMatch[1].replace(/#+\s*$/, "").trim();
      blocks.push({
        start,
        end,
        text: trimmed,
        heading,
        isHeading: true,
        isCode: false,
      });
      continue;
    }
    if (paragraphStart < 0) {
      paragraphStart = start;
      paragraphHeading = heading;
    }
    paragraphLines.push(line);
  }
  flushParagraph(content.length);
  return blocks;
}

function insertDiagramGroupsInline(
  content: string,
  groups: ArchivedSolutionAsset[][],
) {
  if (groups.length === 0) return cleanupMarkdown(content);
  const blocks = scanMarkdownBlocks(content);
  let candidates = blocks.filter(
    (block) =>
      !block.isHeading &&
      !block.isCode &&
      block.text.length >= 12 &&
      !block.text.startsWith("|") &&
      !block.text.startsWith(">") &&
      !NON_NARRATIVE_HEADING_PATTERN.test(block.heading),
  );
  if (candidates.length === 0) {
    candidates = blocks.filter(
      (block) =>
        !block.isHeading &&
        !block.isCode &&
        block.text.trim() &&
        !NON_NARRATIVE_HEADING_PATTERN.test(block.heading),
    );
  }
  if (candidates.length === 0) {
    candidates = blocks.filter(
      (block) => !block.isHeading && !block.isCode && block.text.trim(),
    );
  }
  if (candidates.length === 0) {
    const anchor = blocks.find(
      (block) =>
        block.isHeading && NON_NARRATIVE_HEADING_PATTERN.test(block.heading),
    );
    const offset = anchor ? anchor.start : content.length;
    const before = content.slice(0, offset).trimEnd();
    const after = content.slice(offset).trimStart();
    const snippets = groups.map(formatDiagramGroup);
    return cleanupMarkdown(
      [before, ...snippets, after].filter(Boolean).join("\n\n"),
    );
  }
  const insertions = new Map<number, string[]>();
  groups.forEach((group, index) => {
    const ratio = (index + 1) / (groups.length + 1);
    const candidateIndex = Math.min(
      candidates.length - 1,
      Math.max(0, Math.floor(ratio * candidates.length)),
    );
    const offset = candidates[candidateIndex].end;
    const snippets = insertions.get(offset) ?? [];
    snippets.push(formatDiagramGroup(group));
    insertions.set(offset, snippets);
  });
  let result = content;
  for (const [offset, snippets] of [...insertions.entries()].sort(
    (left, right) => right[0] - left[0],
  )) {
    const before = result.slice(0, offset).trimEnd();
    const after = result.slice(offset).trimStart();
    result = [before, ...snippets, after].filter(Boolean).join("\n\n");
  }
  return cleanupMarkdown(result);
}

export function replaceDiagramSection(
  content: string,
  assets: ArchivedSolutionAsset[],
) {
  const base = cleanupMarkdown(stripLegacyDiagramSection(content));
  const groups = groupDiagramAssets(assets);
  if (groups.length === 0) {
    return cleanupMarkdown(base.replace(DIAGRAM_PLACEHOLDER_PATTERN, ""));
  }
  const replaced = replaceDiagramPlaceholders(base, groups);
  let next = replaced.content;
  const remainingGroups = groups
    .map((group, index) =>
      replaced.used.has(index)
        ? []
        : group.filter((asset) => !next.includes(asset.path)),
    )
    .filter((group) => group.length > 0);
  next = insertDiagramGroupsInline(next, remainingGroups);
  return next;
}

export function removeDiagramSection(content: string) {
  return cleanupMarkdown(
    stripSolutionMarkup(content).replace(GENERATED_IMAGE_PATTERN, ""),
  );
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
