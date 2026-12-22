import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import type { AgentModelEvent, AgentModelRequest } from "../src/agent/types";
import {
  createOpenAiStreamDecoder,
  fetchProviderModels,
  streamOpenAiCompletion,
} from "./agent-provider";

test("stream decoder assembles text, fragmented tool arguments and usage", () => {
  const events: AgentModelEvent[] = [];
  const decoder = createOpenAiStreamDecoder((event) => events.push(event));
  decoder.consumeData(
    JSON.stringify({
      choices: [
        {
          delta: { reasoning_content: "先确认数据范围。" },
          finish_reason: null,
        },
      ],
    }),
  );
  decoder.consumeData(
    JSON.stringify({
      choices: [{ delta: { content: "先检查边界。" }, finish_reason: null }],
    }),
  );
  decoder.consumeData(
    JSON.stringify({
      choices: [
        {
          delta: {
            tool_calls: [
              {
                index: 0,
                id: "call_1",
                function: { name: "run_samples", arguments: "{" },
              },
            ],
          },
          finish_reason: null,
        },
      ],
    }),
  );
  decoder.consumeData(
    JSON.stringify({
      choices: [
        {
          delta: { tool_calls: [{ index: 0, function: { arguments: "}" } }] },
          finish_reason: "tool_calls",
        },
      ],
      usage: { prompt_tokens: 30, completion_tokens: 8 },
    }),
  );
  decoder.consumeData("[DONE]");
  assert.deepEqual(
    events.find((event) => event.type === "tool-call"),
    {
      type: "tool-call",
      call: { id: "call_1", name: "run_samples", arguments: "{}" },
    },
  );
  assert.equal(events.find((event) => event.type === "text-delta")?.type, "text-delta");
  assert.deepEqual(
    events.find((event) => event.type === "reasoning-delta"),
    { type: "reasoning-delta", delta: "先确认数据范围。" },
  );
  assert.deepEqual(events.find((event) => event.type === "usage"), {
    type: "usage",
    inputTokens: 30,
    outputTokens: 8,
  });
});

