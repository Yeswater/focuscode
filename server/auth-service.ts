import fs from "node:fs/promises";
import {
  readInstallationSecret,
  resolveAuthServicePort,
  resolveAuthServiceTokenFile,
} from "./app-data";

type AuthServiceEnvelope<T> =
  | { ok: true; data: T }
  | { ok: false; error?: string };

export interface AuthBackend {
  call<T>(
    action: string,
    payload?: Record<string, unknown>,
  ): Promise<T>;
  readonly available?: boolean;
}

export class AuthServiceUnavailableError extends Error {
  constructor() {
    super("请先启动 FocusCode 桌面应用，以恢复共享登录状态。");
    this.name = "AuthServiceUnavailableError";
  }
}

export class AuthServiceError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AuthServiceError";
  }
}

export class LocalAuthServiceClient implements AuthBackend {
  private readonly port: number;
  private readonly tokenFile: string;

  constructor(options: { port?: number; tokenFile?: string } = {}) {
    this.port = options.port ?? resolveAuthServicePort();
    this.tokenFile = options.tokenFile ?? resolveAuthServiceTokenFile();
  }

  async call<T>(
    action: string,
    payload: Record<string, unknown> = {},
  ): Promise<T> {
    const serviceToken = readInstallationSecret(this.tokenFile);
    if (!serviceToken) throw new AuthServiceUnavailableError();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 45_000);
    let response: Response;
    try {
      response = await fetch(`http://127.0.0.1:${this.port}/v1/action`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          "x-focuscode-service-token": serviceToken,
        },
        body: JSON.stringify({ action, payload }),
        signal: controller.signal,
      });
    } catch {
      throw new AuthServiceUnavailableError();
    } finally {
      clearTimeout(timer);
    }
    let envelope: AuthServiceEnvelope<T>;
    try {
      envelope = (await response.json()) as AuthServiceEnvelope<T>;
    } catch {
      throw new AuthServiceError("本机认证服务返回了无法解析的响应。");
    }
    if (response.status === 401) throw new AuthServiceError("本机认证服务鉴权失败。");
    if (!response.ok) {
      throw new AuthServiceError(
        envelope.ok === false && envelope.error
          ? envelope.error
          : `本机认证服务请求失败（HTTP ${response.status}）。`,
      );
    }
    if (!envelope.ok) {
      throw new AuthServiceError(envelope.error ?? "本机认证请求失败。");
    }
    return envelope.data;
  }
}

export async function migrateLegacyLeetCodeCredential(
  auth: AuthBackend,
  credentialFile: string,
) {
  let raw: string;
  try {
    raw = await fs.readFile(credentialFile, "utf8");
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return false;
    throw error;
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new AuthServiceError("旧版 LeetCode 凭据文件格式无效，已保留原文件。");
  }
  const root =
    parsed && typeof parsed === "object"
      ? (parsed as Record<string, unknown>)
      : {};
  const credential =
    root.credential && typeof root.credential === "object"
      ? (root.credential as Record<string, unknown>)
      : root;
  const session = credential.session;
  const csrf = credential.csrf;
  if (typeof session !== "string" || typeof csrf !== "string" || !session || !csrf) {
    throw new AuthServiceError("旧版 LeetCode 凭据文件缺少会话字段，已保留原文件。");
  }
  await auth.call("leetcode_import_session", {
    cookie: `csrftoken=${csrf}; LEETCODE_SESSION=${session}`,
  });
  try {
    await fs.unlink(credentialFile);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return true;
    throw new AuthServiceError(
      `旧凭据已导入 FocusCode 凭据存储，但删除明文文件失败：${
        error instanceof Error ? error.message : String(error)
      }`,
    );
  }
  return true;
}
