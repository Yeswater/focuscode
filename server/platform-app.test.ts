import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { createServer, type Server } from "node:http";
import { test } from "node:test";
import {
  AuthServiceError,
  AuthServiceUnavailableError,
  LocalAuthServiceClient,
  migrateLegacyLeetCodeCredential,
  type AuthBackend,
} from "./auth-service";
import {
  ensureInstallationSecret,
  resolveAuthServiceTokenFile,
} from "./app-data";
import {
  LocalAuthManager,
  resolveAllowedOrigins,
} from "./local-session";
import { createPlatformApp } from "./platform-app";

const ORIGIN = "http://localhost:5173";
const SECRET = "9".repeat(64);

type LeetcodeRecord = {
  rawCredential: string;
  account: Record<string, unknown>;
};

type FakeStore = {
  leetcode: LeetcodeRecord | null;
  nowcoder: Record<string, unknown> | null;
};

class FakeAuthBackend implements AuthBackend {
  readonly store: FakeStore;
  readonly calls: Array<{ action: string; payload: Record<string, unknown> }> = [];
  delayMs = 0;
  failImport = false;
  maxConcurrent = 0;
  private inFlight = 0;

  constructor(store: FakeStore = { leetcode: null, nowcoder: null }) {
    this.store = store;
  }

  async call<T>(
    action: string,
    payload: Record<string, unknown> = {},
  ): Promise<T> {
    this.calls.push({ action, payload });
    this.inFlight += 1;
    this.maxConcurrent = Math.max(this.maxConcurrent, this.inFlight);
    try {
      if (this.delayMs > 0) {
        await new Promise((resolve) => setTimeout(resolve, this.delayMs));
      }
      return (await this.dispatch(action, payload)) as T;
    } finally {
      this.inFlight -= 1;
    }
  }

  private async dispatch(action: string, payload: Record<string, unknown>) {
    switch (action) {
      case "leetcode_account":
        return this.store.leetcode?.account ?? {
          connected: false,
          username: null,
          avatar: null,
          userSlug: null,
          isPremium: false,
          message: null,
          authorizationRequired: false,
        };
      case "leetcode_restore_session":
        return this.store.leetcode?.account ?? {
          connected: false,
          username: null,
          avatar: null,
          userSlug: null,
          isPremium: false,
          message: "需要确认钥匙串访问权限",
          authorizationRequired: true,
        };
      case "leetcode_import_session": {
        if (this.failImport) throw new AuthServiceError("测试导入失败");
        if (typeof payload.cookie !== "string") {
          throw new AuthServiceError("缺少 Cookie");
        }
        const account = {
          connected: true,
          username: "alice",
          avatar: null,
          userSlug: "alice",
          isPremium: false,
          message: null,
          authorizationRequired: false,
        };
        this.store.leetcode = {
          rawCredential: payload.cookie,
          account,
        };
        return account;
      }
      case "leetcode_logout":
        this.store.leetcode = null;
        return {
          connected: false,
          username: null,
          avatar: null,
          userSlug: null,
          isPremium: false,
          message: null,
        };
      case "leetcode_graphql":
        return { data: { query: payload.query, variables: payload.variables } };
      case "leetcode_rest":
        return {
          accepted: true,
          pathname: payload.pathname,
          method: payload.method,
        };
      case "nowcoder_account":
        return this.store.nowcoder ?? {
          connected: false,
          username: null,
          avatar: null,
          userId: null,
          isMember: false,
          message: null,
          authorizationRequired: false,
        };
      case "nowcoder_restore_session":
        return this.store.nowcoder ?? {
          connected: false,
          username: null,
          avatar: null,
          userId: null,
          isMember: false,
          message: "需要确认钥匙串访问权限",
          authorizationRequired: true,
        };
      case "nowcoder_logout":
        this.store.nowcoder = null;
        return {
          connected: false,
          username: null,
          avatar: null,
          userId: null,
          isMember: false,
          message: null,
          authorizationRequired: false,
        };
      case "nowcoder_read":
        if (
          ["favorite_status", "submission_history", "latest_submission"].includes(
            String(payload.resource),
          ) &&
          !this.store.nowcoder
        ) {
          throw new AuthServiceError("尚未登录牛客");
        }
        return {
          resource: payload.resource,
          params: payload.params,
        };
      case "nowcoder_judge":
        return {
          submissionId: "submission-1",
          status: 5,
          finished: true,
          passed: true,
          verdict: "通过全部用例",
          output: "通过全部用例",
          rightCaseNum: 3,
          allCaseNum: 3,
          timeConsumption: 1,
          memoryConsumption: 1,
          isSelfTest: false,
          stdout: "",
          userOutput: "",
          expectedOutput: "",
          userInput: "",
        };
      case "nowcoder_set_favorite":
        return { following: payload.follow };
      default:
        throw new AuthServiceError("unknown action");
    }
  }
}