test("OpenAI-compatible gateway streams SSE with backend-only credentials", async () => {
  const requests: Array<{
    authorization: string | undefined;
    body: Record<string, unknown>;
  }> = [];
  const server = createServer((request, response) => {
    let raw = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      raw += chunk;
    });
    request.on("end", () => {
      requests.push({
        authorization: request.headers.authorization,
        body: JSON.parse(raw) as Record<string, unknown>,
      });
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write(
        'data: {"choices":[{"delta":{"content":"你好"},"finish_reason":null}]}\n\n',
      );
      response.write(
        'data: {"choices":[{"delta":{},"finish_reason":"stop"}]}\n\n',
      );
      response.end("data: [DONE]\n\n");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const request: AgentModelRequest = {
      requestId: "request-1",
      messages: [{ role: "user", content: "给一个提示" }],
      tools: [],
      maxOutputTokens: 393_216,
    };
    const events: AgentModelEvent[] = [];
    await streamOpenAiCompletion(
      request,
      {
        provider: "custom",
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        model: "coach-model",
        apiKey: "secret-value",
      },
      (event) => events.push(event),
    );
    assert.equal(requests[0]?.authorization, "Bearer secret-value");
    assert.equal(requests[0]?.body.stream, true);
    assert.equal(requests[0]?.body.model, "coach-model");
    assert.equal(requests[0]?.body.max_tokens, 393_216);
    assert.deepEqual(
      events.filter((event) => event.type === "text-delta"),
      [{ type: "text-delta", delta: "你好" }],
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test("deepseek requests pass reasoning_content back and stream reasoning deltas", async () => {
  let requestBody: Record<string, unknown> = {};
  const server = createServer((request, response) => {
    let raw = "";
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      raw += chunk;
    });
    request.on("end", () => {
      requestBody = JSON.parse(raw) as Record<string, unknown>;
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.write(
        'data: {"choices":[{"delta":{"reasoning_content":"先推理。"},"finish_reason":null}]}\n\n',
      );
      response.write(
        'data: {"choices":[{"delta":{"content":"答案在这里。"},"finish_reason":"stop"}]}\n\n',
      );
      response.end("data: [DONE]\n\n");
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const events: AgentModelEvent[] = [];
    await streamOpenAiCompletion(
      {
        requestId: "request-reasoning",
        messages: [
          { role: "user", content: "解释这题" },
          {
            role: "assistant",
            content: "",
            reasoning: "先确认题目在问什么。",
            toolCalls: [
              {
                id: "call_1",
                name: "read_problem_section",
                arguments: '{"section":"prompt"}',
              },
            ],
          },
          {
            role: "tool",
            content: "题面内容",
            toolCallId: "call_1",
          },
        ],
        tools: [
          {
            name: "read_problem_section",
            description: "读取题面",
            parameters: { type: "object", properties: {} },
          },
        ],
      },
      {
        provider: "deepseek",
        baseUrl: `http://127.0.0.1:${address.port}/v1`,
        model: "deepseek-flash",
        apiKey: "secret-value",
      },
      (event) => events.push(event),
    );
    const messages = requestBody.messages as Array<Record<string, unknown>>;
    assert.equal(messages[1]?.reasoning_content, "先确认题目在问什么。");
    assert.deepEqual(
      events.filter((event) => event.type === "reasoning-delta"),
      [{ type: "reasoning-delta", delta: "先推理。" }],
    );
    assert.deepEqual(
      events.filter((event) => event.type === "text-delta"),
      [{ type: "text-delta", delta: "答案在这里。" }],
    );
    assert.deepEqual(events.at(-1), { type: "done", reason: "stop" });
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test("stream decoder rejects provider error payloads and abrupt stream endings", async () => {
  const events: AgentModelEvent[] = [];
  const decoder = createOpenAiStreamDecoder((event) => events.push(event));
  assert.throws(
    () =>
      decoder.consumeData(
        JSON.stringify({ error: { message: "模型额度不足" } }),
      ),
    /模型额度不足/,
  );
  const server = createServer((request, response) => {
    request.resume();
    request.on("end", () => {
      response.writeHead(200, { "content-type": "text/event-stream" });
      response.end(
        'data: {"choices":[{"delta":{"content":"说到一半"}}]}\n\n',
      );
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    await assert.rejects(
      streamOpenAiCompletion(
        {
          requestId: "request-abrupt",
          messages: [{ role: "user", content: "你好" }],
          tools: [],
        },
        {
          provider: "custom",
          baseUrl: `http://127.0.0.1:${address.port}/v1`,
          model: "coach-model",
          apiKey: "secret-value",
        },
        () => undefined,
      ),
      /意外中断/,
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});

test("fetches every provider model with official metadata and backend-only key", async () => {
  let authorization: string | undefined;
  let requestedPath = "";
  const server = createServer((request, response) => {
    authorization = request.headers.authorization;
    requestedPath = request.url ?? "";
    response.writeHead(200, { "content-type": "application/json" });
    response.end(
      JSON.stringify({
        object: "list",
        data: [
          {
            id: "deepseek-flash",
            name: "DeepSeek-V4.1-Flash",
            context_window: 1_048_576,
            max_output_tokens: 393_216,
            input_modalities: ["text", "image"],
            output_modalities: ["text"],
            effort: {
              supported_levels: ["low", "high", "max"],
              default_level: "high",
            },
          },
          {
            id: "deepseek-v4-pro",
            name: "DeepSeek-V4-Pro",
            context_window: 1_048_576,
            input_modalities: ["text"],
          },
        ],
      }),
    );
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  try {
    const address = server.address();
    assert.ok(address && typeof address === "object");
    const models = await fetchProviderModels({
      provider: "deepseek",
      baseUrl: `http://127.0.0.1:${address.port}/v1`,
      apiKey: "secret-value",
    });
    assert.equal(requestedPath, "/v1/models");
    assert.equal(authorization, "Bearer secret-value");
    assert.deepEqual(
      models.map((model) => model.id),
      ["deepseek-flash", "deepseek-v4-pro"],
    );
    assert.equal(models[0].supportsVision, true);
    assert.equal(models[0].supportsTools, true);
    assert.equal(models[1].supportsVision, false);
    assert.equal(models[1].supportsTools, true);
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
  }
});
