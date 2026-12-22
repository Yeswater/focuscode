import assert from "node:assert/strict";
import { test } from "node:test";
import {
  buildAgentModelMessages,
  runAgentTurn,
  type AgentModelGateway,
} from "./runtime";
import type {
  AgentProblemSnapshot,
  AgentSurface,
} from "./surface";
import { agentToolDefinitions, executeAgentTool } from "./tools";
import type { AgentModelResult, AgentSession } from "./types";

const context: AgentProblemSnapshot = {
  kind: "problem",
  platform: "local",
  topicId: "two-sum",
  title: "两数之和",
  difficulty: "Easy",
  pattern: "哈希表",
  prompt: "返回数组中和为目标值的两个下标。",
  clarifyQuestions: ["是否保证只有一个答案？"],
  starterCode: "class Solution {}",
  code: "class Solution { int[] solve(int[] nums, int target) { return new int[]{}; } }",
  revision: 2,
  lastRun: null,
  capabilities: { localRun: true, applyEdit: true, referenceSolution: true },
};

const pageContext: AgentProblemSnapshot = {
  kind: "page",
  platform: "local",
  topicId: "page:home",
  title: "今日计划",
  difficulty: "",
  pattern: "应用页面",
  prompt: "当前 tab：今日计划\n学习概况：已练习 3/200 题，掌握 1 题。",
  clarifyQuestions: [],
  starterCode: "",
  code: "",
  revision: 0,
  lastRun: null,
  capabilities: {
    localRun: false,
    applyEdit: false,
    referenceSolution: false,
  },
};

function createSurface(overrides: Partial<AgentSurface> = {}): AgentSurface {
  return {
    getProblem: () => context,
    runSamples: async () => ({
      passed: false,
      passedCount: 1,
      totalCount: 3,
      durationMs: 12,
      output: "2 个用例失败",
      cases: [
        {
          index: 1,
          label: "重复值",
          passed: false,
          input: [[3, 3], 6],
          expected: [0, 1],
          actual: [],
        },
      ],
    }),
    getHistory: () => ({
      progress: null,
      recentSessions: [],
      needsReview: false,
      note: null,
    }),
    getReference: () => "参考思路",
    applyProposal: () => ({ status: "applied" }),
    undoProposal: () => ({ status: "undone" }),
    ...overrides,
  };
}

function createSession(): AgentSession {
  return {
    schemaVersion: 1,
    id: "session_12345678",
    title: "两数之和",
    mode: "coach",
    scope: { kind: "topic", topicId: "two-sum", topicTitle: "两数之和" },
    model: "coach-model",
    createdAt: 1,
    updatedAt: 1,
    events: [],
    proposals: [],
  };
}

function result(content: string): AgentModelResult {
  return { content, toolCalls: [], finishReason: "stop" };
}

test("runtime runs a local sample tool and feeds the real result to the next step", async () => {
  let sampleCode = "";
  const gateway: AgentModelGateway = async (request) => {
    const toolResult = request.messages.find((message) => message.role === "tool");
    if (!toolResult) {
      return {
        content: "",
        finishReason: "tool_calls",
        toolCalls: [
          { id: "call_sample", name: "run_samples", arguments: "{}" },
        ],
      };
    }
    assert.equal(toolResult.toolCallId, "call_sample");
    assert.equal(
      (JSON.parse(toolResult.content) as { passed: boolean }).passed,
      false,
    );
    return result("先看重复值用例，当前返回了空数组。");
  };
  const session = await runAgentTurn({
    session: createSession(),
    userText: "为什么没通过？",
    surface: createSurface({
      runSamples: async (code) => {
        sampleCode = code;
        return createSurface().runSamples(code);
      },
    }),
    signal: new AbortController().signal,
    gateway,
    persist: async (value) => value,
  });
  assert.equal(sampleCode, context.code);
  const last = session.events.at(-1);
  assert.equal(last?.type, "turn");
  if (last?.type === "turn") assert.equal(last.status, "completed", last.error);
  assert.ok(
    session.events.some(
      (event) => event.type === "tool" && event.name === "run_samples",
    ),
  );
});

