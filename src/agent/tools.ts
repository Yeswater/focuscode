import type { RunnerResult } from "../lib/runner";
import { buildAgentDiff } from "./diff";
import type {
  AgentProblemSnapshot,
  AgentReferenceSection,
  AgentSurface,
} from "./surface";
import type {
  AgentDiffLine,
  AgentSessionMode,
  AgentToolCall,
  AgentToolDefinition,
} from "./types";

export const AGENT_TOOL_NAMES = {
  askUser: "ask_user",
  history: "get_learning_history",
  problemSection: "read_problem_section",
  reference: "read_reference_section",
  runSamples: "run_samples",
  proposeChange: "propose_code_change",
} as const;

export type AgentToolExecution = {
  content: string;
  isError: boolean;
  proposal?: {
    summary: string;
    baseRevision: number;
    baseCode: string;
    proposedCode: string;
    diff: AgentDiffLine[];
  };
  question?: {
    question: string;
    options?: string[];
  };
  stopTurn?: boolean;
};

export function clipAgentText(value: string, limit: number) {
  if (value.length <= limit) return value;
  return `${value.slice(0, limit)}\n...[内容已截断，原始长度 ${value.length}]`;
}

function objectParameters(
  properties: Record<string, unknown>,
  required: string[] = [],
) {
  return {
    type: "object",
    properties,
    required,
    additionalProperties: false,
  };
}

export function agentToolDefinitions(
  mode: AgentSessionMode,
  context: AgentProblemSnapshot,
): AgentToolDefinition[] {
  const definitions: AgentToolDefinition[] = [
    {
      name: AGENT_TOOL_NAMES.askUser,
      description:
        "向用户提出一个关键问题并结束本轮，等待用户回答。只在缺少必要信息或进行启发式提问时使用。",
      parameters: objectParameters(
        {
          question: { type: "string", description: "要问用户的问题" },
          options: {
            type: "array",
            items: { type: "string" },
            description: "可选的简短选项，最多 5 个",
          },
        },
        ["question"],
      ),
    },
    {
      name: AGENT_TOOL_NAMES.history,
      description:
        "读取当前题的学习进度、最近训练结果和复习状态。不要猜测用户历史。",
      parameters: objectParameters({}),
    },
    {
      name: AGENT_TOOL_NAMES.problemSection,
      description:
        "读取当前题目的完整题面或澄清问题，用于上下文被截断的情况。",
      parameters: objectParameters(
        {
          section: {
            type: "string",
            enum: ["prompt", "clarify"],
            description: "要读取的题面部分",
          },
        },
        ["section"],
      ),
    },
  ];
  if (context.capabilities.localRun && mode === "coach") {
    definitions.push({
      name: AGENT_TOOL_NAMES.runSamples,
      description:
        "用本轮固定的代码版本运行本地全部测试用例，返回真实通过情况和失败用例。只能分析，不会写入提交记录。",
      parameters: objectParameters({}),
    });
  }
  if (context.capabilities.localRun && context.capabilities.applyEdit) {
    definitions.push({
      name: AGENT_TOOL_NAMES.proposeChange,
      description:
        "生成一份供用户审阅的完整 Java 代码修改提案。提案不会自动应用；只有用户明确要求修改或查看代码方案时使用。",
      parameters: objectParameters(
        {
          summary: {
            type: "string",
            description: "用一两句话说明修改目的和关键变化",
          },
          code: {
            type: "string",
            description: "基于当前版本生成的完整新代码，不要使用省略号",
          },
        },
        ["summary", "code"],
      ),
    });
  }
  if (mode === "solution" && context.capabilities.referenceSolution) {
    definitions.push({
      name: AGENT_TOOL_NAMES.reference,
      description:
        "读取当前题的参考思路、复杂度、易错点或完整参考实现。只在用户显式进入题解模式后可用。",
      parameters: objectParameters(
        {
          section: {
            type: "string",
            enum: ["approach", "complexity", "pitfalls", "solution"],
          },
        },
        ["section"],
      ),
    });
  }
  return definitions;
}

function parseArguments(raw: string) {
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return null;
    }
    return parsed as Record<string, unknown>;
  } catch {
    return null;
  }
}

