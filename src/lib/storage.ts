import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type {
  AppSnapshot,
  ArchivedSolutionNote,
  ArchivedSolutionNoteInput,
  Confidence,
  GeneratedStudy,
  LearningProfile,
  TopicProgress,
  TrainingSession,
  VideoAsset,
} from "../types";
import { hot200Problems } from "../data/hot200";
import {
  clearArea,
  loadDocument,
  loadLegacySnapshot,
  resetLearningRecovery,
  retryPendingPersistence,
  saveDocument,
  subscribePersistenceIssues,
} from "./persistence";
import {
  addArchivedSolutionNote,
  createArchivedSolutionNote,
  normalizeArchivedNotes,
  removeArchivedSolutionNote,
  updateArchivedSolutionNote,
  upsertReflectionNote,
} from "./solution-notes";
import { createTopicProgress, getNextReviewAt, getStreak } from "./training";
import { normalizeProblemId } from "./problem-identity";

const LEARNING_DOCUMENT = "snapshot";
const GENERATED_DOCUMENT = "generated";

export type DurableSnapshot = Omit<AppSnapshot, "studies" | "videos">;
export type GeneratedCache = Pick<AppSnapshot, "studies" | "videos">;

const defaultProfile: LearningProfile = {
  targetDays: 14,
  dailyMinutes: 45,
  level: "improve",
  focusPatterns: ["hash", "sliding-window", "dp"],
  createdAt: Date.now(),
};

export function createInitialDurableSnapshot(): DurableSnapshot {
  return {
    submissions: [],
    notes: {},
    failedReviewIds: [],
    totalFocusSeconds: 0,
    streakDays: 0,
    progress: {},
    sessions: [],
    profile: { ...defaultProfile, focusPatterns: [...defaultProfile.focusPatterns] },
  };
}

function createEmptyGeneratedCache(): GeneratedCache {
  return { studies: {}, videos: {} };
}

function normalizeProfile(value: Partial<LearningProfile> | undefined) {
  const allowedDays = [3, 7, 14, 30];
  const allowedMinutes = [30, 45, 60, 90];
  return {
    targetDays: allowedDays.includes(Number(value?.targetDays))
      ? Number(value?.targetDays)
      : defaultProfile.targetDays,
    dailyMinutes: allowedMinutes.includes(Number(value?.dailyMinutes))
      ? Number(value?.dailyMinutes)
      : defaultProfile.dailyMinutes,
    level:
      value?.level === "foundation" ||
      value?.level === "improve" ||
      value?.level === "sprint"
        ? value.level
        : defaultProfile.level,
    focusPatterns: Array.isArray(value?.focusPatterns)
      ? value.focusPatterns.filter((item): item is string => typeof item === "string")
      : [...defaultProfile.focusPatterns],
    createdAt:
      typeof value?.createdAt === "number"
        ? value.createdAt
        : defaultProfile.createdAt,
  } satisfies LearningProfile;
}

type LegacySnapshot = Omit<Partial<AppSnapshot>, "notes"> & {
  solvedIds?: unknown;
  bookmarks?: unknown;
  archivedNotes?: unknown;
  hot200Progress?: Record<string, "todo" | "doing" | "done">;
  notes?: unknown;
};

const hot200ProblemByQuestionNumber = new Map(
  hot200Problems.map((problem) => [problem.questionNumber, problem] as const),
);

function mergeProgress(
  current: TopicProgress | undefined,
  incoming: TopicProgress,
): TopicProgress {
  if (!current) return incoming;
  return {
    ...current,
    status:
      current.status === "mastered" || incoming.status === "mastered"
        ? "mastered"
        : current.status === "reviewing" || incoming.status === "reviewing"
          ? "reviewing"
          : current.status === "learning" || incoming.status === "learning"
            ? "learning"
            : "new",
    attempts: Math.max(current.attempts, incoming.attempts),
    passes: Math.max(current.passes, incoming.passes),
    lastPracticedAt:
      Math.max(current.lastPracticedAt ?? 0, incoming.lastPracticedAt ?? 0) ||
      null,
    lastPassedAt:
      Math.max(current.lastPassedAt ?? 0, incoming.lastPassedAt ?? 0) || null,
    nextReviewAt:
      current.nextReviewAt == null
        ? incoming.nextReviewAt
        : incoming.nextReviewAt == null
          ? current.nextReviewAt
          : Math.min(current.nextReviewAt, incoming.nextReviewAt),
    confidence: current.confidence ?? incoming.confidence,
    oralReady: current.oralReady || incoming.oralReady,
  };
}