test("proposal is stored as pending and never applied by the runtime", async () => {
  const nextCode =
    "class Solution { int[] solve(int[] nums, int target) { return new int[]{0, 1}; } }";
  let step = 0;
  const gateway: AgentModelGateway = async () => {
    step += 1;
    if (step === 1) {
      return {
        content: "",
        finishReason: "tool_calls",
        toolCalls: [
          {
            id: "call_patch",
            name: "propose_code_change",
            arguments: JSON.stringify({ summary: "补全返回值", code: nextCode }),
          },
        ],
      };
    }
    return result("我准备了一个提案，点击应用后才会修改代码。");
  };
  const session = await runAgentTurn({
    session: createSession(),
    userText: "帮我改完整",
    surface: createSurface(),
    signal: new AbortController().signal,
    gateway,
    persist: async (value) => value,
  });
  assert.equal(session.proposals.length, 1);
  assert.equal(session.proposals[0].status, "pending");
  assert.equal(session.proposals[0].topicId, "two-sum");
  assert.equal(session.proposals[0].baseCode, context.code);
  assert.equal(session.proposals[0].proposedCode, nextCode);
  assert.equal(session.proposals[0].baseRevision, 2);
  assert.equal(context.code.includes("return new int[]{0, 1}"), false);
});

test("problem tools include reference and draw_diagram without manual modes", () => {
  const names = agentToolDefinitions(context).map((tool) => tool.name);
  assert.equal(names.includes("read_reference_section"), true);
  assert.equal(names.includes("draw_diagram"), true);
  assert.equal(names.includes("run_samples"), true);
  assert.equal(names.includes("propose_code_change"), true);
  const system = buildAgentModelMessages(createSession(), createSurface())[0];
  assert.equal(system.role, "system");
  assert.match(system.content, /自动决定/);
  assert.match(system.content, /默认采用启发式引导/);
  assert.doesNotMatch(system.content, /教练模式|用户显式选择的题解模式/);
});

test("page context hides code tools and describes a read-only page", async () => {
  const pageSurface = createSurface({ getProblem: () => pageContext });
  const pageNames = agentToolDefinitions(pageContext).map((tool) => tool.name);
  assert.equal(pageNames.includes("run_samples"), false);
  assert.equal(pageNames.includes("propose_code_change"), false);
  assert.equal(pageNames.includes("read_reference_section"), false);
  assert.equal(pageNames.includes("draw_diagram"), true);
  const pageSession: AgentSession = {
    ...createSession(),
    id: "session_page_1234",
    title: "今日计划",
    scope: { kind: "page", pageId: "page:home", pageTitle: "今日计划" },
  };
  const messages = buildAgentModelMessages(pageSession, pageSurface);
  const attached =
    messages.find((message) => message.role === "user")?.content ?? "";
  assert.match(attached, /当前页面：今日计划/);
  assert.match(attached, /当前页面没有可读写的题目代码/);
  assert.doesNotMatch(attached, /当前 Java 代码/);
  const rejection = await executeAgentTool({
    call: { id: "call_bad", name: "run_samples", arguments: "{}" },
    context: pageContext,
    surface: pageSurface,
    signal: new AbortController().signal,
  });
  assert.equal(rejection.isError, true);
  assert.match(rejection.content, /不可用/);
});

