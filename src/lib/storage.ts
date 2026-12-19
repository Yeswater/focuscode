import { useCallback, useEffect, useState } from "react";
import type {
  AppSnapshot,
  Confidence,
  GeneratedStudy,
  Hot200Status,
  LearningProfile,
  TrainingSession,
} from "../types";
import {
  createTopicProgress,
  getNextReviewAt,
  getStreak,
} from "./training";
import { invokeNative, isTauriRuntime } from "./runtime";

const key = "focuscode.snapshot.v1";

const defaultProfile: LearningProfile = {
  targetDays: 14,
  dailyMinutes: 45,
  level: "improve",
  focusPatterns: ["hash", "sliding-window", "dp"],
  createdAt: Date.now(),
};

function createInitialSnapshot(): AppSnapshot {
  return {
    submissions: [],
    solvedIds: [],
    bookmarks: [],
    notes: {},
    studies: {},
    videos: {},
    failedReviewIds: [],
    totalFocusSeconds: 0,
    streakDays: 0,
    progress: {},
    sessions: [],
    profile: { ...defaultProfile, focusPatterns: [...defaultProfile.focusPatterns] },
    hot200Progress: {},
  };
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

function normalizeSnapshot(parsed: Partial<AppSnapshot>): AppSnapshot {
  const initial = createInitialSnapshot();
  const solvedIds = Array.isArray(parsed.solvedIds) ? parsed.solvedIds : [];
  const failedReviewIds = Array.isArray(parsed.failedReviewIds)
    ? parsed.failedReviewIds
    : [];
  const progress = { ...(parsed.progress ?? {}) };
  const now = Date.now();

  for (const topicId of solvedIds) {
    if (!progress[topicId]) {
      progress[topicId] = {
        ...createTopicProgress(),
        status: "reviewing",
        attempts: 1,
        passes: 1,
        lastPracticedAt: now,
        lastPassedAt: now,
        nextReviewAt: now + 3 * 24 * 60 * 60 * 1000,
      };
    }
  }
  for (const topicId of failedReviewIds) {
    if (!progress[topicId]) {
      progress[topicId] = {
        ...createTopicProgress(),
        status: "learning",
        attempts: 1,
        lastPracticedAt: now,
        nextReviewAt: now,
      };
    }
  }

  return {
    ...initial,
    ...parsed,
    submissions: Array.isArray(parsed.submissions) ? parsed.submissions : [],
    solvedIds,
    bookmarks: Array.isArray(parsed.bookmarks) ? parsed.bookmarks : [],
    notes: parsed.notes ?? {},
    studies: parsed.studies ?? {},
    videos: parsed.videos ?? {},
    failedReviewIds,
    totalFocusSeconds: Number(parsed.totalFocusSeconds) || 0,
    progress,
    sessions: Array.isArray(parsed.sessions) ? parsed.sessions : [],
    profile: normalizeProfile(parsed.profile),
    hot200Progress: parsed.hot200Progress ?? {},
  };
}

function load(): AppSnapshot {
  const initial = createInitialSnapshot();
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return initial;
    return normalizeSnapshot(JSON.parse(raw) as Partial<AppSnapshot>);
  } catch {
    return initial;
  }
}

