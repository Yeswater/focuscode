import type { RunnerResult } from "../lib/runner";

export type AgentProblemSnapshot = {
  kind: "problem" | "page";
  platform: "local";
  topicId: string;
  title: string;
  difficulty: string;
  pattern: string;
  prompt: string;
  clarifyQuestions: string[];
  starterCode: string;
  code: string;
  revision: number;
  lastRun: RunnerResult | null;
  capabilities: {
    localRun: boolean;
    applyEdit: boolean;
    referenceSolution: boolean;
  };
};

export type AgentLearningHistory = {
  progress: {
    status: string;
    attempts: number;
    passes: number;
    confidence: string | null;
    nextReviewAt: number | null;
  } | null;
  recentSessions: Array<{
    kind: string;
    passed: boolean;
    durationSeconds: number;
    rating: string;
    completedAt: number;
  }>;
  needsReview: boolean;
  note: string | null;
};

export type AgentReferenceSection =
  | "approach"
  | "complexity"
  | "pitfalls"
  | "solution";

export interface AgentSurface {
  getProblem(): AgentProblemSnapshot;
  runSamples(code: string): Promise<RunnerResult>;
  getHistory(): AgentLearningHistory;
  getReference(section: AgentReferenceSection): string | null;
  applyProposal(proposal: import("./types").AgentCodeProposal):
    | { status: "applied"; message?: string }
    | { status: "conflict" | "error"; message: string };
  undoProposal(proposal: import("./types").AgentCodeProposal):
    | { status: "undone"; message?: string }
    | { status: "conflict" | "error"; message: string };
}
