import type {
  ArchivedSolutionAsset,
  ArchivedSolutionDiagram,
  ArchivedSolutionNote,
  ArchivedSolutionNoteInput,
} from "../types";
import { leetcodeProblemId, nowcoderProblemId } from "./problem-identity";

export const MAX_ARCHIVED_NOTES_PER_TOPIC = 50;
export const MAX_ARCHIVED_NOTE_CHARS = 40_000;
export const MAX_SOLUTION_ASSETS_PER_NOTE = 24;
export const MAX_SOLUTION_ASSET_DATA_URL_CHARS = 1_500_000;
export const MAX_SOLUTION_ASSETS_TOTAL_CHARS = 4_000_000;

const SOLUTION_ASSET_PATH = /^assets\/[A-Za-z0-9][A-Za-z0-9._-]*\.png$/;
const PNG_DATA_URL = /^data:image\/png;base64,[A-Za-z0-9+/=]+$/;

export type SolutionNoteKeysInput = {
  topicId?: string | null;
  leetcodeSlug?: string | null;
  nowcoderUuid?: string | null;
};

export function solutionNoteStorageKeys({
  topicId,
  leetcodeSlug,
  nowcoderUuid,
}: SolutionNoteKeysInput): string[] {
  const keys: string[] = [];
  const add = (value?: string | null) => {
    const key = value?.trim();
    if (key && !keys.includes(key)) keys.push(key);
  };
  if (leetcodeSlug?.trim()) add(leetcodeProblemId(leetcodeSlug));
  if (nowcoderUuid?.trim()) add(nowcoderProblemId(nowcoderUuid));
  add(topicId);
  if (leetcodeSlug?.trim()) add(`remote:${leetcodeSlug.trim()}`);
  return keys;
}

export function collectArchivedSolutionNotes(
  current: Record<string, ArchivedSolutionNote[]>,
  keys: Iterable<string>,
): ArchivedSolutionNote[] {
  const seen = new Set<string>();
  const notes: ArchivedSolutionNote[] = [];
  for (const key of keys) {
    for (const note of current[key] ?? []) {
      if (seen.has(note.id)) continue;
      seen.add(note.id);
      notes.push(note.topicId === key ? note : { ...note, topicId: key });
    }
  }
  return notes.sort((left, right) => right.createdAt - left.createdAt);
}

export function isAiSolutionNote(note: ArchivedSolutionNote) {
  return note.kind !== "reflection";
}

export function collectAiSolutionNotes(
  current: Record<string, ArchivedSolutionNote[]>,
  keys: Iterable<string>,
): ArchivedSolutionNote[] {
  return collectArchivedSolutionNotes(current, keys).filter(isAiSolutionNote);
}

function normalizeDiagrams(value: unknown): ArchivedSolutionDiagram[] {
  if (!Array.isArray(value)) return [];
  return value.flatMap((item) => {
    if (!item || typeof item !== "object") return [];
    const diagram = item as Partial<ArchivedSolutionDiagram>;
    if (typeof diagram.xml !== "string" || !diagram.xml.includes("<mxfile")) {
      return [];
    }
    return [
      {
        title:
          typeof diagram.title === "string" && diagram.title.trim()
            ? diagram.title.trim().slice(0, 120)
            : "题解图示",
        xml: diagram.xml,
      },
    ];
  });
}

