import { useCallback } from "react";
import { numberCodec, usePersistentValue } from "./persistent-value";
import { clampSplitPercent, normalizeSplitPercent } from "./resizable-split";

export function useResizableSplit(options: {
  storageKey: string;
  initialPercent: number;
}) {
  const { storageKey, initialPercent } = options;
  const [percent, setStoredPercent] = usePersistentValue(
    "learning",
    `setting:${storageKey}`,
    normalizeSplitPercent(initialPercent),
    numberCodec(normalizeSplitPercent),
    { debounceMs: 180 },
  );
  const setPercent = useCallback(
    (value: number) => setStoredPercent(clampSplitPercent(value)),
    [setStoredPercent],
  );
  const reset = useCallback(
    () => setStoredPercent(normalizeSplitPercent(initialPercent)),
    [initialPercent, setStoredPercent],
  );
  return {
    percent,
    defaultPercent: normalizeSplitPercent(initialPercent),
    setPercent,
    reset,
  };
}