test("page session completes a turn with page context and no code tools", async () => {
  let seenTools: string[] = [];
  let seenAttached = "";
  const session = await runAgentTurn({
    session: {
      ...createSession(),
      id: "session_page_turn",
      title: "今日计划",
      scope: { kind: "page", pageId: "page:home", pageTitle: "今日计划" },
    },
    userText: "今天最该先做什么？",
    surface: createSurface({ getProblem: () => pageContext }),
    signal: new AbortController().signal,
    gateway: async (request) => {
      seenTools = request.tools.map((tool) => tool.name);
      seenAttached =
        request.messages.find((message) => message.role === "user")
          ?.content ?? "";
      return result("先完成今天推荐的两数之和。");
    },
    persist: async (value) => value,
  });
  assert.equal(seenTools.includes("run_samples"), false);
  assert.equal(seenTools.includes("propose_code_change"), false);
  assert.equal(seenTools.includes("draw_diagram"), true);
  assert.match(seenAttached, /当前页面：今日计划/);
  const turn = session.events.at(-1);
  assert.equal(turn?.type, "turn");
  if (turn?.type === "turn") assert.equal(turn.status, "completed");
});

test("an already cancelled turn is persisted as cancelled without calling the model", async () => {
  let called = false;
  const controller = new AbortController();
  controller.abort();
  const session = await runAgentTurn({
    session: createSession(),
    userText: "给一个提示",
    surface: createSurface(),
    signal: controller.signal,
    gateway: async () => {
      called = true;
      return result("不应调用");
    },
    persist: async (value) => value,
  });
  assert.equal(called, false);
  const turn = session.events.at(-1);
  assert.equal(turn?.type, "turn");
  if (turn?.type === "turn") assert.equal(turn.status, "cancelled");
});

test("draw_diagram normalizes compact cells and stores a diagram event", async () => {
  let step = 0;
  const gateway: AgentModelGateway = async (request) => {
    step += 1;
    if (step === 1) {
      return {
        content: "",
        finishReason: "tool_calls",
        toolCalls: [
          {
            id: "call_draw",
            name: "draw_diagram",
            arguments: JSON.stringify({
              title: "反转链表：保存 next",
              xml: [
                '<mxCell id="2" value="cur" style="rounded=1;" x="40" y="60" w="100" h="50"/>',
                '<mxCell id="3" value="next" style="rounded=1;" x="200" y="60" w="100" h="50"/>',
                '<mxCell id="4" value="cur.next" style="endArrow=block;" source="2" target="3"/>',
              ].join("\n"),
            }),
          },
        ],
      };
    }
    const toolResult = request.messages.find((message) => message.role === "tool");
    assert.match(toolResult?.content ?? "", /图示《反转链表：保存 next》已生成/);
    return result("图中先保存 next，再改指针。");
  };
  const session = await runAgentTurn({
    session: createSession(),
    userText: "生成图文题解",
    surface: createSurface(),
    signal: new AbortController().signal,
    gateway,
    persist: async (value) => value,
  });
  const diagram = session.events.find((event) => event.type === "diagram");
  assert.ok(diagram);
  if (diagram?.type === "diagram") {
    assert.equal(diagram.title, "反转链表：保存 next");
    assert.match(diagram.xml, /<mxfile\b/);
    assert.match(diagram.xml, /vertex="1" parent="1"/);
    assert.match(diagram.xml, /source="2" target="3"/);
    assert.match(diagram.xml, /<mxGeometry x="40" y="60" width="100" height="50"/);
  }
});

test("draw_diagram rejects invalid XML and reports a tool error", async () => {
  const execution = await executeAgentTool({
    call: {
      id: "call_bad_draw",
      name: "draw_diagram",
      arguments: JSON.stringify({ title: "空图", xml: "not xml" }),
    },
    context,
    surface: createSurface(),
    signal: new AbortController().signal,
  });
  assert.equal(execution.isError, true);
  assert.equal(execution.diagram, undefined);
  assert.match(execution.content, /图示 XML 无效/);
});

test("draw_diagram refuses script tags in labels", async () => {
  const execution = await executeAgentTool({
    call: {
      id: "call_script",
      name: "draw_diagram",
      arguments: JSON.stringify({
        title: "危险",
        xml: '<mxCell id="2" value="<script>alert(1)</script>" x="0" y="0" w="80" h="40"/>',
      }),
    },
    context,
    surface: createSurface(),
    signal: new AbortController().signal,
  });
  assert.equal(execution.isError, true);
  assert.match(execution.content, /脚本/);
});

