import { invokeNative, isTauriRuntime } from "./runtime";

const BASE_URL = "https://leetcode.cn";
const LOCAL_PROXY_URL = "http://127.0.0.1:8787";

export type LeetCodeCredential = {
  session: string;
  csrf: string;
};

export type LeetCodeEndpoint = "main" | "noj-go";

export type GraphQLResponse<T> = {
  data?: T;
  errors?: Array<{ message?: string | null }>;
};

export type PlatformProblem = {
  remoteId: string;
  title: string;
  difficulty: "Easy" | "Medium" | "Hard";
  tags: string[];
  externalUrl: string;
  paidOnly: boolean;
  progress: string;
};

export type PlatformProblemDetail = {
  questionId: string;
  title: string;
  prompt: string;
  contentHtml: string;
  starterCode: string;
  langSlug: string;
  functionName: string;
  hints: string[];
  externalUrl: string;
  exampleTestcases: string;
  sampleInput: string;
  difficulty: "Easy" | "Medium" | "Hard";
  questionFrontendId: string;
  tags: string[];
  likes: number;
  status: string | null;
};

export type LeetCodeProgressStatus = "solved" | "attempted" | "new";

export type LeetCodeProblem = {
  id: number;
  frontendId: string;
  title: string;
  titleEn: string;
  slug: string;
  difficulty: "Easy" | "Medium" | "Hard";
  paidOnly: boolean;
  status: LeetCodeProgressStatus;
  isFavorite: boolean;
  acRate: number | null;
  tags: string[];
};

export type LeetCodeProblemPage = {
  problems: LeetCodeProblem[];
  total: number;
  hasMore: boolean;
};

export type LeetCodeListQuery = {
  skip?: number;
  limit?: number;
  categorySlug?: string;
  searchKeyword?: string;
  difficulty?: "" | "Easy" | "Medium" | "Hard";
  status?: "" | "TO_DO" | "ATTEMPTED" | "SOLVED";
  sortField?:
    | "FRONTEND_ID"
    | "AC_RATE"
    | "DIFFICULTY"
    | "FREQUENCY";
  sortOrder?: "ASCENDING" | "DESCENDING";
};

export type LeetCodeDailyChallenge = {
  date: string;
  userStatus: string;
  slug: string;
  frontendId: string;
  title: string;
  titleEn: string;
  difficulty: "Easy" | "Medium" | "Hard";
  paidOnly: boolean;
  tags: string[];
  status: LeetCodeProgressStatus;
  isFavorite: boolean;
};

export type LeetCodeOverview = {
  username: string;
  userSlug: string;
  avatar: string | null;
  isPremium: boolean;
  checkedInToday: boolean;
  solvedTotal: number;
  easy: number;
  medium: number;
  hard: number;
  beatsPercentage: number | null;
  streak: number;
  totalActiveDays: number;
};

export type LeetCodeSlugProgress = {
  solved: string[];
  attempted: string[];
};

export type LeetCodeSubmissionOutcome = {
  passed: boolean;
  statusDisplay: string;
  output: string;
  passedCount?: number;
  totalCount?: number;
};

export type SubmissionTicket = { submissionId: string };

export type SubmissionDetail = {
  id: string;
  statusDisplay: string;
  passedCount?: number;
  totalCount?: number;
  runtimeDisplay?: string;
  memoryDisplay?: string;
  code?: string;
  output: string;
};

function parseCookie(raw: string) {
  const cookies = new Map<string, string>();
  for (const part of raw.split(/(?:\n|;)\s*/)) {
    const index = part.indexOf("=");
    if (index > 0) cookies.set(part.slice(0, index).trim(), part.slice(index + 1).trim());
  }
  return {
    session: cookies.get("LEETCODE_SESSION") ?? "",
    csrf: cookies.get("csrftoken") ?? "",
  };
}

