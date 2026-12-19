import { useCallback, useEffect, useRef, useState } from "react";
import type { LeetCodeAccount } from "./leetcode-account";
import {
  fetchLeetCodeOverview,
  fetchUserProgressSlugs,
  type LeetCodeOverview,
} from "./leetcode-client";

export type LeetCodeSyncState = {
  loading: boolean;
  error: string | null;
  overview: LeetCodeOverview | null;
  solved: Set<string>;
  attempted: Set<string>;
};

function emptyState(): LeetCodeSyncState {
  return {
    loading: false,
    error: null,
    overview: null,
    solved: new Set(),
    attempted: new Set(),
  };
}

export function useLeetCodeSync(account: LeetCodeAccount) {
  const [state, setState] = useState<LeetCodeSyncState>(emptyState);
  const runRef = useRef(0);

  const refresh = useCallback(async () => {
    const run = runRef.current + 1;
    runRef.current = run;
    if (!account.connected) {
      setState(emptyState());
      return;
    }
    setState((current) => ({ ...current, loading: true, error: null }));
    try {
      const [overview, slugs] = await Promise.all([
        fetchLeetCodeOverview(null, account.userSlug),
        fetchUserProgressSlugs(null),
      ]);
      if (runRef.current !== run) return;
      setState({
        loading: false,
        error: null,
        overview,
        solved: new Set(slugs.solved),
        attempted: new Set(slugs.attempted),
      });
    } catch (error) {
      if (runRef.current !== run) return;
      setState((current) => ({
        ...current,
        loading: false,
        error: error instanceof Error ? error.message : String(error),
      }));
    }
  }, [account.connected, account.userSlug]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return { ...state, refresh };
}
