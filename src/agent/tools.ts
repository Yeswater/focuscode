import { summarizeDrawioXml, normalizeDrawioXml } from "../lib/drawio-diagram";
import type { RunnerResult } from "../lib/runner";
import { buildAgentDiff } from "./diff";
import type {
  AgentProblemSnapshot,
  AgentReferenceSection,
  AgentSurface,
} from "./surface";
import type {
  AgentDiffLine,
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
  drawDiagram: "draw_diagram",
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
  diagram?: {
    title: string;
    xml: string;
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

const DRAW_DIAGRAM_RULES = `用本地 draw.io 画一张图并展示在对话里（渲染在用户本机的 draw.io 视图中）。
只输出mxCell元素，不要输出 <mxfile>、<mxGraphModel>、<root> 或根 cell（id="0" / id="1"），应用会自动补全。
格式规则（违反会被拒绝）：
1. 每个图元是一行自闭合的 mxCell，所有 mxCell 平级，不要嵌套。id 唯一，从 "2" 开始。
2. 形状：<mxCell id="2" value="cur" style="rounded=1;fillColor=#E8F1FA;strokeColor=#2E6FA6;" x="40" y="60" w="120" h="50"/>，x/y 是左上角坐标，w/h 是宽高。
3. 连线：<mxCell id="9" value="next" style="edgeStyle=orthogonalEdgeStyle;endArrow=block;strokeColor=#6D8379;strokeWidth=2;" source="2" target="3"/>。有 source 或 target 就是连线；连线的文字直接写在自己的 value 里。
4. 不要写 vertex="1"、edge="1"、parent="1"、<mxGeometry>（会自动补全）。只有放进容器（如 swimlane）时才写 parent="容器id"，此时要写完整的 <mxGeometry x="相对x" y="相对y" width="..." height="..." as="geometry"/> 长格式。
5. 标签是 HTML：换行写 &lt;br&gt;，加粗写 &lt;b&gt;，小于号/大于号写 &amp;lt; / &amp;gt;，& 写 &amp;。不要写 HTML 注释，不要使用 <mxStyle> 命名样式，直接把完整 style 写在每个 cell 上。
6. 坐标保持在 x: 0-800、y: 0-600 的页面范围内（页面 1000x700），文字与形状不重叠。每个形状留足空间：中文字符约 15px、英文字符约 8px，再加 24px 内边距。字号 13-15。
常用样式：
- 普通节点：rounded=1;whiteSpace=wrap;html=1;arcSize=12;fillColor=#F5F7F5;strokeColor=#8DA096;fontColor=#20332C;fontSize=14;fontFamily=Helvetica;
- 当前操作/指针节点：rounded=1;whiteSpace=wrap;html=1;arcSize=12;fillColor=#E8F1FA;strokeColor=#2E6FA6;fontColor=#20332C;fontSize=14;
- 完成/结果节点：rounded=1;whiteSpace=wrap;html=1;arcSize=12;fillColor=#DDF4E9;strokeColor=#16805F;fontColor=#20332C;fontSize=14;
- 易错/警告节点：rounded=1;whiteSpace=wrap;html=1;arcSize=12;fillColor=#F9E8E4;strokeColor=#B94A3E;fontColor=#20332C;fontSize=14;
- 纯文字标题/注释：text;html=1;align=left;verticalAlign=middle;strokeColor=none;fillColor=none;fontColor=#52645C;fontSize=13;
- 标题文字：text;html=1;align=left;verticalAlign=middle;strokeColor=none;fillColor=none;fontColor=#13251F;fontSize=20;fontStyle=1;
- 代码块底色：rounded=1;whiteSpace=wrap;html=1;fillColor=#13251F;strokeColor=#13251F;fontColor=#E8F4EF;fontFamily=Menlo;fontSize=12;align=left;verticalAlign=top;spacing=12;arcSize=8;
示例（反转链表某一帧，只输出下面这些 mxCell）：
<mxCell id="title" value="第 1 步：保存 next = cur.next" style="text;html=1;align=left;verticalAlign=middle;strokeColor=none;fillColor=none;fontColor=#13251F;fontSize=20;fontStyle=1;" x="40" y="20" w="520" h="36"/>
<mxCell id="prev" value="prev&lt;br&gt;&lt;b&gt;null&lt;/b&gt;" style="rounded=1;whiteSpace=wrap;html=1;arcSize=12;fillColor=#F5F7F5;strokeColor=#8DA096;fontColor=#20332C;fontSize=14;" x="60" y="140" w="110" h="60"/>
<mxCell id="cur" value="cur&lt;br&gt;&lt;b&gt;1&lt;/b&gt;" style="rounded=1;whiteSpace=wrap;html=1;arcSize=12;fillColor=#E8F1FA;strokeColor=#2E6FA6;fontColor=#20332C;fontSize=14;" x="260" y="140" w="110" h="60"/>
<mxCell id="next" value="next&lt;br&gt;&lt;b&gt;2&lt;/b&gt;" style="rounded=1;whiteSpace=wrap;html=1;arcSize=12;fillColor=#DDF4E9;strokeColor=#16805F;fontColor=#20332C;fontSize=14;" x="460" y="140" w="110" h="60"/>
<mxCell id="edge-cur-next" value="cur.next" style="edgeStyle=orthogonalEdgeStyle;endArrow=block;strokeColor=#6D8379;strokeWidth=2;" source="cur" target="next"/>
使用时机：用于图文题解、图解算法逐步状态变化（如指针移动、链表节点反转、数组区间收缩、栈/队列变化）。一张图讲清一个核心过程，图元控制在 35 个以内；复杂内容可多次调用生成多张图，标题各不相同。纯文字就能讲清时不必画图。`;

export function agentToolDefinitions(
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
  if (context.capabilities.localRun) {
    definitions.push({
      name: AGENT_TOOL_NAMES.runSamples,
      description:
        "用当前代码版本运行本地全部测试用例，返回真实通过情况和失败用例。只能分析，不会写入提交记录。",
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
  if (context.capabilities.referenceSolution) {
    definitions.push({
      name: AGENT_TOOL_NAMES.reference,
      description:
        "读取当前题的参考思路、复杂度、易错点或完整参考实现。默认先用启发式引导；当你判断用户明确要求题解/完整思路/完整代码，或用户已反复卡住并请求直接讲解时调用。不要向用户提及模式切换。",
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
  definitions.push({
    name: AGENT_TOOL_NAMES.drawDiagram,
    description: DRAW_DIAGRAM_RULES,
    parameters: objectParameters(
      {
        title: {
          type: "string",
          description: "图示标题，用一句话说明这张图画的是什么，不超过 40 字",
        },
        xml: {
          type: "string",
          description:
            "draw.io 图表 XML：mxCell 元素列表（紧凑写法），不含 mxfile/mxGraphModel/root 包装",
        },
      },
      ["title", "xml"],
    ),
  });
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
  signal: AbortSignal;
}): Promise<AgentToolExecution> {
  const { call, context, surface, signal } = input;
  const available = agentToolDefinitions(context).some(
    (tool) => tool.name === call.name,
  );
  if (!available) {
    return {
      content: `工具 ${call.name} 在当前页面不可用。`,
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
          if (context.clarifyQuestions.length === 0) {
            return {
              content:
                "当前题目没有需要澄清的问题，题面信息已经完整。不要再次调用 read_problem_section，请直接基于现有信息回答用户。",
              isError: false,
            };
          }
          return {
            content: JSON.stringify(context.clarifyQuestions, null, 2),
            isError: false,
          };
        }
        return {
          content: "未知题面分区，可用值为 prompt 或 clarify。",
          isError: true,
        };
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
      case AGENT_TOOL_NAMES.drawDiagram: {
        const title = typeof args.title === "string" ? args.title.trim() : "";
        const rawXml = typeof args.xml === "string" ? args.xml : "";
        if (!title || title.length > 120) {
          return { content: "draw_diagram 的 title 缺失或过长。", isError: true };
        }
        let xml: string;
        try {
          xml = normalizeDrawioXml(rawXml, title);
        } catch (error) {
          return {
            content: `图示 XML 无效：${
              error instanceof Error ? error.message : String(error)
            }`,
            isError: true,
          };
        }
        return {
          content: `图示《${title}》已生成并展示在对话中（${summarizeDrawioXml(
            xml,
          )}），用户可在本地 draw.io 中预览、放大或下载 .drawio；保存为 AI 题解后还可编辑。需要修改时，基于下面的完整 XML 重新调用 draw_diagram 输出新版：\n${clipAgentText(
            xml,
            12000,
          )}`,
          isError: false,
          diagram: { title, xml },
        };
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