async function startServer(app: ReturnType<typeof createPlatformApp>) {
  const server = await new Promise<Server>((resolve) => {
    const listener = app.listen(0, "127.0.0.1", () => resolve(listener));
  });
  const address = server.address();
  if (!address || typeof address === "string") {
    throw new Error("测试服务器未绑定端口");
  }
  return {
    baseUrl: `http://127.0.0.1:${address.port}`,
    async close() {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()));
      });
    },
  };
}

async function bootstrap(
  baseUrl: string,
  origin = ORIGIN,
): Promise<{
  sessionToken: string;
  csrfToken: string;
  expiresAt: number;
}> {
  const response = await fetch(`${baseUrl}/api/auth/bootstrap`, {
    method: "POST",
    headers: {
      origin,
      "content-type": "application/json",
      "x-focuscode-bootstrap": "1",
    },
    body: "{}",
  });
  assert.equal(response.status, 200);
  const payload = (await response.json()) as {
    sessionToken: string;
    csrfToken: string;
    expiresAt: number;
  };
  return payload;
}

function authHeaders(
  session: { sessionToken: string; csrfToken: string },
  origin = ORIGIN,
) {
  return {
    origin,
    authorization: `Bearer ${session.sessionToken}`,
    "x-focuscode-csrf": session.csrfToken,
    "content-type": "application/json",
  };
}

test("本机 HTTP 仅接受明确 Origin，并校验安装令牌与会话 CSRF", async () => {
  const fake = new FakeAuthBackend();
  const app = createPlatformApp({
    auth: fake,
    localAuth: new LocalAuthManager({ secret: SECRET }),
    allowedOrigins: [ORIGIN],
  });
  const server = await startServer(app);
  try {
    const rejectedBootstrap = await fetch(`${server.baseUrl}/api/auth/bootstrap`, {
      method: "POST",
      headers: {
        origin: "http://localhost:9999",
        "content-type": "application/json",
        "x-focuscode-bootstrap": "1",
      },
      body: "{}",
    });
    assert.equal(rejectedBootstrap.status, 403);
    assert.equal(rejectedBootstrap.headers.get("access-control-allow-origin"), null);

    const missingBootstrapHeader = await fetch(
      `${server.baseUrl}/api/auth/bootstrap`,
      {
        method: "POST",
        headers: { origin: ORIGIN, "content-type": "application/json" },
        body: "{}",
      },
    );
    assert.equal(missingBootstrapHeader.status, 403);

    const session = await bootstrap(server.baseUrl);
    assert.match(session.sessionToken, /^[a-f0-9]+\.[a-f0-9]+$/);
    assert.match(session.csrfToken, /^[a-f0-9]{64}$/);
    assert.equal(JSON.stringify(session).includes(SECRET), false);

    const preflight = await fetch(`${server.baseUrl}/api/health`, {
      method: "OPTIONS",
      headers: {
        origin: ORIGIN,
        "access-control-request-headers":
          "authorization, content-type, x-focuscode-csrf",
      },
    });
    assert.equal(preflight.status, 204);
    assert.equal(preflight.headers.get("access-control-allow-origin"), ORIGIN);
    assert.equal(
      preflight.headers.get("access-control-allow-headers"),
      "authorization, content-type, x-focuscode-bootstrap, x-focuscode-csrf",
    );

    const evilOrigin = await fetch(`${server.baseUrl}/api/health`, {
      headers: authHeaders(session, "https://evil.example"),
    });
    assert.equal(evilOrigin.status, 403);
    assert.equal(evilOrigin.headers.get("access-control-allow-origin"), null);

    const missingOrigin = await fetch(`${server.baseUrl}/api/health`, {
      headers: {
        authorization: `Bearer ${session.sessionToken}`,
        "x-focuscode-csrf": session.csrfToken,
      },
    });
    assert.equal(missingOrigin.status, 403);

    const missingToken = await fetch(`${server.baseUrl}/api/health`, {
      headers: { origin: ORIGIN, "x-focuscode-csrf": session.csrfToken },
    });
    assert.equal(missingToken.status, 401);
    assert.equal(
      ((await missingToken.json()) as { code?: string }).code,
      "local_auth_invalid",
    );

    const wrongCsrf = await fetch(`${server.baseUrl}/api/health`, {
      headers: {
        ...authHeaders(session),
        "x-focuscode-csrf": "0".repeat(64),
      },
    });
    assert.equal(wrongCsrf.status, 401);

    const wrongToken = await fetch(`${server.baseUrl}/api/health`, {
      headers: {
        ...authHeaders(session),
        authorization: `Bearer ${session.sessionToken.slice(0, -1)}${
          session.sessionToken.endsWith("0") ? "1" : "0"
        }`,
      },
    });
    assert.equal(wrongToken.status, 401);
  } finally {
    await server.close();
  }
});

