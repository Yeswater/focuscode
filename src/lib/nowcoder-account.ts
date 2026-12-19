import { invokeNative, isTauriRuntime } from "./runtime";
import { proxyGet, proxyPost } from "./platform";

export type NowCoderAccount = {
  connected: boolean;
  username: string | null;
  avatar: string | null;
  userId: number | null;
  isMember: boolean;
  message?: string | null;
  authorizationRequired: boolean;
};

export type NowCoderLoginState = {
  account: NowCoderAccount;
  windowOpen: boolean;
};

function normalizeAvatar(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const value = raw.trim();
  if (value.startsWith("//")) return `https:${value}`;
  if (value.startsWith("/")) return `https://www.nowcoder.com${value}`;
  return value;
}

function normalizeAccount(payload: Partial<NowCoderAccount>): NowCoderAccount {
  return {
    connected: Boolean(payload.connected),
    username:
      typeof payload.username === "string" && payload.username.trim()
        ? payload.username
        : null,
    avatar: normalizeAvatar(payload.avatar),
    userId:
      typeof payload.userId === "number" && Number.isFinite(payload.userId)
        ? payload.userId
        : null,
    isMember: Boolean(payload.isMember),
    message:
      typeof payload.message === "string" && payload.message
        ? payload.message
        : null,
    authorizationRequired: Boolean(payload.authorizationRequired),
  };
}

export function disconnectedNowCoderAccount(
  message: string | null = null,
): NowCoderAccount {
  return {
    connected: false,
    username: null,
    avatar: null,
    userId: null,
    isMember: false,
    message,
    authorizationRequired: false,
  };
}

export async function getNowCoderAccount(): Promise<NowCoderAccount> {
  if (isTauriRuntime()) {
    const payload = await invokeNative<Partial<NowCoderAccount>>(
      "nowcoder_account",
    );
    return normalizeAccount(payload);
  }
  try {
    const payload = await proxyGet<{
      serviceAvailable?: boolean;
      nowcoder?: Partial<NowCoderAccount>;
    }>("/api/health");
    return normalizeAccount(
      payload.nowcoder ?? {
        connected: false,
        message:
          payload.serviceAvailable === false
            ? "请先启动 FocusCode 桌面应用，以复用共享登录状态。"
            : null,
      },
    );
  } catch {
    return disconnectedNowCoderAccount(
      "浏览器预览未连接本机代理；启动桌面应用后可复用牛客登录状态。",
    );
  }
}

export async function restoreNowCoderAccount(): Promise<NowCoderAccount> {
  if (isTauriRuntime()) {
    const payload = await invokeNative<Partial<NowCoderAccount>>(
      "nowcoder_restore_session",
    );
    return normalizeAccount(payload);
  }
  const payload = await proxyPost<{ account?: Partial<NowCoderAccount> }>(
    "/api/nowcoder/restore",
    {},
  );
  return normalizeAccount(payload.account ?? {});
}

export async function beginNowCoderLogin() {
  if (!isTauriRuntime()) {
    window.open(
      "https://www.nowcoder.com/login",
      "_blank",
      "noopener,noreferrer",
    );
    return;
  }
  await invokeNative("nowcoder_begin_login");
}

export async function getNowCoderLoginState(): Promise<NowCoderLoginState> {
  if (!isTauriRuntime()) {
    return {
      account: disconnectedNowCoderAccount(),
      windowOpen: false,
    };
  }
  const payload = await invokeNative<{
    account?: Partial<NowCoderAccount>;
    windowOpen?: boolean;
  }>("nowcoder_login_state");
  return {
    account: normalizeAccount(payload.account ?? {}),
    windowOpen: Boolean(payload.windowOpen),
  };
}

export async function cancelNowCoderLogin() {
  if (isTauriRuntime()) {
    await invokeNative("nowcoder_cancel_login");
  }
}

export async function logoutNowCoder(): Promise<NowCoderAccount> {
  if (isTauriRuntime()) {
    const payload = await invokeNative<Partial<NowCoderAccount>>(
      "nowcoder_logout",
    );
    return normalizeAccount(payload);
  }
  const payload = await proxyPost<{ account?: Partial<NowCoderAccount> }>(
    "/api/nowcoder/logout",
    {},
  );
  return normalizeAccount(payload.account ?? {});
}