export function useSnapshot() {
  const native = isTauriRuntime();
  const [snapshot, setSnapshot] = useState<AppSnapshot>(() => load());
  const [hydrated, setHydrated] = useState(!native);

  useEffect(() => {
    if (!native) return;
    let cancelled = false;
    void invokeNative<Partial<AppSnapshot> | null>("load_snapshot")
      .then((parsed) => {
        if (!cancelled && parsed) setSnapshot(normalizeSnapshot(parsed));
      })
      .catch(() => undefined)
      .finally(() => {
        if (!cancelled) setHydrated(true);
      });
    return () => {
      cancelled = true;
    };
  }, [native]);

  useEffect(() => {
    if (!hydrated) return;
    if (native) {
      void invokeNative("save_snapshot", { snapshot }).catch(() => undefined);
    } else {
      localStorage.setItem(key, JSON.stringify(snapshot));
    }
  }, [hydrated, native, snapshot]);

  const recordSubmission = useCallback(
    (
      input: Omit<AppSnapshot["submissions"][number], "id" | "createdAt">,
    ) => {
      setSnapshot((current) => {
        const now = Date.now();
        const previous =
          current.progress[input.topicId] ?? createTopicProgress();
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
        const next: AppSnapshot = {
          ...current,
          submissions: [
            { ...input, id: crypto.randomUUID(), createdAt: now },
            ...current.submissions,
          ].slice(0, 100),
          solvedIds: input.passed
            ? Array.from(new Set([...current.solvedIds, input.topicId]))
            : current.solvedIds,
          failedReviewIds: input.passed
            ? current.failedReviewIds.filter((id) => id !== input.topicId)
            : Array.from(new Set([...current.failedReviewIds, input.topicId])),
          totalFocusSeconds:
            current.totalFocusSeconds + Math.round(input.durationMs / 1000),
          progress: { ...current.progress, [input.topicId]: nextProgress },
        };
        return { ...next, streakDays: getStreak(next, now) };
      });
    },
    [],
  );

  const toggleBookmark = useCallback((topicId: string) => {
    setSnapshot((current) => ({
      ...current,
      bookmarks: current.bookmarks.includes(topicId)
        ? current.bookmarks.filter((id) => id !== topicId)
        : [...current.bookmarks, topicId],
    }));
  }, []);

  const saveNote = useCallback((topicId: string, note: string) => {
    setSnapshot((current) => ({
      ...current,
      notes: { ...current.notes, [topicId]: note },
    }));
  }, []);

  const saveStudy = useCallback((study: GeneratedStudy) => {
    setSnapshot((current) => ({
      ...current,
      studies: { ...current.studies, [study.topicId]: study },
    }));
  }, []);

  const saveVideo = useCallback((video: AppSnapshot["videos"][string]) => {
    setSnapshot((current) => ({
      ...current,
      videos: { ...current.videos, [video.topicId]: video },
    }));
  }, []);

  const markReviewed = useCallback((topicId: string) => {
    setSnapshot((current) => {
      const now = Date.now();
      const previous = current.progress[topicId] ?? createTopicProgress();
      const next: AppSnapshot = {
        ...current,
        failedReviewIds: current.failedReviewIds.filter((id) => id !== topicId),
        solvedIds: Array.from(new Set([...current.solvedIds, topicId])),
        progress: {
          ...current.progress,
          [topicId]: {
            ...previous,
            status: "mastered",
            lastPracticedAt: now,
            lastPassedAt: previous.lastPassedAt ?? now,
            nextReviewAt: now + 7 * 24 * 60 * 60 * 1000,
            confidence: "easy",
            oralReady: true,
          },
        },
      };
      return { ...next, streakDays: getStreak(next, now) };
    });
  }, []);

  const updateProfile = useCallback((profile: Partial<LearningProfile>) => {
    setSnapshot((current) => ({
      ...current,
      profile: normalizeProfile({ ...current.profile, ...profile }),
    }));
  }, []);

  const completeTraining = useCallback(
    (input: {
      topicId: string;
      kind: TrainingSession["kind"];
      passed: boolean;
      durationSeconds: number;
      rating: Confidence;
      note?: string;
    }) => {
      setSnapshot((current) => {
        const now = Date.now();
        const previous =
          current.progress[input.topicId] ?? createTopicProgress();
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
          topicId: input.topicId,
          kind: input.kind,
          passed: input.passed,
          durationSeconds: Math.max(1, input.durationSeconds),
          rating: input.rating,
          completedAt: now,
        };
        const notes =
          typeof input.note === "string"
            ? { ...current.notes, [input.topicId]: input.note }
            : current.notes;
        const next: AppSnapshot = {
          ...current,
          notes,
          sessions: [session, ...current.sessions].slice(0, 200),
          totalFocusSeconds:
            current.totalFocusSeconds + session.durationSeconds,
          solvedIds: input.passed
            ? Array.from(new Set([...current.solvedIds, input.topicId]))
            : current.solvedIds,
          failedReviewIds: input.passed
            ? current.failedReviewIds.filter((id) => id !== input.topicId)
            : Array.from(new Set([...current.failedReviewIds, input.topicId])),
          progress: {
            ...current.progress,
            [input.topicId]: {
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
    [],
  );

  const setHot200Status = useCallback(
    (questionNumber: number, status: Hot200Status) => {
      setSnapshot((current) => ({
        ...current,
        hot200Progress: {
          ...current.hot200Progress,
          [String(questionNumber)]: status,
        },
      }));
    },
    [],
  );

  return {
    snapshot,
    recordSubmission,
    toggleBookmark,
    saveNote,
    saveStudy,
    saveVideo,
    markReviewed,
    updateProfile,
    completeTraining,
    setHot200Status,
  };
}
