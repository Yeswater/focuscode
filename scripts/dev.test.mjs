import assert from "node:assert/strict";
import test from "node:test";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import os from "node:os";
import path from "node:path";
import { LocalAuthManager } from "../server/local-session.ts";
import { startDevStack } from "./dev.ts";

async function freePort() {
  const server = createServer();
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  const address = server.address();
  assert.ok(address && typeof address === "object");
  const port = address.port;
  await new Promise((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
  });
  return port;
}

function platformOptions(temporary, origin) {
  const localAuth = new LocalAuthManager({
    tokenFile: path.join(temporary, "local-proxy-token"),
  });
  const auth = {
    async call(action) {
      if (action === "leetcode_account") {
        return {
          connected: true,
          username: "shared-leetcode",
          avatar: null,
          userSlug: "shared-leetcode",
          isPremium: false,
          authorizationRequired: false,
        };
      }
      if (action === "nowcoder_account") {
        return {
          connected: true,
          username: "shared-nowcoder",
          avatar: null,
          userId: 1,
          isMember: false,
          authorizationRequired: false,
        };
      }
      if (action === "nowcoder_read") {
        return [];
      }
      throw new Error(`unexpected action: ${action}`);
    },
  };
  return {
    auth,
    localAuth,
    allowedOrigins: [origin],
    legacyCredentialFile: path.join(temporary, "legacy.json"),
  };
}

test("开发入口同时启动 Web 与本机代理并读取共享账号状态", async () => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), "focuscode-dev-"));
  const proxyPort = await freePort();
  const webPort = await freePort();
  const origin = `http://localhost:${webPort}`;
  const stack = await startDevStack({
    proxyPort,
    webPort,
    host: "127.0.0.1",
    printUrls: false,
    platform: platformOptions(temporary, origin),
  });

  try {
    const bootstrap = await fetch(
      `http://127.0.0.1:${proxyPort}/api/auth/bootstrap`,
      {
        method: "POST",
        headers: {
          origin,
          "content-type": "application/json",
          "x-focuscode-bootstrap": "1",
        },
        body: "{}",
      },
    );
    assert.equal(bootstrap.status, 200);
    const session = await bootstrap.json();
    const health = await fetch(
      `http://127.0.0.1:${proxyPort}/api/health`,
      {
        headers: {
          origin,
          authorization: `Bearer ${session.sessionToken}`,
          "x-focuscode-csrf": session.csrfToken,
        },
      },
    );
    assert.equal(health.status, 200);
    const payload = await health.json();
    assert.equal(payload.serviceAvailable, true);
    assert.equal(payload.leetcode.username, "shared-leetcode");
    assert.equal(payload.nowcoder.username, "shared-nowcoder");

    const page = await fetch(`http://127.0.0.1:${webPort}/`);
    assert.equal(page.status, 200);
    assert.match(await page.text(), /<div id="root"><\/div>/);
  } finally {
    await stack.close();
    await rm(temporary, { recursive: true, force: true });
  }
});

test("Web 端口冲突时回滚已启动的本机代理", async () => {
  const temporary = await mkdtemp(path.join(os.tmpdir(), "focuscode-dev-"));
  const proxyPort = await freePort();
  const blocker = createServer();
  await new Promise((resolve, reject) => {
    blocker.once("error", reject);
    blocker.listen(0, "127.0.0.1", resolve);
  });
  const address = blocker.address();
  assert.ok(address && typeof address === "object");
  const webPort = address.port;

  try {
    await assert.rejects(
      startDevStack({
        proxyPort,
        webPort,
        host: "127.0.0.1",
        printUrls: false,
        platform: platformOptions(
          temporary,
          `http://localhost:${webPort}`,
        ),
      }),
    );
    await assert.rejects(
      fetch(`http://127.0.0.1:${proxyPort}/api/health`),
    );
  } finally {
    await new Promise((resolve, reject) => {
      blocker.close((error) => {
        if (error) reject(error);
        else resolve();
      });
    });
    await rm(temporary, { recursive: true, force: true });
  }
});
