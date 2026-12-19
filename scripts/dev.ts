import { createServer as createHttpServer, type Server } from "node:http";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { createServer as createViteServer, type ViteDevServer } from "vite";
import { resolveAllowedOrigins } from "../server/local-session";
import {
  createPlatformApp,
  type PlatformAppOptions,
} from "../server/platform-app";

const LOCAL_HOST = "127.0.0.1";
const DEFAULT_PROXY_PORT = 8787;

export type DevStackOptions = {
  proxyPort?: number;
  webPort?: number;
  host?: string | boolean;
  printUrls?: boolean;
  platform?: PlatformAppOptions;
};

export type DevStack = {
  vite: ViteDevServer;
  proxy: Server | null;
  close: () => Promise<void>;
};

function parseProxyPort(raw: string | undefined) {
  if (!raw?.trim()) return DEFAULT_PROXY_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
    throw new Error("FOCUSCODE_PROXY_PORT 无效。");
  }
  return port;
}

function listen(server: Server, port: number) {
  return new Promise<void>((resolve, reject) => {
    const onError = (error: Error) => {
      server.off("listening", onListening);
      reject(error);
    };
    const onListening = () => {
      server.off("error", onError);
      resolve();
    };
    server.once("error", onError);
    server.once("listening", onListening);
    server.listen(port, LOCAL_HOST);
  });
}

async function closeServer(server: Server | null) {
  if (!server?.listening) return;
  await new Promise<void>((resolve, reject) => {
    server.close((error) => {
      if (error) reject(error);
      else resolve();
    });
    server.closeAllConnections();
  });
}

async function isFocusCodeProxy(port: number, origin: string) {
  try {
    const response = await fetch(`http://${LOCAL_HOST}:${port}/api/health`, {
      headers: { origin },
      signal: AbortSignal.timeout(1_500),
    });
    if (response.status !== 401) return false;
    const payload = (await response.json()) as { code?: unknown };
    return payload.code === "local_auth_invalid";
  } catch {
    return false;
  }
}

async function startPlatformProxy(
  port: number,
  platform: PlatformAppOptions,
): Promise<Server | null> {
  const allowedOrigins = [
    ...(platform.allowedOrigins ?? resolveAllowedOrigins()),
  ];
  const app = createPlatformApp({ ...platform, allowedOrigins });
  const server = createHttpServer(app);
  try {
    await listen(server, port);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== "EADDRINUSE") throw error;
    if (await isFocusCodeProxy(port, allowedOrigins[0])) {
      console.warn(
        `本机代理 127.0.0.1:${port} 已在运行，Web 将直接复用现有服务。`,
      );
      return null;
    }
    throw new Error(
      `无法启动本机代理：127.0.0.1:${port} 已被其他进程占用。`,
    );
  }
  console.log(`FocusCode platform proxy listening on http://127.0.0.1:${port}`);
  server.on("error", (error) => {
    console.error(`FocusCode 本机代理发生错误：${error.message}`);
  });
  return server;
}

export async function startDevStack(
  options: DevStackOptions = {},
): Promise<DevStack> {
  const proxyPort =
    options.proxyPort ?? parseProxyPort(process.env.FOCUSCODE_PROXY_PORT);
  const proxy = await startPlatformProxy(proxyPort, options.platform ?? {});
  let vite: ViteDevServer | null = null;
  try {
    vite = await createViteServer({
      server: {
        host: options.host ?? true,
        strictPort: true,
        ...(options.webPort == null ? {} : { port: options.webPort }),
      },
    });
    await vite.listen();
    if (options.printUrls !== false) vite.printUrls();
  } catch (error) {
    await Promise.allSettled([
      vite ? vite.close() : Promise.resolve(),
      closeServer(proxy),
    ]);
    throw error;
  }
  const activeVite = vite;

  let closePromise: Promise<void> | null = null;
  function close() {
    if (!closePromise) {
      closePromise = (async () => {
        await activeVite.close();
        await closeServer(proxy);
      })();
    }
    return closePromise;
  }

  return { vite: activeVite, proxy, close };
}

async function main() {
  let stack: DevStack;
  try {
    stack = await startDevStack();
  } catch (error) {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
    return;
  }

  let closing = false;
  const shutdown = async () => {
    if (closing) return;
    closing = true;
    try {
      await stack.close();
    } finally {
      process.exit(0);
    }
  };
  process.once("SIGINT", () => void shutdown());
  process.once("SIGTERM", () => void shutdown());
}

const entry = process.argv[1];
if (
  entry &&
  import.meta.url === pathToFileURL(path.resolve(entry)).href
) {
  void main();
}
