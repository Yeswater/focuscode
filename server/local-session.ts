import crypto from "node:crypto";
import {
  ensureInstallationSecret,
  resolveLocalProxyTokenFile,
} from "./app-data";

const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
const MAX_SESSIONS = 128;
const DEFAULT_ALLOWED_ORIGINS = [
  "http://localhost:5173",
  "http://127.0.0.1:5173",
  "http://localhost:4173",
  "http://127.0.0.1:4173",
];

export type LocalSession = {
  sessionToken: string;
  csrfToken: string;
  expiresAt: number;
};

type SessionRecord = {
  csrfToken: string;
  expiresAt: number;
};

function safeEqual(left: string, right: string) {
  const leftBuffer = Buffer.from(left, "utf8");
  const rightBuffer = Buffer.from(right, "utf8");
  return (
    leftBuffer.length === rightBuffer.length &&
    crypto.timingSafeEqual(leftBuffer, rightBuffer)
  );
}

export function normalizeLocalOrigin(raw: string): string {
  const trimmed = raw.trim();
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error(`无效的本机 Origin：${trimmed}`);
  }
  if (
    parsed.protocol !== "http:" ||
    !["localhost", "127.0.0.1"].includes(parsed.hostname) ||
    parsed.username ||
    parsed.password ||
    parsed.pathname !== "/" ||
    parsed.search ||
    parsed.hash ||
    trimmed !== parsed.origin
  ) {
    throw new Error("仅允许明确的本地 HTTP Origin。");
  }
  return parsed.origin;
}

export function resolveAllowedOrigins(env: NodeJS.ProcessEnv = process.env) {
  const configured = env.FOCUSCODE_WEB_ORIGINS?.trim();
  if (!configured) return new Set(DEFAULT_ALLOWED_ORIGINS);
  const origins = configured
    .split(",")
    .map((origin) => origin.trim())
    .filter(Boolean)
    .map(normalizeLocalOrigin);
  if (origins.length === 0) {
    throw new Error("FOCUSCODE_WEB_ORIGINS 至少需要包含一个本地 Origin。");
  }
  return new Set(origins);
}

export class LocalAuthManager {
  private readonly secret: string;
  private readonly sessions = new Map<string, SessionRecord>();
  private readonly now: () => number;

  constructor(options: { tokenFile?: string; secret?: string; now?: () => number } = {}) {
    if (options.secret != null && options.secret.length < 32) {
      throw new Error("本机安装令牌长度不足。");
    }
    this.secret =
      options.secret ??
      ensureInstallationSecret(options.tokenFile ?? resolveLocalProxyTokenFile());
    this.now = options.now ?? Date.now;
  }

  issueSession(): LocalSession {
    this.prune();
    if (this.sessions.size >= MAX_SESSIONS) {
      const oldest = this.sessions.keys().next().value;
      if (typeof oldest === "string") this.sessions.delete(oldest);
    }
    const sessionId = crypto.randomBytes(24).toString("hex");
    const csrfToken = crypto.randomBytes(32).toString("hex");
    const expiresAt = this.now() + SESSION_TTL_MS;
    this.sessions.set(sessionId, { csrfToken, expiresAt });
    const signature = crypto
      .createHmac("sha256", this.secret)
      .update(`focuscode-local-session:${sessionId}`)
      .digest("hex");
    return {
      sessionToken: `${sessionId}.${signature}`,
      csrfToken,
      expiresAt,
    };
  }

  verify(sessionToken: string | null, csrfToken: string | null): boolean {
    if (!sessionToken || !csrfToken || sessionToken.length > 256 || csrfToken.length > 256) {
      return false;
    }
    const separator = sessionToken.indexOf(".");
    if (separator <= 0 || separator !== sessionToken.lastIndexOf(".")) {
      return false;
    }
    const sessionId = sessionToken.slice(0, separator);
    const signature = sessionToken.slice(separator + 1);
    const expected = crypto
      .createHmac("sha256", this.secret)
      .update(`focuscode-local-session:${sessionId}`)
      .digest("hex");
    if (!safeEqual(signature, expected)) return false;
    const record = this.sessions.get(sessionId);
    if (!record) return false;
    if (record.expiresAt <= this.now()) {
      this.sessions.delete(sessionId);
      return false;
    }
    return safeEqual(csrfToken, record.csrfToken);
  }

  private prune() {
    const now = this.now();
    for (const [sessionId, record] of this.sessions) {
      if (record.expiresAt <= now) this.sessions.delete(sessionId);
    }
  }
}
