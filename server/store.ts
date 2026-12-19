import fs from "node:fs/promises";
import path from "node:path";

const dataFile = path.join(process.cwd(), "focuscode-data.json");

export type McpSubmission = {
  topicId: string;
  code: string;
  passed: boolean;
  durationMs: number;
  createdAt: number;
  id?: string;
  passedCount?: number;
  totalCount?: number;
  output?: string;
};

export type McpStore = {
  submissions: McpSubmission[];
  explanations: Record<string, string>;
  notes: Record<string, string>;
  studies: Record<string, { explanation: string; videoScript: string; generatedAt: number }>;
  videos: Record<string, {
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
  }>;
  nowCoderJudgeRequests: Array<{
    paperId: string;
    userKey: string;
    url: string;
    createdAt: number;
  }>;
  platformProblems: Array<{
    remoteId: string;
    title: string;
    difficulty: "Easy" | "Medium" | "Hard";
    platform: "LeetCode";
    tags: string[];
    externalUrl: string;
    paidOnly: boolean;
    progress: string;
    syncedAt: number;
  }>;
};

const initialStore: McpStore = {
  submissions: [],
  explanations: {},
  notes: {},
  studies: {},
  videos: {},
  nowCoderJudgeRequests: [],
  platformProblems: [],
};

export async function readStore(): Promise<McpStore> {
  try {
    const raw = await fs.readFile(dataFile, "utf8");
    const parsed = JSON.parse(raw) as Partial<McpStore>;
    return {
      ...initialStore,
      ...parsed,
      studies: parsed.studies ?? {},
      videos: parsed.videos ?? {},
      nowCoderJudgeRequests: parsed.nowCoderJudgeRequests ?? [],
      platformProblems: parsed.platformProblems ?? [],
    };
  } catch {
    return initialStore;
  }
}

export async function writeStore(store: McpStore) {
  await fs.writeFile(dataFile, JSON.stringify(store, null, 2), "utf8");
}
