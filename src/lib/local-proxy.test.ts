import assert from "node:assert/strict";
import test from "node:test";
import {
  localProxyFetch,
  resetLocalProxySessionForTests,
} from "./local-proxy";

test("本机代理令牌只保存在内存，并在本地会话失效时自动重新引导", async () => {
  const originalFetch = globalThis.fetch;
  const originalLocalStorage = Object.getOwnPropertyDescriptor(
    globalThis,
    "localStorage",
  );
  let bootstrapCount = 0;
  let protectedCount = 0;
  let forceUnauthorized = false;
  const requests: Array<{ url: string; headers: Headers }> = [];

  Object.defineProperty(globalThis, "localStorage", {
    configurable: true,
    value: {
      getItem() {
        throw new Error("认证代理不得读取 localStorage");
      },
      setItem() {
        throw new Error("认证代理不得写入 localStorage");
      },
    },
  });

  globalThis.fetch = (async (
    input: string | URL | Request,
    init?: RequestInit,
  ) => {
    const url = String(input);
    const headers = new Headers(init?.headers);
    requests.push({ url, headers });
    if (url.endsWith("/api/auth/bootstrap")) {
      bootstrapCount += 1;
      return new Response(
        JSON.stringify({
          ok: true,
          sessionToken: `opaque-session-${bootstrapCount}`,
          csrfToken: `opaque-csrf-${bootstrapCount}`,
          expiresAt: Date.now() + 60_000,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    protectedCount += 1;
    if (forceUnauthorized && protectedCount === 1) {
      return new Response(
        JSON.stringify({ ok: false, code: "local_auth_invalid" }),
        { status: 401, headers: { "content-type": "application/json" } },
      );
    }
    return new Response(JSON.stringify({ ok: true, data: "platform-result" }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    resetLocalProxySessionForTests();
    const first = await localProxyFetch("/api/health");
    assert.equal(first.status, 200);
    assert.equal(bootstrapCount, 1);
    assert.equal(protectedCount, 1);
    const firstProtected = requests.at(-1)!;
    assert.equal(
      firstProtected.headers.get("authorization"),
      "Bearer opaque-session-1",
    );
    assert.equal(firstProtected.headers.get("x-focuscode-csrf"), "opaque-csrf-1");
    assert.equal(firstProtected.headers.has("cookie"), false);

    resetLocalProxySessionForTests();
    forceUnauthorized = true;
    protectedCount = 0;
    bootstrapCount = 0;
    const retried = await localProxyFetch("/api/health");
    assert.equal(retried.status, 200);
    assert.equal(bootstrapCount, 2);
    assert.equal(protectedCount, 2);
    const lastProtected = requests.at(-1)!;
    assert.equal(
      lastProtected.headers.get("authorization"),
      "Bearer opaque-session-2",
    );
    assert.equal(lastProtected.headers.get("x-focuscode-csrf"), "opaque-csrf-2");
    assert.equal(
      requests.some((request) => request.headers.has("cookie")),
      false,
    );
    assert.equal(
      requests.some((request) =>
        JSON.stringify([...request.headers]).includes("LEETCODE_SESSION"),
      ),
      false,
    );
  } finally {
    globalThis.fetch = originalFetch;
    resetLocalProxySessionForTests();
    if (originalLocalStorage) {
      Object.defineProperty(globalThis, "localStorage", originalLocalStorage);
    } else {
      delete (globalThis as { localStorage?: unknown }).localStorage;
    }
  }
});
