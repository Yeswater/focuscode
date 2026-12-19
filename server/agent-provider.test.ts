import assert from "node:assert/strict";
import { createServer } from "node:http";
import { test } from "node:test";
import type { AgentModelEvent, AgentModelRequest } from "../src/agent/types";
import {
  createOpenAiStreamDecoder,
  streamOpenAiCompletion,
} from "./agent-provider";

test("stream decoder assembles text, fragmented tool arguments and usage", () => {
  const events: AgentModelEvent[] = [];
  const decoder = createOpenAiStreamDecoder((event) => events.push(event));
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