test("runtime streams reasoning and replays it to the next model step", async () => {
  const reasoningDeltas: string[] = [];
  const textDeltas: string[] = [];
  let stepStarts = 0;
  let step = 0;
  let replayedReasoning: string | undefined;
  const gateway: AgentModelGateway = async (
    request,
    callbacks,
  ) => {
    step += 1;
    if (step === 1) {
      callbacks.onReasoningDelta?.("先读题面。");
      const toolResult = request.messages.find(
        (message) => message.role === "tool",
      );
      assert.equal(toolResult, undefined);
      return {
        content: "我先确认题面。",
        reasoning: "先读题面。",
        finishReason: "tool_calls",
        toolCalls: [
          {
            id: "call_prompt",
            name: "read_problem_section",
            arguments: JSON.stringify({ section: "prompt" }),
          },
        ],
      };
    }
    const assistant = request.messages.find(
      (message) =>
        message.role === "assistant" && message.toolCalls?.length,
    );
    replayedReasoning =
      assistant && assistant.role === "assistant"
        ? assistant.reasoning
        : undefined;
    callbacks.onReasoningDelta?.("整理答案。");
    callbacks.onTextDelta?.("这是一道");
    callbacks.onTextDelta?.("二叉树题。");
    return {
      content: "这是一道二叉树题。",
      reasoning: "整理答案。",
      finishReason: "stop",
      toolCalls: [],
    };
  };
  const session = await runAgentTurn({
    session: createSession(),
    userText: "解释这题是什么意思",
    surface: createSurface(),
    signal: new AbortController().signal,
    gateway,
    callbacks: {
      onStepStart: () => {
        stepStarts += 1;
      },
      onReasoningDelta: (delta) => reasoningDeltas.push(delta),
      onTextDelta: (delta) => textDeltas.push(delta),
    },
    persist: async (value) => value,
  });
  assert.equal(stepStarts, 2);
  assert.deepEqual(reasoningDeltas, ["先读题面。", "整理答案。"]);
  assert.deepEqual(textDeltas, ["这是一道", "二叉树题。"]);
  assert.equal(replayedReasoning, "先读题面。");
  const assistants = session.events.filter(
    (event) => event.type === "assistant",
  );
  assert.equal(assistants.length, 2);
  if (assistants[0].type === "assistant") {
    assert.equal(assistants[0].reasoning, "先读题面。");
    assert.equal(assistants[0].content, "我先确认题面。");
  }
  if (assistants[1].type === "assistant") {
    assert.equal(assistants[1].reasoning, "整理答案。");
    assert.equal(assistants[1].toolCalls, undefined);
  }
  const last = session.events.at(-1);
  assert.equal(last?.type, "turn");
  if (last?.type === "turn") assert.equal(last.status, "completed");
});

test("runtime fails instead of silently completing an empty answer", async () => {
  const session = await runAgentTurn({
    session: createSession(),
    userText: "解释这题是什么意思",
    surface: createSurface(),
    signal: new AbortController().signal,
    gateway: async () => ({
      content: "",
      reasoning: "只有思考没有正文。",
      finishReason: "stop",
      toolCalls: [],
    }),
    persist: async (value) => value,
  });
  const last = session.events.at(-1);
  assert.equal(last?.type, "turn");
  if (last?.type === "turn") {
    assert.equal(last.status, "failed");
    assert.match(last.error ?? "", /没有生成最终回答/);
  }
  const assistant = session.events.find(
    (event) => event.type === "assistant",
  );
  assert.ok(assistant);
  if (assistant?.type === "assistant") {
    assert.equal(assistant.reasoning, "只有思考没有正文。");
  }
});

