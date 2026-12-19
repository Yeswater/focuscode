export type NowCoderCredential = {
  apiKey: string;
  token: string;
};

const BASE_URL = "https://api.nowcoder.com/v1";

function assertCredential(credential: NowCoderCredential) {
  if (!credential.apiKey.trim() || !credential.token.trim()) {
    throw new Error("牛客企业 API 需要 apiKey 和 token。");
  }
}

export async function getQuickJudgeUrl(
  credential: NowCoderCredential,
  input: { paperId: string; userKey: string },
) {
  assertCredential(credential);
  if (!input.paperId.trim() || !input.userKey.trim()) {
    throw new Error("获取判题链接必须提供 paperId 和 userKey。");
  }
  const query = new URLSearchParams({
    api_key: credential.apiKey.trim(),
    paperId: input.paperId.trim(),
    userKey: input.userKey.trim(),
  });
  const response = await fetch(`${BASE_URL}/judging-tests/quick-judge-url?${query}`, {
    headers: {
      accept: "application/json",
      authorization: `Bearer ${credential.token.trim()}`,
      "user-agent": "FocusCode/0.3 (personal study client)",
    },
  });
  const payload = await response.json().catch(async () => {
    throw new Error(`牛客返回不是 JSON：HTTP ${response.status} ${await response.text()}`);
  }) as { code?: number; msg?: string; data?: string | { url?: string } };
  if (!response.ok || (payload.code != null && payload.code !== 0)) {
    throw new Error(`牛客 API ${response.status} ${payload.code ?? ""}: ${payload.msg ?? "调用失败"}`);
  }
  const url = typeof payload.data === "string" ? payload.data : payload.data?.url;
  if (!url) throw new Error("牛客 API 没有返回判题链接。");
  return { url };
}
