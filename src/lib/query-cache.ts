import { useCallback, useEffect, useRef, useState } from "react";

type QueryEntry<T> = {
  data: T;
  updatedAt: number;
};

type QueryState<T> = {
  key: string | null;
  subscribed: boolean;
  data: T | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
};

const entries = new Map<string, QueryEntry<unknown>>();
const inflight = new Map<string, Promise<unknown>>();
const versions = new Map<string, number>();

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

export function peekSessionQuery<T>(key: string) {
  return entries.get(key) as QueryEntry<T> | undefined;
}

export function setSessionQuery<T>(key: string, data: T, updatedAt = Date.now()) {
  entries.set(key, { data, updatedAt });
}

export function invalidateSessionQueries(prefix: string) {
  for (const key of new Set([...entries.keys(), ...inflight.keys()])) {
    if (!key.startsWith(prefix)) continue;
    entries.delete(key);
    inflight.delete(key);
    versions.set(key, (versions.get(key) ?? 0) + 1);
  }
}

export function markSessionQueriesStale(prefix: string) {
  for (const [key, entry] of entries) {
    if (!key.startsWith(prefix)) continue;
    entries.set(key, { ...entry, updatedAt: 0 });
  }
}

export function updateSessionQueries(
  prefix: string,
  update: (data: unknown) => unknown,
) {
  for (const [key, entry] of entries) {
    if (!key.startsWith(prefix)) continue;
    const nextData = update(entry.data);
    if (nextData === entry.data) continue;
    entries.set(key, { data: nextData, updatedAt: entry.updatedAt });
    versions.set(key, (versions.get(key) ?? 0) + 1);
  }
}

export function clearSessionQueryCache() {
  entries.clear();
  inflight.clear();
  versions.clear();
}

export function shouldRefreshSessionQuery(
  key: string,
  staleTimeMs: number,
  now = Date.now(),
) {
  const cached = entries.get(key);
  return !cached || now - cached.updatedAt >= staleTimeMs;
}

export function loadSessionQuery<T>(
  key: string,
  loader: () => Promise<T>,
): Promise<T> {
  const running = inflight.get(key);
  if (running) return running as Promise<T>;
  const version = versions.get(key) ?? 0;
  const request = Promise.resolve()
    .then(loader)
    .then((data) => {
      if ((versions.get(key) ?? 0) === version) {
        entries.set(key, { data, updatedAt: Date.now() });
      }
      return data;
    })
    .finally(() => {
      if (inflight.get(key) === request) inflight.delete(key);
    });
  inflight.set(key, request);
  return request;
}

function initialQueryState<T>(
  key: string | null,
  enabled: boolean,
): QueryState<T> {
  const cached = key && enabled ? peekSessionQuery<T>(key) : undefined;
  return {
    key,
    subscribed: enabled,
    data: cached?.data ?? null,
    loading: Boolean(key && enabled && !cached),
    refreshing: false,
    error: null,
  };
}

export type SessionQueryResult<T> = {
  data: T | null;
  loading: boolean;
  refreshing: boolean;
  error: string | null;
  reload: () => void;
};

export function useSessionQuery<T>(
  key: string | null,
  loader: () => Promise<T>,
  options: { enabled?: boolean; staleTimeMs?: number } = {},
): SessionQueryResult<T> {
  const { enabled = true, staleTimeMs = 60_000 } = options;
  const loaderRef = useRef(loader);
  loaderRef.current = loader;
  const forceReloadRef = useRef(false);
  const [reloadVersion, setReloadVersion] = useState(0);
  const [state, setState] = useState<QueryState<T>>(() =>
    initialQueryState(key, enabled),
  );

  useEffect(() => {
    if (!key || !enabled) {
      setState((current) =>
        current.subscribed || current.key !== key
          ? initialQueryState<T>(key, false)
          : current,
      );
      return;
    }
    const cached = peekSessionQuery<T>(key);
    const force = forceReloadRef.current;
    forceReloadRef.current = false;
    const shouldRefresh =
      force || shouldRefreshSessionQuery(key, staleTimeMs);
    const currentData =
      cached?.data ??
      (state.key === key && state.subscribed && state.data !== null
        ? state.data
        : null);

    setState({
      key,
      subscribed: true,
      data: currentData,
      loading: currentData === null && shouldRefresh,
      refreshing: currentData !== null && shouldRefresh,
      error: null,
    });
    if (!shouldRefresh) return;

    let cancelled = false;
    void loadSessionQuery(key, () => loaderRef.current())
      .then((data) => {
        if (cancelled) return;
        setState({
          key,
          subscribed: true,
          data,
          loading: false,
          refreshing: false,
          error: null,
        });
      })
      .catch((reason: unknown) => {
        if (cancelled) return;
        setState((current) => ({
          key,
          subscribed: true,
          data:
            current.key === key && current.subscribed
              ? current.data
              : currentData,
          loading: false,
          refreshing: false,
          error: errorMessage(reason),
        }));
      });
    return () => {
      cancelled = true;
    };
    // Loader identity is deliberately read through a ref so inline fetchers do not retrigger.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [enabled, key, reloadVersion, staleTimeMs]);

  const reload = useCallback(() => {
    forceReloadRef.current = true;
    setReloadVersion((version) => version + 1);
  }, []);

  if (!key || !enabled) {
    return { data: null, loading: false, refreshing: false, error: null, reload };
  }
  if (state.key !== key || !state.subscribed) {
    const cached = peekSessionQuery<T>(key);
    return {
      data: cached?.data ?? null,
      loading: !cached,
      refreshing: false,
      error: null,
      reload,
    };
  }
  return {
    data: state.data,
    loading: state.loading,
    refreshing: state.refreshing,
    error: state.error,
    reload,
  };
}