export function normalizeSolutionAssets(
  value: unknown,
): ArchivedSolutionAsset[] {
  if (!Array.isArray(value)) return [];
  const assets: ArchivedSolutionAsset[] = [];
  const seenPaths = new Set<string>();
  let totalChars = 0;
  for (const item of value) {
    if (assets.length >= MAX_SOLUTION_ASSETS_PER_NOTE) break;
    if (!item || typeof item !== "object") continue;
    const asset = item as Partial<ArchivedSolutionAsset>;
    const path = typeof asset.path === "string" ? asset.path.trim() : "";
    const dataUrl =
      typeof asset.dataUrl === "string" ? asset.dataUrl.trim() : "";
    if (!SOLUTION_ASSET_PATH.test(path) || seenPaths.has(path)) continue;
    if (
      asset.mimeType !== "image/png" ||
      !PNG_DATA_URL.test(dataUrl) ||
      dataUrl.length > MAX_SOLUTION_ASSET_DATA_URL_CHARS
    ) {
      continue;
    }
    if (totalChars + dataUrl.length > MAX_SOLUTION_ASSETS_TOTAL_CHARS) break;
    totalChars += dataUrl.length;
    seenPaths.add(path);
    const diagramIndex =
      typeof asset.diagramIndex === "number" &&
      Number.isInteger(asset.diagramIndex) &&
      asset.diagramIndex >= 0
        ? asset.diagramIndex
        : undefined;
    const pageIndex =
      typeof asset.pageIndex === "number" &&
      Number.isInteger(asset.pageIndex) &&
      asset.pageIndex >= 0
        ? asset.pageIndex
        : undefined;
    const width =
      typeof asset.width === "number" &&
      Number.isFinite(asset.width) &&
      asset.width > 0
        ? asset.width
        : undefined;
    const height =
      typeof asset.height === "number" &&
      Number.isFinite(asset.height) &&
      asset.height > 0
        ? asset.height
        : undefined;
    assets.push({
      path,
      mimeType: "image/png",
      dataUrl,
      title:
        typeof asset.title === "string" && asset.title.trim()
          ? asset.title.trim().slice(0, 120)
          : "题解图示",
      ...(diagramIndex === undefined ? {} : { diagramIndex }),
      ...(pageIndex === undefined ? {} : { pageIndex }),
      ...(typeof asset.pageId === "string" && asset.pageId.trim()
        ? { pageId: asset.pageId.trim() }
        : {}),
      ...(width === undefined ? {} : { width }),
      ...(height === undefined ? {} : { height }),
    });
  }
  return assets;
}

function normalizeKind(value: unknown): ArchivedSolutionNote["kind"] {
  return value === "reflection" || value === "ai" || value === "solution"
    ? value
    : undefined;
}

/** Sanitize notes loaded from storage; unknown or corrupt entries are dropped. */
export function normalizeArchivedNotes(
  value: unknown,
): Record<string, ArchivedSolutionNote[]> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: Record<string, ArchivedSolutionNote[]> = {};
  for (const [topicId, list] of Object.entries(
    value as Record<string, unknown>,
  )) {
    if (!Array.isArray(list)) continue;
    const notes = list.flatMap((item) => {
      if (!item || typeof item !== "object") return [];
      const note = item as Partial<ArchivedSolutionNote>;
      if (typeof note.id !== "string" || typeof note.content !== "string") {
        return [];
      }
      const content = note.content.slice(0, MAX_ARCHIVED_NOTE_CHARS);
      if (!content.trim()) return [];
      return [
        {
          id: note.id,
          topicId,
          title:
            typeof note.title === "string" && note.title.trim()
              ? note.title.trim().slice(0, 120)
              : "解法笔记",
          content,
          diagrams: normalizeDiagrams(note.diagrams),
          assets: normalizeSolutionAssets(note.assets),
          createdAt:
            typeof note.createdAt === "number" && Number.isFinite(note.createdAt)
              ? note.createdAt
              : Date.now(),
          kind: normalizeKind(note.kind),
          updatedAt:
            typeof note.updatedAt === "number" &&
            Number.isFinite(note.updatedAt)
              ? note.updatedAt
              : undefined,
          sessionId:
            typeof note.sessionId === "string" ? note.sessionId : undefined,
        },
      ];
    });
    if (notes.length > 0) {
      result[topicId] = notes.slice(0, MAX_ARCHIVED_NOTES_PER_TOPIC);
    }
  }
  return result;
}