test("LeetCode 与牛客登录态通过共享服务双向同步，退出立即失效", async () => {
  const fake = new FakeAuthBackend();
  const app = createPlatformApp({
    auth: fake,
    localAuth: new LocalAuthManager({ secret: SECRET }),
    allowedOrigins: [ORIGIN],
    legacyCredentialFile: path.join(os.tmpdir(), `no-legacy-${Date.now()}.json`),
  });
  const server = await startServer(app);
  try {
    const session = await bootstrap(server.baseUrl);
    fake.store.nowcoder = {
      connected: true,
      username: "bob",
      avatar: null,
      userId: 42,
      isMember: false,
      message: null,
    };
    let health = await fetch(`${server.baseUrl}/api/health`, {
      headers: authHeaders(session),
    });
    assert.equal(health.status, 200);
    let healthPayload = (await health.json()) as Record<string, any>;
    assert.equal(healthPayload.serviceAvailable, true);
    assert.equal(healthPayload.leetcode.connected, false);
    assert.equal(healthPayload.nowcoder.connected, true);
    assert.equal(healthPayload.nowcoder.username, "bob");
    fake.store.nowcoder = {
      ...fake.store.nowcoder,
      authorizationRequired: true,
      message: "需要确认钥匙串访问权限",
    };
    const restoreNowCoder = await fetch(
      `${server.baseUrl}/api/nowcoder/restore`,
      {
        method: "POST",
        headers: authHeaders(session),
        body: "{}",
      },
    );
    assert.equal(restoreNowCoder.status, 200);
    assert.equal(fake.calls.at(-1)?.action, "nowcoder_restore_session");
    fake.store.nowcoder = {
      ...fake.store.nowcoder,
      authorizationRequired: false,
      message: null,
    };

    const secretSession = "sensitive-session-value";
    const secretCsrf = "sensitive-csrf-value";
    const login = await fetch(`${server.baseUrl}/api/leetcode/login`, {
      method: "POST",
      headers: authHeaders(session),
      body: JSON.stringify({
        cookie: `csrftoken=${secretCsrf}; LEETCODE_SESSION=${secretSession}`,
      }),
    });
    assert.equal(login.status, 200);
    const loginText = await login.text();
    assert.equal(loginText.includes(secretSession), false);
    assert.equal(loginText.includes(secretCsrf), false);
    assert.equal(loginText.includes("LEETCODE_SESSION"), false);
    assert.equal(loginText.includes("csrftoken"), false);

    assert.equal(fake.store.leetcode?.account.connected, true);
    health = await fetch(`${server.baseUrl}/api/health`, {
      headers: authHeaders(session),
    });
    healthPayload = (await health.json()) as Record<string, any>;
    const healthText = JSON.stringify(healthPayload);
    assert.equal(healthText.includes(secretSession), false);
    assert.equal(healthText.includes(secretCsrf), false);
    assert.equal(healthPayload.leetcode.connected, true);
    assert.equal(healthPayload.leetcode.username, "alice");
    const restoreLeetCode = await fetch(
      `${server.baseUrl}/api/leetcode/restore`,
      {
        method: "POST",
        headers: authHeaders(session),
        body: "{}",
      },
    );
    assert.equal(restoreLeetCode.status, 200);
    assert.equal(fake.calls.at(-1)?.action, "leetcode_restore_session");

    const favorite = await fetch(`${server.baseUrl}/api/nowcoder/read`, {
      method: "POST",
      headers: authHeaders(session),
      body: JSON.stringify({
        resource: "favorite_status",
        params: { questionId: 123 },
      }),
    });
    assert.equal(favorite.status, 200);
    assert.equal(
      ((await favorite.json()) as { data: { resource: string } }).data.resource,
      "favorite_status",
    );

    const judge = await fetch(`${server.baseUrl}/api/nowcoder/judge`, {
      method: "POST",
      headers: authHeaders(session),
      body: JSON.stringify({
        questionId: 123,
        code: "class Main {}",
        language: 4,
        submitType: 2,
      }),
    });
    assert.equal(judge.status, 200);
    assert.equal(
      ((await judge.json()) as { data: { passed: boolean } }).data.passed,
      true,
    );

    const setFavorite = await fetch(`${server.baseUrl}/api/nowcoder/favorite`, {
      method: "POST",
      headers: authHeaders(session),
      body: JSON.stringify({ questionId: 123, follow: true }),
    });
    assert.equal(setFavorite.status, 200);
    assert.equal(
      ((await setFavorite.json()) as { data: { following: boolean } }).data
        .following,
      true,
    );

    const logoutLeetcode = await fetch(
      `${server.baseUrl}/api/leetcode/logout`,
      {
        method: "POST",
        headers: authHeaders(session),
        body: "{}",
      },
    );
    assert.equal(logoutLeetcode.status, 200);
    assert.equal(fake.store.leetcode, null);

    const logoutNowcoder = await fetch(
      `${server.baseUrl}/api/nowcoder/logout`,
      {
        method: "POST",
        headers: authHeaders(session),
        body: "{}",
      },
    );
    assert.equal(logoutNowcoder.status, 200);
    assert.equal(fake.store.nowcoder, null);

    health = await fetch(`${server.baseUrl}/api/health`, {
      headers: authHeaders(session),
    });
    healthPayload = (await health.json()) as Record<string, any>;
    assert.equal(healthPayload.leetcode.connected, false);
    assert.equal(healthPayload.nowcoder.connected, false);
  } finally {
    await server.close();
  }
});