function migrateNotes(parsed: LegacySnapshot): Record<string, ArchivedSolutionNote[]> {
  const result: Record<string, ArchivedSolutionNote[]> = {};
  function append(key: string, notes: ArchivedSolutionNote[]) {
    const problemId = normalizeProblemId(key);
    const existing = result[problemId] ?? [];
    const seen = new Set(existing.map((note) => note.id));
    result[problemId] = [
      ...existing,
      ...notes
        .filter((note) => !seen.has(note.id))
        .map((note) => ({ ...note, topicId: problemId })),
    ].sort((left, right) => right.createdAt - left.createdAt);
  }

  if (parsed.notes && typeof parsed.notes === "object") {
    for (const [key, value] of Object.entries(parsed.notes)) {
      if (Array.isArray(value)) {
        const normalized = normalizeArchivedNotes({ [key]: value })[key] ?? [];
        append(key, normalized);
        continue;
      }
      if (typeof value === "string" && value.trim()) {
        const problemId = normalizeProblemId(key);
        append(key, [
          {
            id: `reflection:${problemId}`,
            topicId: problemId,
            kind: "reflection",
            title: "复盘笔记",
            content: value.trim(),
            diagrams: [],
            createdAt: 0,
            updatedAt: 0,
          },
        ]);
      }
    }
  }

  if (parsed.archivedNotes && typeof parsed.archivedNotes === "object") {
    const normalized = normalizeArchivedNotes(parsed.archivedNotes);
    for (const [key, notes] of Object.entries(normalized)) {
      append(
        key,
        notes.map((note) => ({
          ...note,
          topicId: normalizeProblemId(key),
          kind: note.kind ?? "solution",
        })),
      );
    }
  }

  return result;
}

export function normalizeDurableSnapshot(
  parsed: LegacySnapshot,
): DurableSnapshot {
  const initial = createInitialDurableSnapshot();
  const solvedIds = Array.isArray(parsed.solvedIds) ? parsed.solvedIds : [];
  const failedReviewIds = Array.isArray(parsed.failedReviewIds)
    ? parsed.failedReviewIds
    : [];
  const progress: Record<string, TopicProgress> = {};
  const now = Date.now();

  function putProgress(rawKey: string, value: TopicProgress) {
    const key = normalizeProblemId(rawKey);
    progress[key] = mergeProgress(progress[key], value);
  }

  for (const [key, value] of Object.entries(parsed.progress ?? {})) {
    putProgress(key, value);
  }
  for (const rawId of solvedIds) {
    if (typeof rawId !== "string") continue;
    putProgress(rawId, {
      ...createTopicProgress(),
      status: "reviewing",
      attempts: 1,
      passes: 1,
      lastPracticedAt: now,
      lastPassedAt: now,
      nextReviewAt: now + 3 * 24 * 60 * 60 * 1000,
    });
  }
  for (const rawId of failedReviewIds) {
    if (typeof rawId !== "string") continue;
    putProgress(rawId, {
      ...createTopicProgress(),
      status: "learning",
      attempts: 1,
      lastPracticedAt: now,
      nextReviewAt: now,
    });
  }
  if (parsed.hot200Progress && typeof parsed.hot200Progress === "object") {
    for (const [questionNumber, status] of Object.entries(
      parsed.hot200Progress,
    )) {
      if (status !== "doing" && status !== "done") continue;
      const problem = hot200ProblemByQuestionNumber.get(Number(questionNumber));
      if (!problem?.localTopicId) continue;
      putProgress(problem.localTopicId, {
        ...createTopicProgress(),
        status: status === "done" ? "reviewing" : "learning",
        attempts: 1,
        passes: status === "done" ? 1 : 0,
        lastPracticedAt: now,
        lastPassedAt: status === "done" ? now : null,
        nextReviewAt: status === "done" ? now + 3 * 24 * 60 * 60 * 1000 : now,
      });
    }
  }

  return {
    ...initial,
    submissions: Array.isArray(parsed.submissions)
      ? parsed.submissions.map((submission) => ({
          ...submission,
          topicId: normalizeProblemId(submission.topicId),
        }))
      : [],
    notes: migrateNotes(parsed),
    failedReviewIds: Array.from(
      new Set(
        failedReviewIds
          .filter((id): id is string => typeof id === "string")
          .map(normalizeProblemId),
      ),
    ),
    totalFocusSeconds: Number(parsed.totalFocusSeconds) || 0,
    progress,
    sessions: Array.isArray(parsed.sessions)
      ? parsed.sessions.map((session) => ({
          ...session,
          topicId: normalizeProblemId(session.topicId),
        }))
      : [],
    profile: normalizeProfile(parsed.profile),
  };
}