function headers(cookie: LeetCodeCredential, referer = `${BASE_URL}/`) {
  const base = {
    accept: "application/json",
    "content-type": "application/json",
    origin: BASE_URL,
    referer,
    "user-agent": "FocusCode/0.2 (personal study client)",
    "x-requested-with": "XMLHttpRequest",
  };
  if (!cookie.csrf && !cookie.session) return base;
  return {
    ...base,
    cookie: `csrftoken=${cookie.csrf}; LEETCODE_SESSION=${cookie.session}`,
    "x-csrftoken": cookie.csrf,
  };
}

function graphqlEndpointUrl(endpoint: LeetCodeEndpoint) {
  return endpoint === "noj-go"
    ? `${BASE_URL}/graphql/noj-go/`
    : `${BASE_URL}/graphql/`;
}

export async function requestGraphQLRaw<T>(
  credential: LeetCodeCredential,
  query: string,
  variables: Record<string, unknown> = {},
  endpoint: LeetCodeEndpoint = "main",
): Promise<GraphQLResponse<T>> {
  const url = graphqlEndpointUrl(endpoint);
  const response = await fetch(url, {
    method: "POST",
    headers: headers(credential, url),
    body: JSON.stringify({ query, variables }),
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`LeetCode HTTP ${response.status}: ${text}`);
  }
  try {
    return JSON.parse(text) as GraphQLResponse<T>;
  } catch {
    throw new Error("LeetCode 返回不是 JSON，请求可能被拦截。");
  }
}