test("平台 REST、GraphQL 与牛客能力只转发白名单字段且拒绝任意 URL/方法", async () => {
  const fake = new FakeAuthBackend();
  const app = createPlatformApp({
    auth: fake,
    localAuth: new LocalAuthManager({ secret: SECRET }),
    allowedOrigins: [ORIGIN],
  });
  const server = await startServer(app);
  try {
    const session = await bootstrap(server.baseUrl);
    for (const body of [
      {
        pathname: "https://evil.example/graphql/",
        method: "GET",
      },
      { pathname: "//evil.example/path", method: "GET" },
      { pathname: "/submissions/detail/../check/", method: "GET" },
      { pathname: "/problems/two-sum/submit/extra", method: "POST" },
      { pathname: "/api/user/delete/", method: "POST" },
      { pathname: "/submissions/detail/123/check/", method: "DELETE" },
    ]) {
      const response = await fetch(`${server.baseUrl}/api/leetcode/rest`, {
        method: "POST",
        headers: authHeaders(session),
        body: JSON.stringify(body),
      });
      assert.equal(response.status, 400, JSON.stringify(body));
    }
    assert.equal(
      fake.calls.some((call) => call.action === "leetcode_rest"),
      false,
    );

    const endpoint = await fetch(`${server.baseUrl}/api/leetcode/graphql`, {
      method: "POST",
      headers: authHeaders(session),
      body: JSON.stringify({
        query: "query userStatus { userStatus { isSignedIn } }",
        variables: {},
        endpoint: "https://evil.example/graphql/",
      }),
    });
    assert.equal(endpoint.status, 400);

    const graphql = await fetch(`${server.baseUrl}/api/leetcode/graphql`, {
      method: "POST",
      headers: authHeaders(session),
      body: JSON.stringify({
        query: "query allowed { ok }",
        variables: { value: 1 },
        endpoint: "main",
        url: "https://evil.example/",
        headers: { cookie: "should-not-forward" },
        method: "PUT",
      }),
    });
    assert.equal(graphql.status, 200);
    const lastGraphql = fake.calls
      .filter((call) => call.action === "leetcode_graphql")
      .at(-1);
    assert.deepEqual(Object.keys(lastGraphql?.payload ?? {}).sort(), [
      "endpoint",
      "query",
      "variables",
    ]);
    assert.equal(JSON.stringify(lastGraphql?.payload).includes("evil.example"), false);

    const allowedRest = await fetch(`${server.baseUrl}/api/leetcode/rest`, {
      method: "POST",
      headers: authHeaders(session),
      body: JSON.stringify({
        pathname: "/problems/two-sum/submit/",
        method: "POST",
        body: { lang: "java" },
        headers: { cookie: "should-not-forward" },
        url: "https://evil.example/",
      }),
    });
    assert.equal(allowedRest.status, 200);
    const lastRest = fake.calls
      .filter((call) => call.action === "leetcode_rest")
      .at(-1);
    assert.deepEqual(lastRest?.payload, {
      pathname: "/problems/two-sum/submit/",
      method: "POST",
      body: { lang: "java" },
    });

    const badNowCoder = await fetch(`${server.baseUrl}/api/nowcoder/read`, {
      method: "POST",
      headers: authHeaders(session),
      body: JSON.stringify({ resource: "arbitrary_url", params: {} }),
    });
    assert.equal(badNowCoder.status, 400);
  } finally {
    await server.close();
  }
});

