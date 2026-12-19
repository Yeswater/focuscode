import type {
  ArchivedSolutionDiagram,
  ArchivedSolutionNote,
  ArchivedSolutionNoteInput,
} from "../types";

export const MAX_ARCHIVED_NOTES_PER_TOPIC = 50;
export const MAX_ARCHIVED_NOTE_CHARS = 40_000;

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
  add(topicId);
  if (leetcodeSlug?.trim()) add(`remote:${leetcodeSlug.trim()}`);
  if (nowcoderUuid?.trim()) add(`nowcoder:${nowcoderUuid.trim()}`);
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
          createdAt:
            typeof note.createdAt === "number" && Number.isFinite(note.createdAt)
              ? note.createdAt
              : Date.now(),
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
    title: input.title.trim().slice(0, 120) || "解法笔记",
    content,
    diagrams: normalizeDiagrams(input.diagrams),
    createdAt: Date.now(),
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
