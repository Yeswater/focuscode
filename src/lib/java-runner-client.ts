import type { RunnerResult } from "./runner";
import type { Topic } from "../types";
import {
  buildJavaSources,
  evaluateJudgeOutput,
  type JavaJudgeRequest,
} from "./java-judge";
import { invokeNative, isTauriRuntime } from "./runtime";

type JavaRunResponse = {
  ok?: boolean;
  stage?: "compile" | "run";
  stdout?: string;
  stderr?: string;
  exitCode?: number | null;
  timedOut?: boolean;
  durationMs?: number;
  error?: string;
};

const JUDGE_ENDPOINT = "http://127.0.0.1:8787/api/judge/java";

function failedResult(topic: Topic, message: string, durationMs = 0): RunnerResult {
  const total = topic.tests?.length ?? 0;
  return {
    passed: false,
    passedCount: 0,
    totalCount: total,
    durationMs,
    output: message,
    cases: [],
  };
}

export async function runJavaSolution(
  topic: Topic,
  code: string,
): Promise<RunnerResult> {
  if (!topic.judge || !topic.tests?.length) {
    return failedResult(topic, "这道题缺少本地 Java 判题配置。");
  }
  const sources = buildJavaSources({
    className: topic.judge.className,
    judge: topic.judge,
    code,
    tests: topic.tests,
  });
  const request: JavaJudgeRequest = {
    files: sources.files,
    mainClass: sources.mainClass,
    stdin: sources.stdin,
  };

  if (isTauriRuntime()) {
    try {
      const payload = await invokeNative<JavaRunResponse>("judge_java", {
        files: request.files,
        mainClass: request.mainClass,
        stdin: request.stdin,
      });
      return interpretRunResponse(topic, payload, 200);
    } catch (error) {
      return failedResult(
        topic,
        `桌面 Java 判题失败：${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  let response: Response;
  try {
    response = await fetch(JUDGE_ENDPOINT, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(request),
    });
  } catch {
    return failedResult(
      topic,
      "本机 Java 判题服务未启动。请先运行 npm run proxy；桌面版会直接调用内置 JRE。",
    );
  }

  let payload: JavaRunResponse;
  try {
    payload = (await response.json()) as JavaRunResponse;
  } catch {
    return failedResult(
      topic,
      `Java 判题服务返回了无法解析的响应（HTTP ${response.status}）。`,
    );
  }
  return interpretRunResponse(topic, payload, response.status);
}

function interpretRunResponse(
  topic: Topic,
  payload: JavaRunResponse,
  status: number,
): RunnerResult {
  if (status < 200 || status >= 300 || payload.error) {
    return failedResult(
      topic,
      payload.error ?? payload.stderr ?? `Java 判题请求失败（HTTP ${status}）。`,
      payload.durationMs ?? 0,
    );
  }
  if (!payload.ok) {
    const prefix =
      payload.stage === "compile"
        ? "Java 编译失败"
        : payload.timedOut
          ? "Java 运行超时"
          : "Java 运行失败";
    const detail = (payload.stderr || payload.stdout || "").trim();
    return failedResult(
      topic,
      `${prefix}${detail ? `：\n${detail}` : "，请检查类名、方法签名和辅助类。"} `,
      payload.durationMs ?? 0,
    );
  }
  return evaluateJudgeOutput({
    tests: topic.tests ?? [],
    compare: topic.compare,
    stdout: payload.stdout ?? "",
    stderr: payload.stderr,
    durationMs: payload.durationMs ?? 0,
  });
}
