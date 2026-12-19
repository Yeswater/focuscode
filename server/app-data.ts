import crypto from "node:crypto";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

const APP_IDENTIFIER = "com.focuscode.desktop";
const DEFAULT_AUTH_PORT = 8788;

export function resolveAppDataDir(env: NodeJS.ProcessEnv = process.env) {
  if (env.FOCUSCODE_DATA_DIR?.trim()) {
    return path.resolve(env.FOCUSCODE_DATA_DIR.trim());
  }
  if (process.platform === "darwin") {
    return path.join(os.homedir(), "Library", "Application Support", APP_IDENTIFIER);
  }
  if (process.platform === "win32") {
    const localAppData = env.LOCALAPPDATA?.trim();
    if (localAppData) return path.join(localAppData, APP_IDENTIFIER);
    return path.join(os.homedir(), "AppData", "Local", APP_IDENTIFIER);
  }
  const dataHome = env.XDG_DATA_HOME?.trim();
  return path.join(
    dataHome || path.join(os.homedir(), ".local", "share"),
    APP_IDENTIFIER,
  );
}

export function resolveAuthServiceTokenFile(env: NodeJS.ProcessEnv = process.env) {
  if (env.FOCUSCODE_AUTH_TOKEN_FILE?.trim()) {
    return path.resolve(env.FOCUSCODE_AUTH_TOKEN_FILE.trim());
  }
  return path.join(resolveAppDataDir(env), "auth-service-token");
}

export function resolveLocalProxyTokenFile(env: NodeJS.ProcessEnv = process.env) {
  if (env.FOCUSCODE_LOCAL_TOKEN_FILE?.trim()) {
    return path.resolve(env.FOCUSCODE_LOCAL_TOKEN_FILE.trim());
  }
  return path.join(resolveAppDataDir(env), "local-proxy-token");
}

export function resolveAuthServicePort(env: NodeJS.ProcessEnv = process.env) {
  const raw = env.FOCUSCODE_AUTH_PORT?.trim();
  if (!raw) return DEFAULT_AUTH_PORT;
  const port = Number(raw);
  if (!Number.isInteger(port) || port <= 0 || port > 65_535) {
    throw new Error("FOCUSCODE_AUTH_PORT 无效。");
  }
  return port;
}

export function readInstallationSecret(filePath: string): string | null {
  try {
    const secret = fs.readFileSync(filePath, "utf8").trim();
    return secret.length >= 32 ? secret : null;
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return null;
    throw error;
  }
}

export function ensureInstallationSecret(filePath: string): string {
  const existing = readInstallationSecret(filePath);
  if (existing) return existing;
  const directory = path.dirname(filePath);
  fs.mkdirSync(directory, { recursive: true, mode: 0o700 });
  if (process.platform !== "win32") {
    try {
      fs.chmodSync(directory, 0o700);
    } catch {
      // Existing directories may belong to a parent process with stricter ACLs.
    }
  }
  const secret = crypto.randomBytes(32).toString("hex");
  const temporary = path.join(
    directory,
    `.${path.basename(filePath)}.${process.pid}.tmp`,
  );
  fs.writeFileSync(temporary, secret, { encoding: "utf8", mode: 0o600 });
  try {
    fs.renameSync(temporary, filePath);
  } catch (error) {
    if (process.platform === "win32") {
      fs.rmSync(filePath, { force: true });
      fs.renameSync(temporary, filePath);
    } else {
      fs.rmSync(temporary, { force: true });
      throw error;
    }
  }
  if (process.platform !== "win32") {
    fs.chmodSync(filePath, 0o600);
  }
  return secret;
}