test("同一会话下的并发请求互不覆盖且全部成功", async () => {
  const fake = new FakeAuthBackend();
  fake.delayMs = 25;
  const app = createPlatformApp({
    auth: fake,
    localAuth: new LocalAuthManager({ secret: SECRET }),
    allowedOrigins: [ORIGIN],
  });
  const server = await startServer(app);
  try {
    const session = await bootstrap(server.baseUrl);
    const responses = await Promise.all(
      Array.from({ length: 12 }, async (_, index) => {
        const response = await fetch(`${server.baseUrl}/api/leetcode/graphql`, {
          method: "POST",
          headers: authHeaders(session),
          body: JSON.stringify({
            query: `query concurrent_${index} { ok }`,
            variables: { index },
            endpoint: "main",
          }),
        });
        return { status: response.status, payload: await response.json() };
      }),
    );
    assert.equal(responses.every((response) => response.status === 200), true);
    assert.deepEqual(
      responses
        .map(
          (response) =>
            (response.payload as {
              data: { variables: { index: number } };
            }).data.variables.index,
        )
        .sort((left, right) => left - right),
      Array.from({ length: 12 }, (_, index) => index),
    );
    assert.ok(fake.maxConcurrent > 1, "代理应支持并发转发");
  } finally {
    await server.close();
  }
});

test("代理重启后会话令牌失效，但系统凭据库中的共享登录态仍可恢复", async () => {
  const store: FakeStore = { leetcode: null, nowcoder: null };
  const fake = new FakeAuthBackend(store);
  const firstApp = createPlatformApp({
    auth: fake,
    localAuth: new LocalAuthManager({ secret: SECRET }),
    allowedOrigins: [ORIGIN],
  });
  const first = await startServer(firstApp);
  let oldSession: { sessionToken: string; csrfToken: string };
  try {
    oldSession = await bootstrap(first.baseUrl);
    const login = await fetch(`${first.baseUrl}/api/leetcode/login`, {
      method: "POST",
      headers: authHeaders(oldSession),
      body: JSON.stringify({ cookie: "csrftoken=a; LEETCODE_SESSION=b" }),
    });
    assert.equal(login.status, 200);
  } finally {
    await first.close();
  }

  const secondApp = createPlatformApp({
    auth: new FakeAuthBackend(store),
    localAuth: new LocalAuthManager({ secret: SECRET }),
    allowedOrigins: [ORIGIN],
  });
  const second = await startServer(secondApp);
  try {
    const stale = await fetch(`${second.baseUrl}/api/health`, {
      headers: authHeaders(oldSession!),
    });
    assert.equal(stale.status, 401);

    const newSession = await bootstrap(second.baseUrl);
    const health = await fetch(`${second.baseUrl}/api/health`, {
      headers: authHeaders(newSession),
    });
    const payload = (await health.json()) as {
      leetcode: { connected: boolean; username: string };
    };
    assert.equal(payload.leetcode.connected, true);
    assert.equal(payload.leetcode.username, "alice");
  } finally {
    await second.close();
  }
});

