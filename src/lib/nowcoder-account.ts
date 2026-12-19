import { invokeNative, isTauriRuntime } from "./runtime";

export type NowCoderAccount = {
  connected: boolean;
  username: string | null;
  avatar: string | null;
  userId: number | null;
  isMember: boolean;
  message?: string | null;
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
  };
}

export async function getNowCoderAccount(): Promise<NowCoderAccount> {
  if (isTauriRuntime()) {
    const payload = await invokeNative<Partial<NowCoderAccount>>(
      "nowcoder_account",
    );
    return normalizeAccount(payload);
  }
  return disconnectedNowCoderAccount(
    "浏览器预览仅支持匿名浏览；桌面版可登录牛客并同步个人练习数据。",
  );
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
  if (!isTauriRuntime()) return disconnectedNowCoderAccount();
  const payload = await invokeNative<Partial<NowCoderAccount>>(
    "nowcoder_logout",
  );
  return normalizeAccount(payload);
}
