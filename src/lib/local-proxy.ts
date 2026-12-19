export const LOCAL_PROXY_BASE = "http://127.0.0.1:8787";

type LocalProxySession = {
  sessionToken: string;
  csrfToken: string;
  expiresAt: number;
};

let activeSession: LocalProxySession | null = null;
let bootstrapPromise: Promise<LocalProxySession> | null = null;

async function bootstrapLocalSession(): Promise<LocalProxySession> {
  const response = await fetch(`${LOCAL_PROXY_BASE}/api/auth/bootstrap`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-focuscode-bootstrap": "1",
    },
    body: "{}",
    cache: "no-store",
    credentials: "omit",
  });
  let payload: {
    ok?: boolean;
    error?: string;
    sessionToken?: unknown;
    csrfToken?: unknown;
    expiresAt?: unknown;
  };
  try {
    payload = (await response.json()) as typeof payload;
  } catch {
    throw new Error("本机代理认证引导返回异常。");
  }
  if (
    !response.ok ||
    payload.ok !== true ||
    typeof payload.sessionToken !== "string" ||
    typeof payload.csrfToken !== "string" ||
    typeof payload.expiresAt !== "number"
  ) {
    throw new Error(payload.error ?? "无法建立本机代理会话。");
  }
  return {
    sessionToken: payload.sessionToken,
    csrfToken: payload.csrfToken,
    expiresAt: payload.expiresAt,
  };
}

async function getLocalSession() {
  if (activeSession && activeSession.expiresAt > Date.now() + 30_000) {
    return activeSession;
  }
  if (!bootstrapPromise) {
    bootstrapPromise = bootstrapLocalSession()
      .then((session) => {
        activeSession = session;
        return session;
      })
      .finally(() => {
        bootstrapPromise = null;
      });
  }
  return bootstrapPromise;
}

export async function localProxyFetch(
  pathname: string,
  init: RequestInit = {},
  retryOnAuthFailure = true,
): Promise<Response> {
  if (!pathname.startsWith("/api/")) {
    throw new Error("本机代理只允许调用受保护的 API。");
  }
  const session = await getLocalSession();
  const headers = new Headers(init.headers);
  headers.set("authorization", `Bearer ${session.sessionToken}`);
  headers.set("x-focuscode-csrf", session.csrfToken);
  const response = await fetch(`${LOCAL_PROXY_BASE}${pathname}`, {
    ...init,
    headers,
    cache: "no-store",
    credentials: "omit",
  });
  if (response.status === 401 && retryOnAuthFailure) {
    let code: unknown;
    try {
      const payload = (await response.clone().json()) as { code?: unknown };
      code = payload.code;
    } catch {
      code = null;
    }
    if (code === "local_auth_invalid") {
      activeSession = null;
      return localProxyFetch(pathname, init, false);
    }
  }
  return response;
}

export function resetLocalProxySessionForTests() {
  activeSession = null;
  bootstrapPromise = null;
}