export function createArchivedSolutionNote(
  input: ArchivedSolutionNoteInput,
): ArchivedSolutionNote {
  const random =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
  const content = input.content.trim().slice(0, MAX_ARCHIVED_NOTE_CHARS);
  if (!input.topicId || !content) {
    throw new Error("归档笔记缺少题目或内容。");
  }
  return {
    id: random,
    topicId: input.topicId,
    kind: input.kind ?? "solution",
    title: input.title.trim().slice(0, 120) || "解法笔记",
    content,
    diagrams: normalizeDiagrams(input.diagrams),
    assets: normalizeSolutionAssets(input.assets),
    createdAt: Date.now(),
    updatedAt: Date.now(),
    sessionId: input.sessionId,
  };
}

export function addArchivedSolutionNote(
  current: Record<string, ArchivedSolutionNote[]>,
  note: ArchivedSolutionNote,
): Record<string, ArchivedSolutionNote[]> {
  return {
    ...current,
    [note.topicId]: [note, ...(current[note.topicId] ?? [])].slice(
      0,
      MAX_ARCHIVED_NOTES_PER_TOPIC,
    ),
  };
}

export function removeArchivedSolutionNote(
  current: Record<string, ArchivedSolutionNote[]>,
  topicId: string,
  noteId: string,
): Record<string, ArchivedSolutionNote[]> {
  const remaining = (current[topicId] ?? []).filter(
    (note) => note.id !== noteId,
  );
  const next = { ...current };
  if (remaining.length > 0) next[topicId] = remaining;
  else delete next[topicId];
  return next;
}

export function updateArchivedSolutionNote(
  current: Record<string, ArchivedSolutionNote[]>,
  note: ArchivedSolutionNote,
): Record<string, ArchivedSolutionNote[]> {
  const list = current[note.topicId] ?? [];
  const existing = list.find((item) => item.id === note.id);
  if (!existing) return current;
  const content = note.content.trim().slice(0, MAX_ARCHIVED_NOTE_CHARS);
  if (!content) return current;
  const updated: ArchivedSolutionNote = {
    ...note,
    title: note.title.trim().slice(0, 120) || existing.title,
    content,
    diagrams: normalizeDiagrams(note.diagrams),
    assets: normalizeSolutionAssets(note.assets),
    kind: normalizeKind(note.kind) ?? existing.kind,
    createdAt: existing.createdAt,
    updatedAt: Date.now(),
  };
  return {
    ...current,
    [note.topicId]: list.map((item) =>
      item.id === note.id ? updated : item,
    ),
  };
}

export function upsertReflectionNote(
  current: Record<string, ArchivedSolutionNote[]>,
  topicId: string,
  content: string,
  sessionId?: string,
): Record<string, ArchivedSolutionNote[]> {
  const trimmed = content.trim().slice(0, MAX_ARCHIVED_NOTE_CHARS);
  const list = current[topicId] ?? [];
  const existing = list.find((note) => note.kind === "reflection");
  const now = Date.now();
  if (!trimmed) {
    if (!existing) return current;
    const remaining = list.filter((note) => note.id !== existing.id);
    const next = { ...current };
    if (remaining.length > 0) next[topicId] = remaining;
    else delete next[topicId];
    return next;
  }
  const reflection: ArchivedSolutionNote = existing
    ? { ...existing, content: trimmed, updatedAt: now, sessionId }
    : {
        id: `reflection:${topicId}`,
        topicId,
        kind: "reflection",
        title: "复盘笔记",
        content: trimmed,
        diagrams: [],
        createdAt: now,
        updatedAt: now,
        sessionId,
      };
  const rest = list.filter((note) => note.id !== reflection.id);
  return {
    ...current,
    [topicId]: [reflection, ...rest].slice(0, MAX_ARCHIVED_NOTES_PER_TOPIC),
  };
}
