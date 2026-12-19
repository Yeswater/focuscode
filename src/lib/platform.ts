import { getSubmissionResult } from "./leetcode-client";
import { isTauriRuntime } from "./runtime";

const API_BASE = "http://127.0.0.1:8787";

export async function proxyGet<T>(pathname: string): Promise<T> {
  const response = await fetch(`${API_BASE}${pathname}`);
  const payload = await response.json();
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.error ?? "平台代理请求失败");
  }
  return payload as T;
}

export async function proxyGetText(pathname: string): Promise<string> {
  const response = await fetch(`${API_BASE}${pathname}`);
  const text = await response.text();
  if (!response.ok) {
    let message = `平台代理请求失败（HTTP ${response.status}）`;
    try {
      const payload = JSON.parse(text) as { error?: string };
      if (payload.error) message = payload.error;
    } catch {
      // Non-JSON error bodies fall back to the HTTP status message.
    }
    throw new Error(message);
  }
  return text;
}

export async function proxyPost<T>(
  pathname: string,
  body: unknown,
): Promise<T> {
  const response = await fetch(`${API_BASE}${pathname}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const payload = await response.json();
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.error ?? "平台代理请求失败");
  }
  return payload as T;
}

export async function pollSubmission(submissionId: string) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const payload = isTauriRuntime()
      ? await getSubmissionResult(null, submissionId)
      : await proxyGet<{
          pending?: boolean;
          detail?: {
            statusDisplay: string;
            passedCount?: number;
            totalCount?: number;
            output: string;
          };
        }>(`/api/leetcode/submissions/${submissionId}`);
    if (!payload.pending && payload.detail) return payload.detail;
    await new Promise((resolve) => setTimeout(resolve, 800));
  }
  throw new Error("平台判题超时，可稍后在 LeetCode 提交记录中查看。");
}
