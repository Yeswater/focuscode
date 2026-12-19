import { proxyGet, proxyPost } from "./platform";
import { invokeNative, isTauriRuntime } from "./runtime";

export type LeetCodeAccount = {
  connected: boolean;
  username: string | null;
  avatar: string | null;
  userSlug: string | null;
  isPremium: boolean;
  message?: string | null;
  authorizationRequired: boolean;
};

export type LeetCodeLoginState = {
  account: LeetCodeAccount;
  windowOpen: boolean;
};

function normalizeAvatar(raw: unknown) {
  if (typeof raw !== "string" || !raw.trim()) return null;
  const value = raw.trim();
  if (value.startsWith("//")) return `https:${value}`;
  if (value.startsWith("/")) return `https://leetcode.cn${value}`;
  return value;
}

function normalizeAccount(payload: Partial<LeetCodeAccount>): LeetCodeAccount {
  return {
    connected: Boolean(payload.connected),
    username:
      typeof payload.username === "string" && payload.username.trim()
        ? payload.username
        : null,
    avatar: normalizeAvatar(payload.avatar),
    userSlug:
      typeof payload.userSlug === "string" && payload.userSlug
        ? payload.userSlug
        : null,
    isPremium: Boolean(payload.isPremium),
    message:
      typeof payload.message === "string" && payload.message
        ? payload.message
        : null,
    authorizationRequired: Boolean(payload.authorizationRequired),
  };
}

export function disconnectedLeetCodeAccount(
  message: string | null = null,
): LeetCodeAccount {
  return {
    connected: false,
    username: null,
    avatar: null,
    userSlug: null,
    isPremium: false,
    message,
    authorizationRequired: false,
  };
}

export async function getLeetCodeAccount(): Promise<LeetCodeAccount> {
  if (isTauriRuntime()) {
    const payload = await invokeNative<Partial<LeetCodeAccount>>(
      "leetcode_account",
    );
    return normalizeAccount(payload);
  }
  try {
    const payload = await proxyGet<{
      connected: boolean;
      username: string | null;
      serviceAvailable?: boolean;
      leetcode?: Partial<LeetCodeAccount>;
    }>("/api/health");
    return normalizeAccount(
      payload.leetcode ?? {
        connected: payload.connected,
        username: payload.username,
        message:
          payload.serviceAvailable === false
            ? "请先启动 FocusCode 桌面应用，以复用共享登录状态。"
            : null,
      },
    );
  } catch {
    return disconnectedLeetCodeAccount(
      "浏览器预览未连接本机代理；桌面版可直接扫码或短信登录。",
    );
  }
}

export async function restoreLeetCodeAccount(): Promise<LeetCodeAccount> {
  if (isTauriRuntime()) {
    const payload = await invokeNative<Partial<LeetCodeAccount>>(
      "leetcode_restore_session",
    );
    return normalizeAccount(payload);
  }
  const payload = await proxyPost<{ account?: Partial<LeetCodeAccount> }>(
    "/api/leetcode/restore",
    {},
  );
  return normalizeAccount(payload.account ?? {});
}

export async function beginLeetCodeLogin() {
  if (!isTauriRuntime()) {
    window.open(
      "https://leetcode.cn/accounts/login/",
      "_blank",
      "noopener,noreferrer",
    );
    return;
  }
  await invokeNative("leetcode_begin_login");
}

export async function getLeetCodeLoginState(): Promise<LeetCodeLoginState> {
  if (!isTauriRuntime()) {
    return {
      account: disconnectedLeetCodeAccount(),
      windowOpen: false,
    };
  }
  const payload = await invokeNative<{
    account?: Partial<LeetCodeAccount>;
    windowOpen?: boolean;
  }>("leetcode_login_state");
  return {
    account: normalizeAccount(payload.account ?? {}),
    windowOpen: Boolean(payload.windowOpen),
  };
}

export async function cancelLeetCodeLogin() {
  if (isTauriRuntime()) {
    await invokeNative("leetcode_cancel_login");
  }
}

export async function logoutLeetCode(): Promise<LeetCodeAccount> {
  if (isTauriRuntime()) {
    const payload = await invokeNative<Partial<LeetCodeAccount>>(
      "leetcode_logout",
    );
    return normalizeAccount(payload);
  }
  const payload = await proxyPost<{ account?: Partial<LeetCodeAccount> }>(
    "/api/leetcode/logout",
    {},
  );
  return normalizeAccount(payload.account ?? {});
}