test("runtime marks truncated output as failed and keeps partial answer", async () => {
  const session = await runAgentTurn({
    session: createSession(),
    userText: "解释这题是什么意思",
    surface: createSurface(),
    signal: new AbortController().signal,
    gateway: async () => ({
      content: "先看根节点……",
      finishReason: "length",
      toolCalls: [],
    }),
    persist: async (value) => value,
  });
  const assistant = session.events.find(
    (event) => event.type === "assistant",
  );
  assert.ok(assistant);
  if (assistant?.type === "assistant") {
    assert.equal(assistant.content, "先看根节点……");
  }
  const last = session.events.at(-1);
  assert.equal(last?.type, "turn");
  if (last?.type === "turn") {
    assert.equal(last.status, "failed");
    assert.match(last.error ?? "", /长度上限/);
  }
});

test("runtime forwards the selected model output budget", async () => {
  let observedMaxTokens: number | undefined;
  const session = await runAgentTurn({
    session: createSession(),
    userText: "画三张图",
    surface: createSurface(),
    signal: new AbortController().signal,
    gateway: async (request) => {
      observedMaxTokens = request.maxOutputTokens;
      return result("完成。");
    },
    persist: async (value) => value,
    maxOutputTokens: 393_216,
  });
  assert.equal(observedMaxTokens, 393_216);
  const last = session.events.at(-1);
  assert.equal(last?.type, "turn");
  if (last?.type === "turn") assert.equal(last.status, "completed");
});

test("runtime avoids executing the same tool call twice in one turn", async () => {
  let step = 0;
  const gateway: AgentModelGateway = async () => {
    step += 1;
    if (step <= 2) {
      return {
        content: "",
        reasoning: `第 ${step} 步读取题面。`,
        finishReason: "tool_calls",
        toolCalls: [
          {
            id: `call_prompt_${step}`,
            name: "read_problem_section",
            arguments: JSON.stringify({ section: "prompt" }),
          },
        ],
      };
    }
    return result("题面讲的是合并多棵二叉搜索树。");
  };
  const session = await runAgentTurn({
    session: createSession(),
    userText: "解释这题是什么意思",
    surface: createSurface(),
    signal: new AbortController().signal,
    gateway,
    persist: async (value) => value,
  });
  const tools = session.events.filter(
    (event) => event.type === "tool",
  );
  assert.equal(tools.length, 2);
  if (tools[1].type === "tool") {
    assert.match(tools[1].content, /相同参数/);
  }
  const last = session.events.at(-1);
  assert.equal(last?.type, "turn");
  if (last?.type === "turn") assert.equal(last.status, "completed");
});

test("clarify section explains when there are no questions", async () => {
  const execution = await executeAgentTool({
    call: {
      id: "call_clarify",
      name: "read_problem_section",
      arguments: JSON.stringify({ section: "clarify" }),
    },
    context: { ...pageContext, clarifyQuestions: [] },
    surface: createSurface({ getProblem: () => pageContext }),
    signal: new AbortController().signal,
  });
  assert.equal(execution.isError, false);
  assert.match(execution.content, /没有需要澄清的问题/);
});

test("runtime hides disabled tools and rejects calls to them", async () => {
  let step = 0;
  const gateway: AgentModelGateway = async (request) => {
    step += 1;
    assert.equal(
      request.tools.some((tool) => tool.name === "ask_user"),
      false,
    );
    if (step === 1) {
      return {
        content: "",
        finishReason: "tool_calls",
        toolCalls: [
          {
            id: "call_ask",
            name: "ask_user",
            arguments: JSON.stringify({ question: "继续吗？" }),
          },
        ],
      };
    }
    return result("直接给出完整题解。");
  };
  const session = await runAgentTurn({
    session: createSession(),
    userText: "生成题解",
    surface: createSurface(),
    signal: new AbortController().signal,
    gateway,
    persist: async (value) => value,
    disabledTools: ["ask_user"],
  });
  const tool = session.events.find((event) => event.type === "tool");
  assert.ok(tool);
  if (tool?.type === "tool") {
    assert.equal(tool.isError, true);
    assert.match(tool.content, /不可用/);
  }
  const last = session.events.at(-1);
  assert.equal(last?.type, "turn");
  if (last?.type === "turn") assert.equal(last.status, "completed");
});
