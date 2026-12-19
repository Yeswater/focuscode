export type AgentSessionMode = "coach" | "solution";

export type AgentSessionScope =
  | {
      kind: "topic";
      topicId: string;
      topicTitle: string;
    }
  | {
      kind: "page";
      pageId: string;
      pageTitle: string;
    };

export type AgentWorkspaceKind = "topic" | "page" | "custom";

export type AgentWorkspace = {
  schemaVersion: 1;
  id: string;
  name: string;
  kind: AgentWorkspaceKind;
  contextKey: string | null;
  contextTitle: string | null;
  createdAt: number;
  updatedAt: number;
  lastSessionId: string | null;
};

export type AgentToolCall = {
  id: string;
  name: string;
  arguments: string;
};

export type AgentToolDefinition = {
  name: string;
  description: string;
  parameters: Record<string, unknown>;
};

export type AgentMessage =
  | {
      role: "system" | "user" | "assistant";
      content: string;
      toolCalls?: AgentToolCall[];
      reasoning?: string;
    }
  | {
      role: "tool";
      content: string;
      toolCallId: string;
    };

export type AgentModelRequest = {
  requestId: string;
  messages: AgentMessage[];
  tools: AgentToolDefinition[];
  maxOutputTokens?: number;
};

export type AgentModelEvent =
  | { type: "text-delta"; delta: string }
  | { type: "reasoning-delta"; delta: string }
  | { type: "tool-call"; call: AgentToolCall }
  | {
      type: "usage";
      inputTokens?: number;
      outputTokens?: number;
    }
  | { type: "done"; reason?: string }
  | { type: "error"; message: string };

export type AgentModelResult = {
  content: string;
  reasoning?: string;
  toolCalls: AgentToolCall[];
  finishReason: string | null;
  usage?: {
    inputTokens?: number;
    outputTokens?: number;
  };
};

export type AgentProposalStatus =
  | "pending"
  | "applied"
  | "rejected"
  | "conflicted"
  | "error"
  | "undone";

export type AgentDiffLine = {
  kind: "same" | "add" | "remove";
  text: string;
};

export type AgentCodeProposal = {
  id: string;
  callId: string;
  topicId?: string;
  baseRevision: number;
  baseCode: string;
  proposedCode: string;
  summary: string;
  diff: AgentDiffLine[];
  createdAt: number;
  status: AgentProposalStatus;
  appliedRevision?: number;
};

export type AgentStoredEvent =
  | {
      type: "user";
      id: string;
      at: number;
      content: string;
    }
  | {
      type: "assistant";
      id: string;
      at: number;
      content: string;
      model: string;
      reasoning?: string;
      toolCalls?: AgentToolCall[];
    }
  | {
      type: "tool";
      id: string;
      at: number;
      callId: string;
      name: string;
      content: string;
      isError: boolean;
    }
  | {
      type: "question";
      id: string;
      at: number;
      question: string;
      options?: string[];
    }
  | {
      type: "diagram";
      id: string;
      at: number;
      callId: string;
      title: string;
      xml: string;
    }
  | {
      type: "turn";
      id: string;
      at: number;
      status: "completed" | "cancelled" | "failed" | "waiting";
      error?: string;
    };

export type AgentSession = {
  schemaVersion: 1;
  id: string;
  workspaceId?: string;
  title: string;
  mode: AgentSessionMode;
  scope: AgentSessionScope;
  model: string;
  createdAt: number;
  updatedAt: number;
  pinned?: boolean;
  events: AgentStoredEvent[];
  proposals: AgentCodeProposal[];
};