function runnerSummary(result: RunnerResult) {
  const failures = result.cases
    .filter((item) => !item.passed)
    .slice(0, 4)
    .map((item) => ({
      label: item.label,
      input: item.input,
      expected: item.expected,
      actual: item.actual,
      error: item.error,
    }));
  return clipAgentText(
    JSON.stringify(
      {
        passed: result.passed,
        passedCount: result.passedCount,
        totalCount: result.totalCount,
        durationMs: result.durationMs,
        output: result.output,
        failures,
      },
      null,
      2,
    ),
    12000,
  );
}

export async function executeAgentTool(input: {
  call: AgentToolCall;
  context: AgentProblemSnapshot;
  surface: AgentSurface;
  mode: AgentSessionMode;
  signal: AbortSignal;
}): Promise<AgentToolExecution> {
  const { call, context, surface, mode, signal } = input;
  const available = agentToolDefinitions(mode, context).some(
    (tool) => tool.name === call.name,
  );
  if (!available) {
    return {
      content: `工具 ${call.name} 在当前模式或当前页面不可用。`,
      isError: true,
    };
  }
  const args = parseArguments(call.arguments);
  if (!args) {
    return { content: "工具参数不是有效的 JSON 对象。", isError: true };
  }
  if (signal.aborted) {
    return { content: "用户已取消本轮。", isError: true, stopTurn: true };
  }
  try {
    switch (call.name) {
      case AGENT_TOOL_NAMES.askUser: {
        const question =
          typeof args.question === "string" ? args.question.trim() : "";
        if (!question) {
          return { content: "ask_user 缺少 question。", isError: true };
        }
        const options = Array.isArray(args.options)
          ? args.options
              .filter(
                (item): item is string =>
                  typeof item === "string" && Boolean(item.trim()),
              )
              .slice(0, 5)
              .map((item) => item.trim().slice(0, 120))
          : undefined;
        return {
          content: "问题已展示给用户，等待用户回答。",
          isError: false,
          question: {
            question: clipAgentText(question, 2000),
            options: options?.length ? options : undefined,
          },
          stopTurn: true,
        };
      }
      case AGENT_TOOL_NAMES.history:
        return {
          content: clipAgentText(
            JSON.stringify(surface.getHistory(), null, 2),
            12000,
          ),
          isError: false,
        };
      case AGENT_TOOL_NAMES.problemSection: {
        const section = args.section;
        if (section === "prompt") {
          return {
            content: clipAgentText(context.prompt, 20000),
            isError: false,
          };
        }
        if (section === "clarify") {
          return {
            content: JSON.stringify(context.clarifyQuestions, null, 2),
            isError: false,
          };
        }
        return { content: "未知题面分区。", isError: true };
      }
      case AGENT_TOOL_NAMES.runSamples: {
        const result = await surface.runSamples(context.code);
        return { content: runnerSummary(result), isError: false };
      }
      case AGENT_TOOL_NAMES.proposeChange: {
        const summary =
          typeof args.summary === "string" ? args.summary.trim() : "";
        const proposedCode =
          typeof args.code === "string" ? args.code.replace(/\r\n?/g, "\n") : "";
        if (!summary || summary.length > 1000) {
          return {
            content: "propose_code_change 的 summary 缺失或过长。",
            isError: true,
          };
        }
        if (
          !proposedCode.trim() ||
          proposedCode.length > 120_000
        ) {
          return {
            content:
              "propose_code_change 必须提供完整 Java 代码，不能为空或过长。",
            isError: true,
          };
        }
        if (proposedCode === context.code) {
          return {
            content: "提案代码与当前版本相同，没有可展示的修改。",
            isError: true,
          };
        }
        return {
          content:
            "修改提案已生成并展示给用户；尚未应用。不要声称代码已经修改。",
          isError: false,
          proposal: {
            summary,
            baseRevision: context.revision,
            baseCode: context.code,
            proposedCode,
            diff: buildAgentDiff(context.code, proposedCode),
          },
        };
      }
      case AGENT_TOOL_NAMES.reference: {
        const section = args.section as AgentReferenceSection;
        if (!["approach", "complexity", "pitfalls", "solution"].includes(section)) {
          return { content: "未知题解分区。", isError: true };
        }
        const content = surface.getReference(section);
        return content
          ? { content: clipAgentText(content, 24000), isError: false }
          : { content: "当前题没有这一部分内容。", isError: true };
      }
      default:
        return { content: `未知工具：${call.name}`, isError: true };
    }
  } catch (error) {
    return {
      content: `工具执行失败：${
        error instanceof Error ? error.message : String(error)
      }`.slice(0, 2000),
      isError: true,
    };
  }
}