test("旧明文凭据仅在成功导入后删除，失败时保留用于回滚", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "focuscode-migration-"));
  const credentialFile = path.join(directory, ".focuscode.local.json");
  const legacy = JSON.stringify({
    platform: "leetcode",
    credential: { session: "legacy-session", csrf: "legacy-csrf" },
    username: "legacy",
  });
  try {
    await fs.writeFile(credentialFile, legacy, { mode: 0o600 });
    const failing = new FakeAuthBackend();
    failing.failImport = true;
    await assert.rejects(
      () => migrateLegacyLeetCodeCredential(failing, credentialFile),
      /测试导入失败/,
    );
    assert.equal(await fs.readFile(credentialFile, "utf8"), legacy);

    const succeeding = new FakeAuthBackend();
    assert.equal(
      await migrateLegacyLeetCodeCredential(succeeding, credentialFile),
      true,
    );
    await assert.rejects(() => fs.stat(credentialFile), { code: "ENOENT" });
    assert.equal(succeeding.store.leetcode?.account.connected, true);
    assert.equal(
      (succeeding.calls.at(-1)?.payload.cookie as string).includes(
        "LEETCODE_SESSION=legacy-session",
      ),
      true,
    );
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("安装级令牌随机生成且仅当前用户可读，Origin 配置拒绝非本机来源", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "focuscode-token-"));
  const tokenFile = path.join(directory, "nested", "auth-service-token");
  try {
    const first = ensureInstallationSecret(tokenFile);
    const second = ensureInstallationSecret(tokenFile);
    assert.match(first, /^[a-f0-9]{64}$/);
    assert.equal(first, second);
    assert.equal(
      resolveAuthServiceTokenFile({
        FOCUSCODE_AUTH_TOKEN_FILE: tokenFile,
      } as NodeJS.ProcessEnv),
      tokenFile,
    );
    if (process.platform !== "win32") {
      assert.equal((await fs.stat(tokenFile)).mode & 0o777, 0o600);
    }
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }

  assert.deepEqual(
    [...resolveAllowedOrigins({
      FOCUSCODE_WEB_ORIGINS:
        "http://localhost:5173, http://127.0.0.1:4173",
    } as NodeJS.ProcessEnv)],
    ["http://localhost:5173", "http://127.0.0.1:4173"],
  );
  for (const invalid of [
    "https://localhost:5173",
    "http://localhost.evil.example:5173",
    "http://localhost:5173/path",
    "*",
  ]) {
    assert.throws(
      () =>
        resolveAllowedOrigins({
          FOCUSCODE_WEB_ORIGINS: invalid,
        } as NodeJS.ProcessEnv),
    );
  }
});

test("Node 认证客户端只向内部服务发送安装令牌与白名单动作", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "focuscode-client-"));
  const tokenFile = path.join(directory, "auth-service-token");
  const secret = ensureInstallationSecret(tokenFile);
  let mode: "ok" | "error" = "ok";
  let receivedToken = "";
  let receivedBody: unknown;
  const server = createServer((request, response) => {
    const chunks: Buffer[] = [];
    request.on("data", (chunk: Buffer) => chunks.push(chunk));
    request.on("end", () => {
      receivedToken = String(request.headers["x-focuscode-service-token"] ?? "");
      receivedBody = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      response.setHeader("content-type", "application/json");
      response.end(
        JSON.stringify(
          mode === "ok"
            ? { ok: true, data: { connected: false } }
            : { ok: false, error: "尚未登录" },
        ),
      );
    });
  });
  await new Promise<void>((resolve) =>
    server.listen(0, "127.0.0.1", () => resolve()),
  );
  const address = server.address();
  if (!address || typeof address === "string") throw new Error("未绑定端口");
  const client = new LocalAuthServiceClient({
    port: address.port,
    tokenFile,
  });
  try {
    const result = await client.call<{ connected: boolean }>(
      "leetcode_account",
      { sample: true },
    );
    assert.deepEqual(result, { connected: false });
    assert.equal(receivedToken, secret);
    assert.deepEqual(receivedBody, {
      action: "leetcode_account",
      payload: { sample: true },
    });

    mode = "error";
    await assert.rejects(
      () => client.call("leetcode_account"),
      (error: unknown) =>
        error instanceof AuthServiceError &&
        !error.message.includes(secret) &&
        /尚未登录/.test(error.message),
    );
  } finally {
    await new Promise<void>((resolve, reject) =>
      server.close((error) => (error ? reject(error) : resolve())),
    );
    await fs.rm(directory, { recursive: true, force: true });
  }
  await assert.rejects(
    () => client.call("leetcode_account"),
    (error: unknown) => error instanceof AuthServiceUnavailableError,
  );
});
