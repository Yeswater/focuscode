const WWW_ORIGIN = "https://www.nowcoder.com";
const GATEWAY_ORIGIN = "https://gw-c.nowcoder.com";
const QUESTION_BANK_ORIGIN = "https://questionbank.nowcoder.com";
const REQUEST_TIMEOUT_MS = 15_000;
const COMMON_HEADERS = {
  accept: "application/json, text/plain, */*",
  "accept-language": "zh-CN,zh;q=0.9",
  origin: WWW_ORIGIN,
  referer: "https://www.nowcoder.com/practice",
  "user-agent": "FocusCode/0.6 (personal study client)",
  "x-requested-with": "XMLHttpRequest",
};

type QueryInput = Record<string, unknown>;

function singleValue(value: unknown): string | null {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  if (Array.isArray(value) && value.length > 0) return singleValue(value[0]);
  return null;
}

function parseInteger(
  value: unknown,
  name: string,
  min: number,
  max: number,
): number {
  const raw = singleValue(value);
  if (!raw) throw new Error(`缺少参数 ${name}。`);
  const parsed = Number(raw);
  if (!Number.isInteger(parsed) || parsed < min || parsed > max) {
    throw new Error(`参数 ${name} 超出允许范围。`);
  }
  return parsed;
}

function optionalInteger(
  value: unknown,
  name: string,
  min: number,
  max: number,
): number | null {
  if (value == null || singleValue(value) === "") return null;
  return parseInteger(value, name, min, max);
}

function parseUuid(value: unknown): string {
  const uuid = singleValue(value);
  if (
    !uuid ||
    uuid.length < 8 ||
    uuid.length > 80 ||
    !/^[A-Za-z0-9_-]+$/.test(uuid)
  ) {
    throw new Error("无效的牛客题目 UUID。");
  }
  return uuid;
}

async function requestWithTimeout(
  url: URL,
  headers: Record<string, string>,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      headers,
      redirect: "follow",
      signal: controller.signal,
    });
  } catch (error) {
    if (controller.signal.aborted) {
      throw new Error("连接牛客超时，请稍后重试。");
    }
    throw new Error(
      `连接牛客失败：${error instanceof Error ? error.message : String(error)}`,
    );
  } finally {
    clearTimeout(timer);
  }
}

async function fetchJson(url: URL): Promise<unknown> {
  const response = await requestWithTimeout(url, COMMON_HEADERS);
  if (!response.ok) {
    const body = (await response.text()).replace(/\s+/g, " ").slice(0, 160);
    throw new Error(`牛客 HTTP ${response.status}：${body}`);
  }
  try {
    return (await response.json()) as unknown;
  } catch {
    throw new Error("牛客返回不是 JSON，请求可能被拦截。");
  }
}

export async function fetchNowCoderTopics(): Promise<unknown> {
  return fetchJson(
    new URL("/api/questiontraining/coding/getQuestionTopic", WWW_ORIGIN),
  );
}

export async function fetchNowCoderKnowledge(pid: number): Promise<unknown> {
  const url = new URL(
    "/api/sparta/coding/getKnowledgeQuestionList",
    GATEWAY_ORIGIN,
  );
  url.searchParams.set("pid", String(pid));
  return fetchJson(url);
}

export async function fetchNowCoderTopicQuestions(
  query: QueryInput,
): Promise<unknown> {
  const url = new URL(
    "/api/questiontraining/coding/getTopicQuestion",
    WWW_ORIGIN,
  );
  url.searchParams.set(
    "topicId",
    String(parseInteger(query.topicId, "topicId", 1, 100_000_000)),
  );
  url.searchParams.set(
    "page",
    String(optionalInteger(query.page, "page", 1, 10_000_000) ?? 1),
  );
  url.searchParams.set(
    "pageSize",
    String(optionalInteger(query.pageSize, "pageSize", 1, 100) ?? 50),
  );
  const difficulty = optionalInteger(query.difficulty, "difficulty", 1, 5);
  if (difficulty != null) {
    url.searchParams.set("difficulty", String(difficulty));
  }
  const judgeStatus = optionalInteger(
    query.judgeStatus,
    "judgeStatus",
    1,
    3,
  );
  if (judgeStatus != null) {
    url.searchParams.set("judgeStatus", String(judgeStatus));
  }
  const title = singleValue(query.title);
  if (title) {
    if (title.length > 80) throw new Error("搜索关键词过长。");
    url.searchParams.set("title", title);
  }
  const tags = singleValue(query.tags);
  if (tags) {
    if (tags.length > 120 || !/^[0-9,\s]+$/.test(tags)) {
      throw new Error("无效的标签筛选。");
    }
    url.searchParams.set("tags", tags);
  }
  const order = singleValue(query.order);
  if (order) {
    if (
      !["questionId", "difficulty", "acceptRate", "total", "time"].includes(
        order,
      )
    ) {
      throw new Error("无效的排序字段。");
    }
    url.searchParams.set("order", order);
  }
  const asc = singleValue(query.asc);
  if (asc === "true" || asc === "false") {
    url.searchParams.set("asc", asc);
  }
  return fetchJson(url);
}

export async function fetchNowCoderQuestionDetail(
  uuidValue: unknown,
): Promise<unknown> {
  const uuid = parseUuid(uuidValue);
  const url = new URL(
    "/api/qmp/question/detail/by-uuid",
    QUESTION_BANK_ORIGIN,
  );
  url.searchParams.set("uuid", uuid);
  url.searchParams.set("version", "3");
  url.searchParams.set("sceneType", "3001");
  return fetchJson(url);
}

export async function fetchNowCoderProblemHtml(
  query: QueryInput,
): Promise<string> {
  const uuid = parseUuid(query.uuid);
  const url = new URL(`/practice/${encodeURIComponent(uuid)}`, WWW_ORIGIN);
  const tpId = optionalInteger(query.tpId, "tpId", 1, 100_000_000);
  const tqId = optionalInteger(query.tqId, "tqId", 1, 100_000_000);
  if (tpId != null) url.searchParams.set("tpId", String(tpId));
  if (tqId != null) url.searchParams.set("tqId", String(tqId));
  const response = await requestWithTimeout(url, {
    ...COMMON_HEADERS,
    accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    referer: "https://www.nowcoder.com/",
  });
  if (!response.ok) {
    const body = (await response.text()).replace(/\s+/g, " ").slice(0, 160);
    throw new Error(`牛客题目页 HTTP ${response.status}：${body}`);
  }
  return response.text();
}
