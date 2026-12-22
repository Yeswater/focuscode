import express, {
  type NextFunction,
  type Request,
  type Response,
} from "express";
import path from "node:path";
import {
  AuthServiceError,
  AuthServiceUnavailableError,
  LocalAuthServiceClient,
  migrateLegacyLeetCodeCredential,
  type AuthBackend,
} from "./auth-service";
import {
  publicAgentConfig,
  readAgentProviderConfig,
  saveAgentProviderConfig,
  updateAgentModelCatalog,
} from "./agent-config";
import {
  fetchProviderModels,
  streamOpenAiCompletion,
} from "./agent-provider";
import type { AgentModelRequest } from "../src/agent/types";
import { clampAgentMaxOutputTokens } from "../src/agent/providers";
import { LocalAuthManager, resolveAllowedOrigins } from "./local-session";
import {
  fetchNowCoderKnowledge,
  fetchNowCoderProblemHtml,
  fetchNowCoderQuestionDetail,
  fetchNowCoderTopicQuestions,
  fetchNowCoderTopics,
} from "./nowcoder-proxy";
import { readStore, writeStore } from "./store";
import { renderStudyVideo } from "./video-renderer";
import { runJavaFiles } from "./java-runner";
import { topics } from "../src/data/topics";
import { createStudy } from "../src/lib/study";

const GRAPHQL_ENDPOINTS = {
  main: "https://leetcode.cn/graphql/",
  "noj-go": "https://leetcode.cn/graphql/noj-go/",
} as const;

const NOWCODER_PUBLIC_RESOURCES = new Set([
  "topics",
  "knowledge",
  "topic_questions",
  "question_detail",
  "problem_html",
]);

const NOWCODER_ALL_RESOURCES = new Set([
  ...NOWCODER_PUBLIC_RESOURCES,
  "question_count",
  "submission_history",
  "submission_detail",
  "latest_submission",
  "latest_accept_submission",
  "favorite_status",
]);

export type PlatformAppOptions = {
  auth?: AuthBackend;
  localAuth?: LocalAuthManager;
  allowedOrigins?: Iterable<string>;
  legacyCredentialFile?: string;
  runJava?: typeof runJavaFiles;
  renderVideo?: typeof renderStudyVideo;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function isAllowedLeetCodeRest(pathname: string, method: string) {
  if (
    !pathname.startsWith("/") ||
    pathname.startsWith("//") ||
    pathname.includes("://") ||
    pathname.includes("@") ||
    pathname.includes("?") ||
    pathname.includes("#") ||
    pathname.includes("..")
  ) {
    return false;
  }
  if (method === "GET") {
    return /^\/submissions\/detail\/[A-Za-z0-9_-]{1,80}\/check\/$/.test(
      pathname,
    );
  }
  if (method === "POST") {
    return /^\/problems\/[a-z0-9-]{1,120}\/(?:interpret_solution|submit)\/$/.test(
      pathname,
    );
  }
  return false;
}

async function anonymousLeetCodeGraphQL(
  query: string,
  variables: Record<string, unknown>,
  endpoint: "main" | "noj-go",
) {
  let response: globalThis.Response;
  try {
    response = await fetch(GRAPHQL_ENDPOINTS[endpoint], {
      method: "POST",
      headers: {
        accept: "application/json",
        "content-type": "application/json",
        origin: "https://leetcode.cn",
        referer: "https://leetcode.cn/",
        "user-agent": "FocusCode/0.6 (personal study client)",
        "x-requested-with": "XMLHttpRequest",
      },
      body: JSON.stringify({ query, variables }),
    });
  } catch {
    throw new Error("连接 LeetCode 失败，请稍后重试。");
  }
  const raw = await response.text();
  if (!response.ok) {
    throw new Error(`LeetCode HTTP ${response.status}。`);
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    throw new Error("LeetCode 返回不是 JSON，请求可能被拦截。");
  }
}

function statusForError(error: unknown) {
  if (error instanceof AuthServiceUnavailableError) return 503;
  if (error instanceof AuthServiceError) return 400;
  return 400;
}

function toErrorResponse(error: unknown) {
  return {
    ok: false,
    error: error instanceof Error ? error.message : String(error),
  };
}

function actionError(
  response: Response,
  error: unknown,
  fallbackStatus = 400,
) {
  const status =
    error instanceof AuthServiceUnavailableError
      ? 503
      : error instanceof AuthServiceError
        ? statusForError(error)
        : fallbackStatus;
  response.status(status).json(toErrorResponse(error));
}

function queryRecord(request: Request): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(request.query)) {
    if (Array.isArray(value)) result[key] = value[0];
    else result[key] = value;
  }
  return result;
}

