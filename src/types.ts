export type Difficulty = "Easy" | "Medium" | "Hard";

export type Platform = "LeetCode" | "牛客网";

export type AppView =
  | "home"
  | "hot200"
  | "leetcode"
  | "nowcoder"
  | "practice"
  | "mock"
  | "patterns"
  | "library"
  | "agent";

export type LeetCodeTarget = {
  slug: string;
  title?: string;
  difficulty?: Difficulty;
  paidOnly?: boolean;
  questionNumber?: string;
  isFavorite?: boolean;
  source?: "list" | "daily" | "hot200";
};

export type JavaMethodSpec = {
  name: string;
  paramTypes: string[];
  returnType: string;
};

export type JavaJudgeSpec = {
  kind: "method" | "design" | "codec" | "lca" | "linkedCycle" | "intersection";
  className: string;
  methodName?: string;
  paramTypes?: string[];
  returnType?: string;
  mutatedParam?: number;
  outputNodeIndex?: boolean;
  constructorParamTypes?: string[];
  methods?: JavaMethodSpec[];
};

export type ProblemTest = {
  label: string;
  input: unknown[];
  expected: unknown;
};

export type CompareMode =
  | "exact"
  | "float"
  | "unorderedDeep"
  | "unorderedOuter"
  | "accountsMerge"
  | "topoOrder"
  | "edgePairs"
  | "alienOrder";

export type ProblemBrief = {
  prompt: string;
  steps: string[];
  pitfall: string;
  insight: string;
  time: string;
  space: string;
};

export type Topic = {
  id: string;
  title: string;
  difficulty: Difficulty;
  platform: Platform;
  tags: string[];
  prompt: string;
  starterCode: string;
  functionName: string;
  hint: string;
  externalUrl: string;
  canonicalSolution: string;
  explanation: string;
  patternId: string;
  pattern: string;
  frequency: "极高" | "很高" | "高频";
  timeLimitMinutes: number;
  clarifyQuestions: string[];
  recognitionCues: string[];
  bruteForce: string;
  approachTitle: string;
  approachSteps: string[];
  timeComplexity: string;
  spaceComplexity: string;
  oralPitch: string[];
  pitfalls: string[];
  followUps: Array<{
    question: string;
    answer: string;
  }>;
  slug?: string;
  questionNumber?: number;
  paidOnly?: boolean;
  judge?: JavaJudgeSpec;
  tests?: ProblemTest[];
  compare?: CompareMode;
  brief?: ProblemBrief;
};

export type GeneratedStudy = {
  topicId: string;
  explanation: string;
  videoScript: string;
  generatedAt: number;
};

export type VideoAsset = {
  topicId: string;
  filename: string;
  sizeBytes: number;
  durationSeconds: number;
  createdAt: number;
  hasAudio?: boolean;
  narrationVoice?: string;
  audioProvider?: "azure" | "openai" | "system";
  renderVersion?: number;
  width?: number;
  height?: number;
  bvid?: string;
};

export type VideoSource = {
  topicId: string;
  bvid?: string;
  page?: number;
  title?: string;
  durationSeconds?: number;
  localFilename?: string;
  updatedAt?: number;
};

export type RemoteProblem = {
  id: string;
  remoteId: string;
  title: string;
  difficulty: Difficulty;
  platform: Platform;
  tags: string[];
  externalUrl: string;
  paidOnly: boolean;
  progress: string;
};

export type RemoteProblemDetail = {
  id: string;
  title: string;
  prompt: string;
  starterCode: string;
  langSlug: string;
  questionId: string;
  functionName: string;
  hints: string[];
  externalUrl: string;
  canLocalRun: boolean;
};

export type Submission = {
  id: string;
  topicId: string;
  code: string;
  passed: boolean;
  passedCount: number;
  totalCount: number;
  durationMs: number;
  output: string;
  createdAt: number;
};

export type Confidence = "again" | "hard" | "good" | "easy";

export type LearningStatus = "new" | "learning" | "reviewing" | "mastered";

export type Hot200Status = "todo" | "doing" | "done";

export type TopicProgress = {
  status: LearningStatus;
  attempts: number;
  passes: number;
  lastPracticedAt: number | null;
  lastPassedAt: number | null;
  nextReviewAt: number | null;
  confidence: Confidence | null;
  oralReady: boolean;
};

export type TrainingSession = {
  id: string;
  topicId: string;
  kind: "focused" | "mock" | "review";
  passed: boolean;
  durationSeconds: number;
  rating: Confidence;
  completedAt: number;
};

export type LearningProfile = {
  targetDays: number;
  dailyMinutes: number;
  level: "foundation" | "improve" | "sprint";
  focusPatterns: string[];
  createdAt: number;
};

export type ArchivedSolutionDiagram = {
  title: string;
  xml: string;
};

export type ArchivedSolutionNote = {
  id: string;
  topicId: string;
  title: string;
  content: string;
  diagrams: ArchivedSolutionDiagram[];
  createdAt: number;
  sessionId?: string;
};

export type ArchivedSolutionNoteInput = {
  topicId: string;
  title: string;
  content: string;
  diagrams?: ArchivedSolutionDiagram[];
  sessionId?: string;
};

export type AppSnapshot = {
  submissions: Submission[];
  solvedIds: string[];
  bookmarks: string[];
  notes: Record<string, string>;
  archivedNotes: Record<string, ArchivedSolutionNote[]>;
  studies: Record<string, GeneratedStudy>;
  videos: Record<string, VideoAsset>;
  failedReviewIds: string[];
  totalFocusSeconds: number;
  streakDays: number;
  progress: Record<string, TopicProgress>;
  sessions: TrainingSession[];
  profile: LearningProfile;
  hot200Progress: Record<string, Hot200Status>;
};