export async function requestRestRaw<T>(
  credential: LeetCodeCredential,
  pathname: string,
  method: "GET" | "POST",
  body?: unknown,
): Promise<T> {
  const response = await fetch(`${BASE_URL}${pathname}`, {
    method,
    headers: headers(credential, `${BASE_URL}${pathname}`),
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await response.text();
  if (!response.ok) {
    throw new Error(`LeetCode HTTP ${response.status}: ${text}`);
  }
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error("LeetCode 返回不是 JSON，请求可能被拦截。");
  }
}

async function postLocalProxy<T>(pathname: string, body: unknown): Promise<T> {
  const response = await fetch(`${LOCAL_PROXY_URL}${pathname}`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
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

async function graphql<T>(
  credential: LeetCodeCredential | null,
  query: string,
  variables: Record<string, unknown> = {},
  endpoint: LeetCodeEndpoint = "main",
) {
  let payload: GraphQLResponse<T>;
  if (isTauriRuntime()) {
    payload = await invokeNative<GraphQLResponse<T>>("leetcode_graphql", {
      query,
      variables,
      endpoint,
    });
  } else if (credential) {
    payload = await requestGraphQLRaw<T>(credential, query, variables, endpoint);
  } else {
    payload = await postLocalProxy<GraphQLResponse<T>>(
      "/api/leetcode/graphql",
      { query, variables, endpoint },
    );
  }
  if (payload.errors?.length) {
    throw new Error(
      payload.errors
        .map((error) => error.message || "LeetCode GraphQL 请求失败")
        .join("; "),
    );
  }
  if (!payload.data) throw new Error("LeetCode 返回为空");
  return payload.data;
}

async function rest<T>(
  credential: LeetCodeCredential | null,
  pathname: string,
  method: "GET" | "POST",
  body?: unknown,
) {
  if (isTauriRuntime()) {
    return invokeNative<T>("leetcode_rest", {
      pathname,
      method,
      body: body ?? null,
    });
  }
  if (credential) {
    return requestRestRaw<T>(credential, pathname, method, body);
  }
  return postLocalProxy<T>("/api/leetcode/rest", {
    pathname,
    method,
    body: body ?? null,
  });
}

export function parseLeetCodeCookie(raw: string) {
  const credential = parseCookie(raw);
  if (!credential.session || !credential.csrf) {
    throw new Error("Cookie 必须同时包含 csrftoken 和 LEETCODE_SESSION。");
  }
  return credential;
}

export async function whoami(credential: LeetCodeCredential | null) {
  const data = await graphql<{
    userStatus: {
      isSignedIn?: boolean;
      username?: string;
      userSlug?: string | null;
      avatar?: string | null;
      isPremium?: boolean;
    };
  }>(
    credential,
    `query userStatus { userStatus { isSignedIn username userSlug avatar isPremium } }`,
  );
  if (!data.userStatus.isSignedIn) throw new Error("LeetCode 会话未登录或已过期。");
  return {
    username:
      data.userStatus.username ?? data.userStatus.userSlug ?? "LeetCode 用户",
    userSlug: data.userStatus.userSlug ?? null,
    avatar: data.userStatus.avatar ?? null,
    isPremium: Boolean(data.userStatus.isPremium),
  };
}

export async function fetchProblems(
  credential: LeetCodeCredential | null,
  options: { limit?: number; skip?: number; difficulty?: "Easy" | "Medium" | "Hard" } = {},
) {
  const { limit = 30, skip = 0, difficulty } = options;
  const data = await graphql<{
    problemsetQuestionList: {
      total: number;
      hasMore: boolean;
      questions: Array<{
        title: string;
        titleCn?: string | null;
        titleSlug: string;
        difficulty: "Easy" | "Medium" | "Hard";
        paidOnly: boolean;
        status: string | null;
        topicTags?: Array<{ name?: string; nameTranslated?: string | null }>;
      }>;
    };
  }>(
    credential,
    `query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
      problemsetQuestionList(categorySlug: $categorySlug, limit: $limit, skip: $skip, filters: $filters) {
        total hasMore questions {
          title titleCn titleSlug difficulty paidOnly status
          topicTags { name nameTranslated }
        }
      }
    }`,
    {
      categorySlug: "all-code-essentials",
      limit,
      skip,
      filters: difficulty ? { difficulty: difficulty.toUpperCase() } : undefined,
    },
  );
  return {
    total: data.problemsetQuestionList.total,
    hasMore: data.problemsetQuestionList.hasMore,
    problems: data.problemsetQuestionList.questions.map<PlatformProblem>((question) => ({
      remoteId: question.titleSlug,
      title: question.titleCn || question.title,
      difficulty: question.difficulty,
      tags: (question.topicTags ?? [])
        .map((tag) => tag.nameTranslated || tag.name || "")
        .filter(Boolean)
        .slice(0, 4),
      externalUrl: `${BASE_URL}/problems/${question.titleSlug}/`,
      paidOnly: question.paidOnly,
      progress: question.status === "AC" ? "solved" : question.status === "TRIED" ? "attempted" : "new",
    })),
  };
}

export async function fetchProblemDetail(
  credential: LeetCodeCredential | null,
  slug: string,
) {
  const data = await graphql<{
    question: {
      questionId: string;
      questionFrontendId: string;
      title: string;
      translatedTitle?: string | null;
      translatedContent?: string | null;
      content?: string | null;
      difficulty?: string | null;
      likes?: number | null;
      status?: string | null;
      exampleTestcases?: string | null;
      hints?: string[] | null;
      isPaidOnly: boolean;
      topicTags?: Array<{ name?: string; translatedName?: string | null }> | null;
      codeSnippets?: Array<{ lang: string; langSlug: string; code: string }> | null;
      metaData?: string | null;
    } | null;
  }>(
    credential,
    `query question($titleSlug: String!) {
      question(titleSlug: $titleSlug) {
        questionId questionFrontendId title translatedTitle translatedContent content
        difficulty likes status exampleTestcases hints isPaidOnly
        topicTags { name translatedName }
        codeSnippets { lang langSlug code } metaData
      }
    }`,
    { titleSlug: slug },
  );
  const question = data.question;
  if (!question) throw new Error("题目不存在。");
  if (question.isPaidOnly) throw new Error("这是付费题，FocusCode 不会访问付费内容。");

  let metaData: { name?: string; params?: unknown[] } = {};
  try {
    metaData = question.metaData ? JSON.parse(question.metaData) : {};
  } catch {
    metaData = {};
  }
  const snippets = question.codeSnippets ?? [];
  const preferred =
    snippets.find((item) => item.langSlug === "java") ??
    snippets.find((item) => item.langSlug === "javascript") ??
    snippets.find((item) => item.langSlug === "typescript") ??
    snippets[0];
  if (!preferred) throw new Error("平台未返回可编辑代码模板。");

  const html = question.translatedContent || question.content || "";
  const prompt = html
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
  const exampleTestcases = question.exampleTestcases ?? "";
  const paramCount = Array.isArray(metaData.params) ? metaData.params.length : 0;
  const sampleInput =
    paramCount > 0
      ? exampleTestcases
          .split("\n")
          .filter((line) => line.trim().length > 0)
          .slice(0, paramCount)
          .join("\n")
      : exampleTestcases.trim();

  return {
    questionId: question.questionId,
    title: question.translatedTitle || question.title,
    prompt: prompt || "请点击“打开原题”查看平台完整题面。",
    contentHtml: html,
    starterCode: preferred.code,
    langSlug: preferred.langSlug,
    functionName: metaData.name || "solution",
    hints: question.hints ?? [],
    externalUrl: `${BASE_URL}/problems/${slug}/`,
    exampleTestcases,
    sampleInput,
    difficulty: normalizeDifficulty(question.difficulty),
    questionFrontendId: question.questionFrontendId,
    tags: (question.topicTags ?? [])
      .map((tag) => tag.translatedName || tag.name || "")
      .filter(Boolean),
    likes: question.likes ?? 0,
    status: question.status ?? null,
  } satisfies PlatformProblemDetail;
}

export async function runOnPlatform(
  credential: LeetCodeCredential | null,
  input: { slug: string; questionId: string; code: string; langSlug: string; testInput?: string },
) {
  const isRun = input.testInput !== undefined;
  const path = isRun
    ? `/problems/${input.slug}/interpret_solution/`
    : `/problems/${input.slug}/submit/`;
  const payload: Record<string, unknown> = {
    lang: input.langSlug,
    question_id: input.questionId,
    typed_code: input.code,
    judge_type: "large",
  };
  if (isRun) {
    payload.data_input = input.testInput;
  } else {
    payload.test_mode = false;
  }
  const ticket = await rest<{ interpret_id?: string; submission_id?: string }>(
    credential,
    path,
    "POST",
    payload,
  );
  const id = ticket.interpret_id ?? ticket.submission_id;
  if (!id) throw new Error("平台没有返回判题 ID。");
  return { submissionId: id } satisfies SubmissionTicket;
}

export async function getSubmissionResult(
  credential: LeetCodeCredential | null,
  submissionId: string,
) {
  const result = await rest<{
    state?: string;
    status_msg?: string;
    total_correct?: number;
    total_testcases?: number;
    runtime_display?: string;
    memory_display?: string;
    code?: string;
    runtime_error?: string | null;
    compile_error?: string | null;
    code_output?: string | null;
    expected_output?: string | null;
    std_output?: string | null;
  }>(credential, `/submissions/detail/${submissionId}/check/`, "GET");

  if (result.state === "STARTED" || result.state === "PENDING") {
    return { pending: true as const };
  }
  const output = [
    result.status_msg ?? result.state ?? "UNKNOWN",
    result.runtime_display ? `耗时 ${result.runtime_display}` : "",
    result.memory_display ? `内存 ${result.memory_display}` : "",
    result.total_correct != null ? `通过 ${result.total_correct}/${result.total_testcases}` : "",
    result.compile_error ? `编译错误：${result.compile_error}` : "",
    result.runtime_error ? `运行错误：${result.runtime_error}` : "",
    result.code_output ? `实际输出：${result.code_output}` : "",
    result.expected_output ? `期望输出：${result.expected_output}` : "",
    result.std_output ? `标准输出：${result.std_output}` : "",
  ].filter(Boolean).join("\n");
  return {
    pending: false as const,
    detail: {
      id: submissionId,
      statusDisplay: result.status_msg ?? result.state ?? "UNKNOWN",
      passedCount: result.total_correct,
      totalCount: result.total_testcases,
      runtimeDisplay: result.runtime_display,
      memoryDisplay: result.memory_display,
      code: result.code,
      output,
    } satisfies SubmissionDetail,
  };
}

function normalizeDifficulty(raw: string | null | undefined): "Easy" | "Medium" | "Hard" {
  const value = (raw ?? "").toUpperCase();
  if (value === "EASY") return "Easy";
  if (value === "HARD") return "Hard";
  return "Medium";
}

function normalizeProgressStatus(raw: string | null | undefined): LeetCodeProgressStatus {
  const value = (raw ?? "").toUpperCase();
  if (value === "SOLVED" || value === "AC") return "solved";
  if (value === "ATTEMPTED" || value === "ATTEMPTING" || value === "TRIED") {
    return "attempted";
  }
  return "new";
}

export async function fetchLeetCodeProblems(
  credential: LeetCodeCredential | null,
  options: LeetCodeListQuery = {},
): Promise<LeetCodeProblemPage> {
  const filters: Record<string, unknown> = {};
  if (options.difficulty) {
    filters.difficulty = options.difficulty.toUpperCase();
  }
  if (options.status) {
    filters.status =
      options.status === "SOLVED"
        ? "AC"
        : options.status === "ATTEMPTED"
          ? "TRIED"
          : "NOT_STARTED";
  }
  if (options.sortField) {
    filters.orderBy = options.sortField;
    filters.sortOrder = options.sortOrder ?? "ASCENDING";
  }
  const keyword = options.searchKeyword?.trim();
  if (keyword) filters.searchKeywords = keyword;
  const variables: Record<string, unknown> = {
    categorySlug: options.categorySlug || "all-code-essentials",
    limit: options.limit ?? 50,
    skip: options.skip ?? 0,
    filters,
  };

  const data = await graphql<{
    problemsetQuestionList: {
      total: number;
      hasMore: boolean;
      questions: Array<{
        titleSlug: string;
        title: string;
        titleCn?: string | null;
        frontendQuestionId?: string | null;
        paidOnly?: boolean | null;
        difficulty?: string | null;
        status?: string | null;
        isFavor?: boolean | null;
        acRate?: number | null;
        topicTags?: Array<{ name?: string; nameTranslated?: string | null }> | null;
      }>;
    };
  }>(
    credential,
    `query problemsetQuestionList($categorySlug: String, $limit: Int, $skip: Int, $filters: QuestionListFilterInput) {
      problemsetQuestionList(categorySlug: $categorySlug, limit: $limit, skip: $skip, filters: $filters) {
        total hasMore
        questions {
          title titleCn titleSlug difficulty paidOnly status
          frontendQuestionId acRate isFavor
          topicTags { name nameTranslated }
        }
      }
    }`,
    variables,
  );
  const payload = data.problemsetQuestionList;
  return {
    total: payload.total ?? 0,
    hasMore: Boolean(payload.hasMore),
    problems: (payload.questions ?? []).map<LeetCodeProblem>((question) => {
      const frontendId = question.frontendQuestionId ?? "";
      const numericId = Number.parseInt(frontendId, 10);
      const rawRate = question.acRate;
      return {
        id: Number.isFinite(numericId) ? numericId : 0,
        frontendId,
        title: question.titleCn || question.title,
        titleEn: question.title,
        slug: question.titleSlug,
        difficulty: normalizeDifficulty(question.difficulty),
        paidOnly: Boolean(question.paidOnly),
        status: normalizeProgressStatus(question.status),
        isFavorite: Boolean(question.isFavor),
        acRate:
          typeof rawRate === "number" && Number.isFinite(rawRate)
            ? rawRate <= 1
              ? rawRate * 100
              : rawRate
            : null,
        tags: (question.topicTags ?? [])
          .map((tag) => tag.nameTranslated || tag.name || "")
          .filter(Boolean),
      };
    }),
  };
}

export async function fetchDailyChallenge(
  credential: LeetCodeCredential | null,
): Promise<LeetCodeDailyChallenge | null> {
  const data = await graphql<{
    todayRecord?: Array<{
      date: string;
      userStatus: string;
      question: {
        titleSlug: string;
        title: string;
        translatedTitle?: string | null;
        questionFrontendId: string;
        paidOnly?: boolean | null;
        difficulty?: string | null;
        status?: string | null;
        isInMyFavorites?: boolean | null;
        topicTags?: Array<{ name?: string; nameTranslated?: string | null }> | null;
      };
    }> | null;
  }>(
    credential,
    `query questionOfTodayV2 {
      todayRecord {
        date userStatus
        question {
          titleSlug title translatedTitle questionFrontendId
          paidOnly: isPaidOnly difficulty status isInMyFavorites: isFavor
          topicTags { name slug nameTranslated: translatedName }
        }
      }
    }`,
  );
  const record = Array.isArray(data.todayRecord) ? data.todayRecord[0] : undefined;
  if (!record?.question) return null;
  const question = record.question;
  return {
    date: record.date,
    userStatus: record.userStatus,
    slug: question.titleSlug,
    frontendId: question.questionFrontendId,
    title: question.translatedTitle || question.title,
    titleEn: question.title,
    difficulty: normalizeDifficulty(question.difficulty),
    paidOnly: Boolean(question.paidOnly),
    tags: (question.topicTags ?? [])
      .map((tag) => tag.nameTranslated || tag.name || "")
      .filter(Boolean),
    status: normalizeProgressStatus(question.status),
    isFavorite: Boolean(question.isInMyFavorites),
  };
}

export async function fetchLeetCodeOverview(
  credential: LeetCodeCredential | null,
  userSlug: string | null,
): Promise<LeetCodeOverview> {
  const statusData = await graphql<{
    userStatus: {
      isSignedIn?: boolean;
      checkedInToday?: boolean;
      username?: string;
      userSlug?: string | null;
      avatar?: string | null;
      isPremium?: boolean;
    };
  }>(
    credential,
    `query userStatus { userStatus { isSignedIn checkedInToday username userSlug avatar isPremium } }`,
  );
  const status = statusData.userStatus;
  if (!status.isSignedIn) {
    throw new Error("LeetCode 登录已过期，请在设置中重新登录。");
  }
  const slug = status.userSlug || userSlug || "";
  if (!slug) throw new Error("无法识别 LeetCode 账号。");

  const [progressData, calendarData] = await Promise.all([
    graphql<{
      userProfileUserQuestionProgressV2: {
        numAcceptedQuestions?: Array<{ count?: number; difficulty?: string }> | null;
        userSessionBeatsPercentage?: Array<{ difficulty?: string; percentage?: number }> | null;
        totalQuestionBeatsPercentage?: number | null;
      } | null;
    }>(
      credential,
      `query userProfileUserQuestionProgressV2($userSlug: String!) {
        userProfileUserQuestionProgressV2(userSlug: $userSlug) {
          numAcceptedQuestions { count difficulty }
          numFailedQuestions { count difficulty }
          numUntouchedQuestions { count difficulty }
          userSessionBeatsPercentage { difficulty percentage }
          totalQuestionBeatsPercentage
        }
      }`,
      { userSlug: slug },
    ),
    graphql<{
      userCalendar?: { streak?: number | null; totalActiveDays?: number | null } | null;
    }>(
      credential,
      `query userProfileCalendar($userSlug: String!, $year: Int) {
        userCalendar(userSlug: $userSlug, year: $year) { streak totalActiveDays activeYears recentStreak }
      }`,
      { userSlug: slug, year: new Date().getFullYear() },
      "noj-go",
    ).catch(() => ({ userCalendar: null })),
  ]);
  const progress = progressData.userProfileUserQuestionProgressV2;
  const accepted = progress?.numAcceptedQuestions ?? [];
  const countFor = (difficulty: string) =>
    accepted.find((item) => item.difficulty === difficulty)?.count ?? 0;
  const easy = countFor("EASY");
  const medium = countFor("MEDIUM");
  const hard = countFor("HARD");
  return {
    username: status.username || slug,
    userSlug: slug,
    avatar: status.avatar ?? null,
    isPremium: Boolean(status.isPremium),
    checkedInToday: Boolean(status.checkedInToday),
    solvedTotal: easy + medium + hard,
    easy,
    medium,
    hard,
    beatsPercentage:
      typeof progress?.totalQuestionBeatsPercentage === "number"
        ? progress.totalQuestionBeatsPercentage
        : null,
    streak: calendarData.userCalendar?.streak ?? 0,
    totalActiveDays: calendarData.userCalendar?.totalActiveDays ?? 0,
  };
}

async function fetchSlugsByStatus(
  credential: LeetCodeCredential | null,
  questionStatus: "SOLVED" | "ATTEMPTED",
): Promise<string[]> {
  const slugs: string[] = [];
  let skip = 0;
  for (let page = 0; page < 30; page += 1) {
    const data = await graphql<{
      userProgressQuestionList: {
        totalNum: number;
        questions?: Array<{ titleSlug?: string | null }> | null;
      };
    }>(
      credential,
      `query userProgressQuestionList($filters: UserProgressQuestionListInput) {
        userProgressQuestionList(filters: $filters) { totalNum questions { titleSlug } }
      }`,
      { filters: { skip, limit: 100, questionStatus } },
    );
    const questions = data.userProgressQuestionList.questions ?? [];
    for (const question of questions) {
      if (question.titleSlug) slugs.push(question.titleSlug);
    }
    skip += questions.length;
    if (questions.length === 0 || skip >= data.userProgressQuestionList.totalNum) break;
  }
  return slugs;
}

export async function fetchUserProgressSlugs(
  credential: LeetCodeCredential | null,
): Promise<LeetCodeSlugProgress> {
  const [solved, attempted] = await Promise.all([
    fetchSlugsByStatus(credential, "SOLVED"),
    fetchSlugsByStatus(credential, "ATTEMPTED"),
  ]);
  return { solved, attempted };
}

export async function dailyCheckIn(credential: LeetCodeCredential | null) {
  const data = await graphql<{
    checkin: { checkedIn?: boolean; ok?: boolean; error?: string | null };
  }>(
    credential,
    `mutation dailyCheckin { checkin { checkedIn ok error } }`,
  );
  const result = data.checkin;
  if (!result.ok && result.error) throw new Error(result.error);
  if (!result.ok && !result.checkedIn) throw new Error("LeetCode 打卡失败，请稍后重试。");
  return { checkedIn: Boolean(result.checkedIn ?? result.ok) };
}

export async function fetchDefaultFavoriteSlug(
  credential: LeetCodeCredential | null,
): Promise<string | null> {
  const data = await graphql<{
    myCreatedFavoriteList?: {
      favorites?: Array<{ slug?: string | null; isDefaultList?: boolean | null }> | null;
    } | null;
  }>(
    credential,
    `query myFavoriteList { myCreatedFavoriteList { favorites { slug isDefaultList } } }`,
  );
  const favorites = data.myCreatedFavoriteList?.favorites ?? [];
  return (
    favorites.find((item) => item.isDefaultList)?.slug ??
    favorites[0]?.slug ??
    null
  );
}

export async function addProblemToDefaultFavorite(
  credential: LeetCodeCredential | null,
  questionSlug: string,
) {
  const data = await graphql<{
    addQuestionToDefaultFavoriteV2: { ok?: boolean; error?: string | null };
  }>(
    credential,
    `mutation addQuestionToDefaultFavoriteV2($questionSlug: String!) {
      addQuestionToDefaultFavoriteV2(questionSlug: $questionSlug) { ok error }
    }`,
    { questionSlug },
  );
  const result = data.addQuestionToDefaultFavoriteV2;
  if (!result.ok) throw new Error(result.error || "收藏失败。");
}

export async function removeProblemFromFavorite(
  credential: LeetCodeCredential | null,
  favoriteSlug: string,
  questionSlug: string,
) {
  const data = await graphql<{
    removeQuestionFromFavoriteV2: { ok?: boolean; error?: string | null };
  }>(
    credential,
    `mutation removeQuestionFromFavoriteV2($favoriteSlug: String!, $questionSlug: String!) {
      removeQuestionFromFavoriteV2(favoriteSlug: $favoriteSlug, questionSlug: $questionSlug) { ok error }
    }`,
    { favoriteSlug, questionSlug },
  );
  const result = data.removeQuestionFromFavoriteV2;
  if (!result.ok) throw new Error(result.error || "取消收藏失败。");
}