export function createPlatformApp(options: PlatformAppOptions = {}) {
  const auth = options.auth ?? new LocalAuthServiceClient();
  const localAuth =
    options.localAuth ??
    new LocalAuthManager();
  const allowedOrigins = new Set(
    options.allowedOrigins ?? resolveAllowedOrigins(),
  );
  const legacyCredentialFile =
    options.legacyCredentialFile ??
    path.join(process.cwd(), ".focuscode.local.json");
  const runJava = options.runJava ?? runJavaFiles;
  const renderVideo = options.renderVideo ?? renderStudyVideo;
  let migrationAttemptedAt = 0;
  let migrationInFlight: Promise<void> | null = null;

  const app = express();
  app.disable("x-powered-by");

  app.use((request, response, next) => {
    if (!request.path.startsWith("/api")) return next();
    response.setHeader("cache-control", "no-store");
    response.setHeader("x-content-type-options", "nosniff");
    response.setHeader("referrer-policy", "no-referrer");
    response.setHeader("vary", "Origin");
    const origin = request.headers.origin;
    if (typeof origin !== "string" || !allowedOrigins.has(origin)) {
      response.status(403).json({
        ok: false,
        error: "未授权的本机来源。",
      });
      return;
    }
    response.setHeader("access-control-allow-origin", origin);
    if (request.method === "OPTIONS") {
      response.setHeader(
        "access-control-allow-methods",
        "GET, POST, PUT, OPTIONS",
      );
      response.setHeader(
        "access-control-allow-headers",
        "authorization, content-type, x-focuscode-bootstrap, x-focuscode-csrf",
      );
      response.setHeader("access-control-max-age", "600");
      response.status(204).end();
      return;
    }
    if (request.path === "/api/auth/bootstrap") return next();
    const authorization = request.headers.authorization;
    const sessionToken =
      typeof authorization === "string" && authorization.startsWith("Bearer ")
        ? authorization.slice("Bearer ".length)
        : null;
    const csrfHeader = request.headers["x-focuscode-csrf"];
    const csrfToken = Array.isArray(csrfHeader) ? csrfHeader[0] : csrfHeader;
    if (!localAuth.verify(sessionToken, csrfToken ?? null)) {
      response.status(401).json({
        ok: false,
        code: "local_auth_invalid",
        error: "本机代理会话无效或已过期。",
      });
      return;
    }
    next();
  });

  app.use(express.json({ limit: "2mb" }));

  async function migrateLegacyCredentialIfNeeded() {
    if (migrationInFlight) return migrationInFlight;
    const now = Date.now();
    if (migrationAttemptedAt > 0 && now - migrationAttemptedAt < 5_000) return;
    migrationAttemptedAt = now;
    migrationInFlight = migrateLegacyLeetCodeCredential(
      auth,
      legacyCredentialFile,
    )
      .then(() => undefined)
      .catch((error) => {
        if (error instanceof AuthServiceUnavailableError) return;
        if (error instanceof Error) {
          console.warn(`旧版本地登录迁移未完成：${error.message}`);
        }
      })
      .finally(() => {
        migrationInFlight = null;
      });
    return migrationInFlight;
  }

  async function runAction<T>(
    action: string,
    payload: Record<string, unknown> = {},
  ): Promise<T> {
    return auth.call<T>(action, payload);
  }

  async function readNowCoder(
    resource: string,
    params: Record<string, unknown>,
  ): Promise<unknown> {
    if (!NOWCODER_ALL_RESOURCES.has(resource)) {
      throw new AuthServiceError("不支持的牛客读取能力。");
    }
    try {
      return await runAction("nowcoder_read", { resource, params });
    } catch (error) {
      if (
        !(error instanceof AuthServiceUnavailableError) ||
        !NOWCODER_PUBLIC_RESOURCES.has(resource)
      ) {
        throw error;
      }
      switch (resource) {
        case "topics":
          return fetchNowCoderTopics();
        case "knowledge": {
          const pid = Number(params.pid);
          if (!Number.isInteger(pid) || pid <= 0 || pid > 100_000_000) {
            throw new AuthServiceError("缺少有效的题单 pid。");
          }
          return fetchNowCoderKnowledge(pid);
        }
        case "topic_questions":
          return fetchNowCoderTopicQuestions(params);
        case "question_detail":
          return fetchNowCoderQuestionDetail(params.uuid);
        case "problem_html":
          return fetchNowCoderProblemHtml(params);
        default:
          throw error;
      }
    }
  }

  app.post("/api/auth/bootstrap", (request, response) => {
    const contentType = request.headers["content-type"] ?? "";
    if (
      !contentType.toLowerCase().startsWith("application/json") ||
      request.headers["x-focuscode-bootstrap"] !== "1"
    ) {
      response.status(403).json({
        ok: false,
        error: "本机会话引导校验失败。",
      });
      return;
    }
    response.json({ ok: true, ...localAuth.issueSession() });
  });

  app.get("/api/health", async (_request, response) => {
    await migrateLegacyCredentialIfNeeded();
    const [leetcodeResult, nowcoderResult] = await Promise.allSettled([
      runAction<Record<string, unknown>>("leetcode_account"),
      runAction<Record<string, unknown>>("nowcoder_account"),
    ]);
    const unavailable =
      (leetcodeResult.status === "rejected" &&
        leetcodeResult.reason instanceof AuthServiceUnavailableError) ||
      (nowcoderResult.status === "rejected" &&
        nowcoderResult.reason instanceof AuthServiceUnavailableError);
    const leetcode =
      leetcodeResult.status === "fulfilled"
        ? leetcodeResult.value
        : {
            connected: false,
            username: null,
            message:
              leetcodeResult.reason instanceof Error
                ? leetcodeResult.reason.message
                : String(leetcodeResult.reason),
          };
    const nowcoder =
      nowcoderResult.status === "fulfilled"
        ? nowcoderResult.value
        : {
            connected: false,
            username: null,
            message:
              nowcoderResult.reason instanceof Error
                ? nowcoderResult.reason.message
                : String(nowcoderResult.reason),
          };
    response.json({
      ok: true,
      connected: Boolean(leetcode.connected),
      username: typeof leetcode.username === "string" ? leetcode.username : null,
      serviceAvailable: !unavailable,
      leetcode,
      nowcoder,
    });
  });

  app.get("/api/agent/config", (_request, response) => {
    try {
      response.json({
        ok: true,
        ...publicAgentConfig(readAgentProviderConfig()),
      });
    } catch (error) {
      response.status(500).json(toErrorResponse(error));
    }
  });

  app.put("/api/agent/config", (request, response) => {
    try {
      response.json({
        ok: true,
        ...saveAgentProviderConfig(
          request.body as Record<string, unknown>,
        ),
      });
    } catch (error) {
      response.status(400).json(toErrorResponse(error));
    }
  });

  app.post("/api/agent/models", async (_request, response) => {
    try {
      const config = readAgentProviderConfig();
      if (!config?.apiKey) {
        response.status(400).json({
          ok: false,
          error: "请先保存模型 API Key，再自动获取模型列表。",
        });
        return;
      }
      const models = await fetchProviderModels(config);
      updateAgentModelCatalog(models, Date.now());
      const updated = readAgentProviderConfig();
      response.json({
        ok: true,
        ...publicAgentConfig(updated),
      });
    } catch (error) {
      response.status(502).json(toErrorResponse(error));
    }
  });

  app.post("/api/agent/complete", async (request, response) => {
    let config;
    try {
      config = readAgentProviderConfig();
      if (!config || !config.apiKey) {
        response.status(400).json({
          ok: false,
          error: "尚未配置教练模型，请先在设置中填写接口、模型和 API Key。",
        });
        return;
      }
    } catch (error) {
      response.status(500).json(toErrorResponse(error));
      return;
    }
    const payload = request.body as Partial<AgentModelRequest>;
    if (
      !payload ||
      typeof payload.requestId !== "string" ||
      !Array.isArray(payload.messages) ||
      !Array.isArray(payload.tools) ||
      payload.messages.length > 200 ||
      payload.tools.length > 30
    ) {
      response.status(400).json({ ok: false, error: "模型请求格式无效。" });
      return;
    }
    const modelRequest: AgentModelRequest = {
      requestId: payload.requestId,
      messages: payload.messages,
      tools: payload.tools,
      maxOutputTokens:
        typeof payload.maxOutputTokens === "number"
          ? clampAgentMaxOutputTokens(payload.maxOutputTokens)
          : undefined,
    };
    response.status(200);
    response.setHeader("content-type", "application/x-ndjson; charset=utf-8");
    response.setHeader("cache-control", "no-store, no-transform");
    response.setHeader("x-accel-buffering", "no");
    response.flushHeaders();
    const controller = new AbortController();
    response.on("close", () => {
      if (!response.writableEnded) controller.abort();
    });
    try {
      await streamOpenAiCompletion(
        modelRequest,
        config,
        (event) => {
          if (!response.writableEnded) {
            response.write(`${JSON.stringify(event)}\n`);
          }
        },
        controller.signal,
      );
    } catch (error) {
      if (controller.signal.aborted) return;
      const message =
        error instanceof Error ? error.message : "模型请求失败。";
      if (!response.writableEnded) {
        response.write(
          `${JSON.stringify({ type: "error", message: message.slice(0, 500) })}\n`,
        );
      }
    } finally {
      if (!response.writableEnded) response.end();
    }
  });

  app.post("/api/leetcode/login", async (request, response) => {
    const cookie =
      typeof request.body?.cookie === "string" ? request.body.cookie : "";
    if (!cookie.trim() || cookie.length > 16_384) {
      response.status(400).json({
        ok: false,
        error: "请粘贴包含 csrftoken 与 LEETCODE_SESSION 的 Cookie。",
      });
      return;
    }
    try {
      const account = await runAction<Record<string, unknown>>(
        "leetcode_import_session",
        { cookie },
      );
      response.json({
        ok: true,
        connected: Boolean(account.connected),
        username: typeof account.username === "string" ? account.username : null,
        account,
      });
    } catch (error) {
      actionError(response, error, 400);
    }
  });

  async function logoutLeetCode(_request: Request, response: Response) {
    try {
      const account = await runAction("leetcode_logout");
      response.json({ ok: true, account });
    } catch (error) {
      actionError(response, error, 400);
    }
  }

  app.post("/api/logout", logoutLeetCode);
  app.post("/api/leetcode/logout", logoutLeetCode);
  app.post("/api/leetcode/restore", async (_request, response) => {
    try {
      const account = await runAction("leetcode_restore_session");
      response.json({ ok: true, account });
    } catch (error) {
      actionError(response, error, 400);
    }
  });

  app.post("/api/nowcoder/logout", async (_request, response) => {
    try {
      const account = await runAction("nowcoder_logout");
      response.json({ ok: true, account });
    } catch (error) {
      actionError(response, error, 400);
    }
  });
  app.post("/api/nowcoder/restore", async (_request, response) => {
    try {
      const account = await runAction("nowcoder_restore_session");
      response.json({ ok: true, account });
    } catch (error) {
      actionError(response, error, 400);
    }
  });

  app.post("/api/leetcode/graphql", async (request, response) => {
    const query =
      typeof request.body?.query === "string" ? request.body.query : "";
    if (!query || query.length > 200_000) {
      response.status(400).json({ ok: false, error: "无效的 LeetCode 查询。" });
      return;
    }
    const endpointRaw = request.body?.endpoint;
    if (
      endpointRaw !== undefined &&
      endpointRaw !== null &&
      endpointRaw !== "main" &&
      endpointRaw !== "noj-go"
    ) {
      response.status(400).json({ ok: false, error: "不支持的 LeetCode 接口。" });
      return;
    }
    const endpoint = endpointRaw === "noj-go" ? "noj-go" : "main";
    const variables = request.body?.variables ?? {};
    if (!isRecord(variables)) {
      response.status(400).json({ ok: false, error: "LeetCode 变量必须是对象。" });
      return;
    }
    try {
      const payload = await runAction("leetcode_graphql", {
        query,
        variables,
        endpoint,
      });
      response.json(payload);
    } catch (error) {
      if (error instanceof AuthServiceUnavailableError) {
        try {
          response.json(
            await anonymousLeetCodeGraphQL(query, variables, endpoint),
          );
        } catch (anonymousError) {
          actionError(response, anonymousError, 502);
        }
        return;
      }
      actionError(response, error, 400);
    }
  });

  app.post("/api/leetcode/rest", async (request, response) => {
    const pathname =
      typeof request.body?.pathname === "string" ? request.body.pathname : "";
    const rawMethod = request.body?.method;
    if (rawMethod !== "GET" && rawMethod !== "POST") {
      response.status(400).json({
        ok: false,
        error: "只支持白名单内的 GET 与 POST 请求。",
      });
      return;
    }
    const method = rawMethod;
    if (!isAllowedLeetCodeRest(pathname, method)) {
      response.status(400).json({
        ok: false,
        error: "该 LeetCode 请求能力不在白名单内。",
      });
      return;
    }
    try {
      response.json(
        await runAction("leetcode_rest", {
          pathname,
          method,
          body: request.body?.body ?? null,
        }),
      );
    } catch (error) {
      actionError(response, error, 400);
    }
  });

  app.post("/api/nowcoder/read", async (request, response) => {
    const resource =
      typeof request.body?.resource === "string" ? request.body.resource : "";
    const params = request.body?.params ?? {};
    if (!NOWCODER_ALL_RESOURCES.has(resource) || !isRecord(params)) {
      response.status(400).json({ ok: false, error: "无效的牛客读取能力。" });
      return;
    }
    try {
      response.json({
        ok: true,
        data: await readNowCoder(resource, params),
      });
    } catch (error) {
      actionError(response, error, 400);
    }
  });

  app.get("/api/nowcoder/topics", async (_request, response) => {
    try {
      response.json(await readNowCoder("topics", {}));
    } catch (error) {
      actionError(response, error, 502);
    }
  });

  app.get("/api/nowcoder/knowledge", async (request, response) => {
    try {
      const rawPid = request.query.pid;
      const pid = Number(Array.isArray(rawPid) ? rawPid[0] : rawPid);
      if (!Number.isInteger(pid) || pid <= 0 || pid > 100_000_000) {
        throw new Error("缺少有效的题单 pid。");
      }
      response.json(await readNowCoder("knowledge", { pid }));
    } catch (error) {
      actionError(response, error, 400);
    }
  });

  app.get("/api/nowcoder/topic-questions", async (request, response) => {
    try {
      response.json(
        await readNowCoder("topic_questions", queryRecord(request)),
      );
    } catch (error) {
      actionError(response, error, 502);
    }
  });

  app.get("/api/nowcoder/question-detail", async (request, response) => {
    try {
      response.json(await readNowCoder("question_detail", queryRecord(request)));
    } catch (error) {
      actionError(response, error, 400);
    }
  });

  app.get("/api/nowcoder/problem-html", async (request, response) => {
    try {
      const html = await readNowCoder(
        "problem_html",
        queryRecord(request),
      );
      response.type("text/html; charset=utf-8").send(html);
    } catch (error) {
      actionError(response, error, 400);
    }
  });

  app.post("/api/nowcoder/judge", async (request, response) => {
    if (!isRecord(request.body)) {
      response.status(400).json({ ok: false, error: "请求参数必须是对象。" });
      return;
    }
    try {
      response.json({
        ok: true,
        data: await runAction("nowcoder_judge", request.body),
      });
    } catch (error) {
      actionError(response, error, 400);
    }
  });

  app.post("/api/nowcoder/favorite", async (request, response) => {
    if (!isRecord(request.body)) {
      response.status(400).json({ ok: false, error: "请求参数必须是对象。" });
      return;
    }
    try {
      response.json({
        ok: true,
        data: await runAction("nowcoder_set_favorite", request.body),
      });
    } catch (error) {
      actionError(response, error, 400);
    }
  });

  app.post("/api/videos/render", async (request, response) => {
    try {
      const topicId = String(request.body?.topicId ?? "");
      const topic = topics.find((item) => item.id === topicId);
      if (!topic) {
        throw new Error(
          "只有内置题支持当前本机视频渲染；平台题先保存通用学习模板后回源学习。",
        );
      }
      const videoScript = String(
        request.body?.videoScript ?? createStudy(topic).videoScript,
      );
      const video = await renderVideo(topic, videoScript);
      const store = await readStore();
      store.videos[topicId] = video;
      await writeStore(store);
      response.json({ ok: true, video });
    } catch (error) {
      actionError(response, error, 400);
    }
  });

  app.post("/api/judge/java", async (request, response) => {
    try {
      const files = Array.isArray(request.body?.files)
        ? request.body.files
        : [];
      const mainClass = String(request.body?.mainClass ?? "");
      const stdin = String(request.body?.stdin ?? "");
      const result = await runJava({
        files: files.map((file: { name?: unknown; content?: unknown }) => ({
          name: String(file?.name ?? ""),
          content: String(file?.content ?? ""),
        })),
        mainClass,
        stdin,
      });
      response.json(result);
    } catch (error) {
      actionError(response, error, 400);
    }
  });

  app.get("/api/videos/:topicId", async (request, response) => {
    try {
      const store = await readStore();
      const video = store.videos[request.params.topicId];
      if (!video) throw new Error("该题还没有已渲染视频。");
      response.json({ ok: true, video });
    } catch (error) {
      actionError(response, error, 400);
    }
  });

  app.use(
    "/media/videos",
    express.static(path.join(process.cwd(), "exports", "videos")),
  );

  app.use(
    (
      error: unknown,
      request: Request,
      response: Response,
      _next: NextFunction,
    ) => {
      if (request.path.startsWith("/api")) {
        const status =
          typeof error === "object" &&
          error !== null &&
          "status" in error &&
          typeof (error as { status?: unknown }).status === "number"
            ? (error as { status: number }).status
            : 500;
        response.status(status).json({
          ok: false,
          error: status === 413 ? "请求体过大。" : "本机代理请求失败。",
        });
        return;
      }
      response.status(500).end();
    },
  );

  return app;
}