export function normalizeGeneratedCache(value: unknown): GeneratedCache {
  if (!value || typeof value !== "object") return createEmptyGeneratedCache();
  const parsed = value as Partial<GeneratedCache>;
  return {
    studies:
      parsed.studies && typeof parsed.studies === "object"
        ? parsed.studies
        : {},
    videos:
      parsed.videos && typeof parsed.videos === "object"
        ? parsed.videos
        : {},
  };
}

export function normalizeLegacySnapshot(value: unknown): AppSnapshot {
  const parsed =
    value && typeof value === "object" ? (value as LegacySnapshot) : {};
  return {
    ...normalizeDurableSnapshot(parsed),
    ...normalizeGeneratedCache(parsed),
  };
}

export function splitSnapshot(snapshot: AppSnapshot): {
  learning: DurableSnapshot;
  generated: GeneratedCache;
} {
  const { studies, videos, ...learning } = snapshot;
  return {
    learning: normalizeDurableSnapshot(learning),
    generated: normalizeGeneratedCache({ studies, videos }),
  };
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export type StorageState = {
  loading: boolean;
  saving: boolean;
  error: string | null;
  notice: string | null;
  recoveryRequired: boolean;
  retry: () => Promise<void>;
  resetRecovery: () => Promise<void>;
  dismissNotice: () => void;
  clearGeneratedCache: () => Promise<void>;
  generatedAssetCount: number;
};

export async function loadStoredAppData(): Promise<{
  learning: DurableSnapshot;
  generated: GeneratedCache;
  messages: string[];
}> {
  const learningResult = await loadDocument("learning", LEARNING_DOCUMENT);
  let learning: DurableSnapshot;
  let generated: GeneratedCache;
  let migratedLegacy = false;
  const messages: string[] = [];

  const legacy =
    learningResult.value === null ? await loadLegacySnapshot() : null;
  if (learningResult.value !== null) {
    learning = normalizeDurableSnapshot(
      learningResult.value as Partial<AppSnapshot>,
    );
    const generatedResult = await loadDocument("cache", GENERATED_DOCUMENT);
    generated = normalizeGeneratedCache(generatedResult.value);
    if (learningResult.recovered && learningResult.message) {
      messages.push(learningResult.message);
    }
    if (generatedResult.recovered && generatedResult.message) {
      messages.push(generatedResult.message);
    }
  } else if (legacy !== null) {
    const split = splitSnapshot(normalizeLegacySnapshot(legacy));
    learning = split.learning;
    generated = split.generated;
    await saveDocument("cache", GENERATED_DOCUMENT, generated);
    await saveDocument("learning", LEARNING_DOCUMENT, learning);
    migratedLegacy = true;
    messages.push("已迁移旧版学习记录，原文件仍保留作为备份。");
  } else {
    learning = createInitialDurableSnapshot();
    const generatedResult = await loadDocument("cache", GENERATED_DOCUMENT);
    generated = normalizeGeneratedCache(generatedResult.value);
    if (generatedResult.recovered && generatedResult.message) {
      messages.push(generatedResult.message);
    }
  }

  if (migratedLegacy && learningResult.recovered && learningResult.message) {
    messages.push(learningResult.message);
  }
  return { learning, generated, messages };
}

export function useSnapshot() {
  const [data, setData] = useState<{
    learning: DurableSnapshot;
    generated: GeneratedCache;
  }>(() => ({
    learning: createInitialDurableSnapshot(),
    generated: createEmptyGeneratedCache(),
  }));
  const [hydrated, setHydrated] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [recoveryRequired, setRecoveryRequired] = useState(false);
  const [pendingWrites, setPendingWrites] = useState(0);
  const savedLearningRef = useRef<DurableSnapshot | null>(null);
  const savedGeneratedRef = useRef<GeneratedCache | null>(null);
  const latestLearningRef = useRef(data.learning);
  const latestGeneratedRef = useRef(data.generated);
  latestLearningRef.current = data.learning;
  latestGeneratedRef.current = data.generated;

  const beginWrite = useCallback(() => {
    setPendingWrites((count) => count + 1);
  }, []);
  const endWrite = useCallback(() => {
    setPendingWrites((count) => Math.max(0, count - 1));
  }, []);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    setRecoveryRequired(false);
    try {
      const { learning, generated, messages } = await loadStoredAppData();
      savedLearningRef.current = learning;
      savedGeneratedRef.current = generated;
      setData({ learning, generated });
      setNotice(messages.length ? messages.join(" ") : null);
      setHydrated(true);
    } catch (reason) {
      const message = errorMessage(reason);
      setError(message);
      setRecoveryRequired(
        /损坏|恢复确认|可用备份|旧版学习记录/.test(message),
      );
      setHydrated(false);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(
    () =>
      subscribePersistenceIssues((message) => {
        setError(`本地偏好或草稿保存失败：${message}`);
      }),
    [],
  );

  useEffect(() => {
    if (!hydrated || savedLearningRef.current === data.learning) return;
    const target = data.learning;
    beginWrite();
    void saveDocument("learning", LEARNING_DOCUMENT, target)
      .then(() => {
        if (latestLearningRef.current === target) {
          savedLearningRef.current = target;
          setError(null);
        }
      })
      .catch((reason) => {
        if (latestLearningRef.current === target) {
          setError(`学习记录保存失败：${errorMessage(reason)}`);
        }
      })
      .finally(endWrite);
  }, [beginWrite, data.learning, endWrite, hydrated]);

  useEffect(() => {
    if (!hydrated || savedGeneratedRef.current === data.generated) return;
    const target = data.generated;
    beginWrite();
    void saveDocument("cache", GENERATED_DOCUMENT, target)
      .then(() => {
        if (latestGeneratedRef.current === target) {
          savedGeneratedRef.current = target;
        }
      })
      .catch((reason) => {
        if (latestGeneratedRef.current === target) {
          setError(`生成缓存保存失败：${errorMessage(reason)}`);
        }
      })
      .finally(endWrite);
  }, [beginWrite, data.generated, endWrite, hydrated]);

  const retry = useCallback(async () => {
    if (!hydrated) {
      await load();
      return;
    }
    setError(null);
    try {
      const learning = latestLearningRef.current;
      const generated = latestGeneratedRef.current;
      beginWrite();
      await saveDocument("learning", LEARNING_DOCUMENT, learning);
      savedLearningRef.current = learning;
      await saveDocument("cache", GENERATED_DOCUMENT, generated);
      savedGeneratedRef.current = generated;
      await retryPendingPersistence();
      setNotice("本地数据已重新保存。");
    } catch (reason) {
      setError(`重试保存失败：${errorMessage(reason)}`);
    } finally {
      endWrite();
    }
  }, [beginWrite, endWrite, hydrated, load]);

  const resetRecovery = useCallback(async () => {
    setLoading(true);
    try {
      try {
        const keys: string[] = [];
        for (let index = 0; index < window.localStorage.length; index += 1) {
          const key = window.localStorage.key(index);
          if (key?.startsWith("focuscode.")) keys.push(key);
        }
        for (const key of keys) window.localStorage.removeItem(key);
      } catch {
        // Legacy browser keys are best-effort; the durable store is reset below.
      }
      await resetLearningRecovery();
      savedLearningRef.current = null;
      savedGeneratedRef.current = null;
      await load();
      window.location.reload();
    } catch (reason) {
      setError(`重置学习数据失败：${errorMessage(reason)}`);
      setLoading(false);
    }
  }, [load]);

  const clearGeneratedCache = useCallback(async () => {
    try {
      await clearArea("cache");
      const empty = createEmptyGeneratedCache();
      savedGeneratedRef.current = empty;
      setData((current) => ({ ...current, generated: empty }));
      setNotice("生成缓存已清理，学习记录未受影响。");
    } catch (reason) {
      setError(`清理生成缓存失败：${errorMessage(reason)}`);
    }
  }, []);

  const dismissNotice = useCallback(() => setNotice(null), []);

  const snapshot = useMemo<AppSnapshot>(
    () => ({ ...data.learning, ...data.generated }),
    [data],
  );

  const updateLearning = useCallback(
    (update: (current: DurableSnapshot) => DurableSnapshot) => {
      setData((current) => ({
        ...current,
        learning: update(current.learning),
      }));
    },
    [],
  );

  const recordSubmission = useCallback(
    (input: Omit<AppSnapshot["submissions"][number], "id" | "createdAt">) => {
      updateLearning((current) => {
        const now = Date.now();
        const problemId = normalizeProblemId(input.topicId);
        const previous =
          current.progress[problemId] ?? createTopicProgress();
        const nextProgress = {
          ...previous,
          status: input.passed
            ? previous.status === "mastered"
              ? ("mastered" as const)
              : ("reviewing" as const)
            : ("learning" as const),
          attempts: previous.attempts + 1,
          passes: previous.passes + (input.passed ? 1 : 0),
          lastPracticedAt: now,
          lastPassedAt: input.passed ? now : previous.lastPassedAt,
          nextReviewAt: input.passed ? now + 24 * 60 * 60 * 1000 : now,
        };
        const next: DurableSnapshot = {
          ...current,
          submissions: [
            {
              ...input,
              topicId: problemId,
              id: crypto.randomUUID(),
              createdAt: now,
            },
            ...current.submissions,
          ].slice(0, 100),
          failedReviewIds: input.passed
            ? current.failedReviewIds.filter((id) => id !== problemId)
            : Array.from(new Set([...current.failedReviewIds, problemId])),
          totalFocusSeconds:
            current.totalFocusSeconds + Math.round(input.durationMs / 1000),
          progress: { ...current.progress, [problemId]: nextProgress },
        };
        return { ...next, streakDays: getStreak(next, now) };
      });
    },
    [updateLearning],
  );

  const archiveSolutionNote = useCallback(
    (input: ArchivedSolutionNoteInput) => {
      const problemId = normalizeProblemId(input.topicId);
      const note = createArchivedSolutionNote({
        ...input,
        topicId: problemId,
        kind: input.kind ?? "ai",
      });
      updateLearning((current) => ({
        ...current,
        notes: addArchivedSolutionNote(current.notes, note),
      }));
      return note;
    },
    [updateLearning],
  );

  const updateArchivedNote = useCallback(
    (note: ArchivedSolutionNote) => {
      const problemId = normalizeProblemId(note.topicId);
      updateLearning((current) => ({
        ...current,
        notes: updateArchivedSolutionNote(current.notes, {
          ...note,
          topicId: problemId,
        }),
      }));
    },
    [updateLearning],
  );

  const deleteArchivedNote = useCallback(
    (topicId: string, noteId: string) => {
      const problemId = normalizeProblemId(topicId);
      updateLearning((current) => ({
        ...current,
        notes: removeArchivedSolutionNote(current.notes, problemId, noteId),
      }));
    },
    [updateLearning],
  );

  const saveReflectionNote = useCallback(
    (problemId: string, content: string) => {
      const key = normalizeProblemId(problemId);
      updateLearning((current) => ({
        ...current,
        notes: upsertReflectionNote(current.notes, key, content),
      }));
    },
    [updateLearning],
  );

  const saveStudy = useCallback((study: GeneratedStudy) => {
    setData((current) => ({
      ...current,
      generated: {
        ...current.generated,
        studies: { ...current.generated.studies, [study.topicId]: study },
      },
    }));
  }, []);

  const saveVideo = useCallback((video: VideoAsset) => {
    setData((current) => ({
      ...current,
      generated: {
        ...current.generated,
        videos: { ...current.generated.videos, [video.topicId]: video },
      },
    }));
  }, []);

  const updateProfile = useCallback(
    (profile: Partial<LearningProfile>) => {
      updateLearning((current) => ({
        ...current,
        profile: normalizeProfile({ ...current.profile, ...profile }),
      }));
    },
    [updateLearning],
  );

  const completeTraining = useCallback(
    (input: {
      topicId: string;
      kind: TrainingSession["kind"];
      passed: boolean;
      durationSeconds: number;
      rating: Confidence;
      note?: string;
    }) => {
      updateLearning((current) => {
        const now = Date.now();
        const problemId = normalizeProblemId(input.topicId);
        const previous =
          current.progress[problemId] ?? createTopicProgress();
        const status =
          input.rating === "again"
            ? ("learning" as const)
            : input.rating === "hard"
              ? ("reviewing" as const)
              : input.rating === "good"
                ? previous.status === "mastered"
                  ? ("mastered" as const)
                  : ("reviewing" as const)
                : ("mastered" as const);
        const session: TrainingSession = {
          id: crypto.randomUUID(),
          topicId: problemId,
          kind: input.kind,
          passed: input.passed,
          durationSeconds: Math.max(1, input.durationSeconds),
          rating: input.rating,
          completedAt: now,
        };
        const notes =
          typeof input.note === "string"
            ? upsertReflectionNote(
                current.notes,
                problemId,
                input.note,
                session.id,
              )
            : current.notes;
        const next: DurableSnapshot = {
          ...current,
          notes,
          sessions: [session, ...current.sessions].slice(0, 200),
          totalFocusSeconds:
            current.totalFocusSeconds + session.durationSeconds,
          failedReviewIds: input.passed
            ? current.failedReviewIds.filter((id) => id !== problemId)
            : Array.from(new Set([...current.failedReviewIds, problemId])),
          progress: {
            ...current.progress,
            [problemId]: {
              ...previous,
              status,
              lastPracticedAt: now,
              lastPassedAt: input.passed ? now : previous.lastPassedAt,
              nextReviewAt: getNextReviewAt(input.rating, now),
              confidence: input.rating,
              oralReady:
                input.rating === "good" || input.rating === "easy"
                  ? true
                  : previous.oralReady,
            },
          },
        };
        return { ...next, streakDays: getStreak(next, now) };
      });
    },
    [updateLearning],
  );

  const generatedAssetCount =
    Object.keys(data.generated.studies).length +
    Object.keys(data.generated.videos).length;

  const storage: StorageState = {
    loading,
    saving: pendingWrites > 0,
    error,
    notice,
    recoveryRequired,
    retry,
    resetRecovery,
    dismissNotice,
    clearGeneratedCache,
    generatedAssetCount,
  };

  return {
    snapshot,
    storage,
    recordSubmission,
    saveReflectionNote,
    archiveSolutionNote,
    updateArchivedNote,
    deleteArchivedNote,
    saveStudy,
    saveVideo,
    updateProfile,
    completeTraining,
  };
}
