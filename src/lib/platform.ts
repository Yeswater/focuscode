import { getSubmissionResult } from "./leetcode-client";
import { localProxyFetch } from "./local-proxy";

async function parseProxyPayload<T>(response: Response): Promise<T> {
  let payload: { ok?: boolean; error?: string } & Record<string, unknown>;
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    throw new Error("本地代理返回异常，请确认 `npm run proxy` 已启动。");
  }
  if (!response.ok || payload.ok === false) {
    throw new Error(payload.error ?? "平台代理请求失败");
  }
  return payload as T;
}

export async function proxyGet<T>(pathname: string): Promise<T> {
  return parseProxyPayload<T>(await localProxyFetch(pathname));
}

export async function proxyGetText(pathname: string): Promise<string> {
  const response = await localProxyFetch(pathname);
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
  const response = await localProxyFetch(pathname, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  return parseProxyPayload<T>(response);
}

export async function pollSubmission(submissionId: string) {
  for (let attempt = 0; attempt < 30; attempt++) {
    const payload = await getSubmissionResult(submissionId);
    if (!payload.pending && payload.detail) return payload.detail;
    await new Promise((resolve) => setTimeout(resolve, 800));
  }
  throw new Error("平台判题超时，可稍后在 LeetCode 提交记录中查看。");
}
