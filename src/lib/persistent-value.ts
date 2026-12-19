import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type SetStateAction,
} from "react";
import {
  loadDocument,
  peekDocument,
  registerPersistenceRetry,
  reportPersistenceIssue,
  saveDocument,
  type StorageArea,
} from "./persistence";

export type ValueCodec<T> = {
  parse: (value: unknown) => T;
  serialize: (value: T) => unknown;
  legacyParse?: (raw: string) => T;
};

type PersistentValueOptions = {
  enabled?: boolean;
  debounceMs?: number;
  legacyLocalStorage?: boolean;
  legacyKey?: string;
  onError?: (message: string) => void;
};

type PendingWrite<T> = {
  area: StorageArea;
  name: string;
  value: T;
  serialized: unknown;
  legacyKey: string | null;
};

function serializedKey(value: unknown) {
  return JSON.stringify(value);
}

function readLegacy(legacyKey: string) {
  try {
    return globalThis.localStorage?.getItem(legacyKey) ?? null;
  } catch {
    return null;
  }
}

function removeLegacy(legacyKey: string) {
  try {
    globalThis.localStorage?.removeItem(legacyKey);
  } catch {
    // The durable value already exists, so a blocked legacy cleanup is harmless.
  }
}

export function usePersistentValue<T>(
  area: StorageArea,
  name: string,
  initialValue: T,
  codec: ValueCodec<T>,
  options: PersistentValueOptions = {},
): [T, Dispatch<SetStateAction<T>>, { hydrated: boolean; error: string | null }] {
  const {
    enabled = true,
    debounceMs = 0,
    legacyLocalStorage = false,
    legacyKey: configuredLegacyKey,
    onError,
  } = options;
  const initialSnapshotRef = useRef<{
    value: T;
    hydrated: boolean;
    savedKey: string | null;
  } | null>(null);
  if (initialSnapshotRef.current === null) {
    const cached = peekDocument(area, name);
    let cachedValue = initialValue;
    let savedKey: string | null = null;
    if (cached?.value !== null && cached?.value !== undefined) {
      try {
        cachedValue = codec.parse(cached.value);
        savedKey = serializedKey(cached.value);
      } catch {
        cachedValue = initialValue;
      }
    }
    initialSnapshotRef.current = {
      value: cachedValue,
      hydrated: Boolean(cached),
      savedKey,
    };
  }
  const initialSnapshot = initialSnapshotRef.current;
  const [state, setState] = useState({
    value: initialSnapshot.value,
    hydrated: initialSnapshot.hydrated,
  });
  const [error, setError] = useState<string | null>(null);
  const dirtyRef = useRef(false);
  const latestSerializedRef = useRef<unknown>(undefined);
  const savedSerializedRef = useRef<string | null>(initialSnapshot.savedKey);
  const pendingRef = useRef<PendingWrite<T> | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const codecRef = useRef(codec);
  const onErrorRef = useRef(onError);
  codecRef.current = codec;
  onErrorRef.current = onError;

  const reportError = useCallback((reason: unknown) => {
    const message = reason instanceof Error ? reason.message : String(reason);
    setError(message);
    if (onErrorRef.current) {
      onErrorRef.current(message);
    } else {
      reportPersistenceIssue(message);
    }
  }, []);

  const flush = useCallback(async () => {
    if (timerRef.current !== null) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
    const pending = pendingRef.current;
    if (!pending) return;
    pendingRef.current = null;
    try {
      await saveDocument(pending.area, pending.name, pending.serialized);
      const key = serializedKey(pending.serialized);
      if (serializedKey(latestSerializedRef.current) === key) {
        savedSerializedRef.current = key;
        setError(null);
      }
      if (pending.legacyKey) removeLegacy(pending.legacyKey);
    } catch (reason) {
      pendingRef.current = pending;
      reportError(reason);
    }
  }, [reportError]);

  useEffect(() => {
    if (!enabled) return;
    let cancelled = false;

    const cached = peekDocument(area, name);
    if (cached) {
      let cachedValue = initialValue;
      let serialized = codecRef.current.serialize(initialValue);
      let savedKey: string | null = null;
      if (cached.value !== null && cached.value !== undefined) {
        try {
          cachedValue = codecRef.current.parse(cached.value);
          serialized = cached.value;
          savedKey = serializedKey(cached.value);
        } catch {
          cachedValue = initialValue;
        }
      }
      if (!dirtyRef.current) {
        latestSerializedRef.current = serialized;
        savedSerializedRef.current = savedKey;
        setState((current) =>
          current.hydrated &&
          serializedKey(codecRef.current.serialize(current.value)) ===
            serializedKey(serialized)
            ? current
            : { value: cachedValue, hydrated: true },
        );
      } else {
        setState((current) =>
          current.hydrated ? current : { ...current, hydrated: true },
        );
      }
      return () => {
        cancelled = true;
      };
    }

    dirtyRef.current = false;
    pendingRef.current = null;
    savedSerializedRef.current = null;
    setState({ value: initialValue, hydrated: false });
    setError(null);

    void loadDocument(area, name)
      .then(async (result) => {
        if (cancelled) return;
        let value = initialValue;
        let serialized = codecRef.current.serialize(value);

        if (result.value !== null) {
          try {
            value = codecRef.current.parse(result.value);
            serialized = result.value;
            savedSerializedRef.current = serializedKey(result.value);
          } catch {
            value = initialValue;
            savedSerializedRef.current = null;
          }
        } else if (legacyLocalStorage) {
          const legacyKey = configuredLegacyKey ?? name;
          const raw = readLegacy(legacyKey);
          if (raw !== null) {
            try {
              value = codecRef.current.legacyParse
                ? codecRef.current.legacyParse(raw)
                : codecRef.current.parse(JSON.parse(raw));
              serialized = codecRef.current.serialize(value);
              pendingRef.current = {
                area,
                name,
                value,
                serialized,
                legacyKey,
              };
            } catch {
              value = initialValue;
            }
          }
        }

        if (dirtyRef.current) {
          setState((current) => ({ ...current, hydrated: true }));
          return;
        }
        latestSerializedRef.current = serialized;
        setState({ value, hydrated: true });
        if (pendingRef.current) {
          if (debounceMs > 0) {
            timerRef.current = setTimeout(() => void flush(), debounceMs);
          } else {
            void flush();
          }
        }
      })
      .catch(reportError);

    return () => {
      cancelled = true;
    };
    // The source identity controls resets; changing serializers should not reload data.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    area,
    configuredLegacyKey,
    debounceMs,
    enabled,
    flush,
    legacyLocalStorage,
    name,
    reportError,
  ]);

  useEffect(() => {
    if (!enabled || !state.hydrated) return;
    const serialized = codecRef.current.serialize(state.value);
    latestSerializedRef.current = serialized;
    if (savedSerializedRef.current === serializedKey(serialized)) return;
    pendingRef.current = {
      area,
      name,
      value: state.value,
      serialized,
      legacyKey: pendingRef.current?.legacyKey ?? null,
    };
    if (timerRef.current !== null) clearTimeout(timerRef.current);
    timerRef.current = setTimeout(() => void flush(), debounceMs);
  }, [
    area,
    debounceMs,
    enabled,
    flush,
    name,
    state.hydrated,
    state.value,
  ]);

  useEffect(() => {
    function handlePageHide() {
      void flush();
    }
    globalThis.addEventListener?.("pagehide", handlePageHide);
    return () => {
      globalThis.removeEventListener?.("pagehide", handlePageHide);
      void flush();
    };
  }, [flush]);

  useEffect(() => registerPersistenceRetry(flush), [flush]);

  const setValue = useCallback<Dispatch<SetStateAction<T>>>((next) => {
    dirtyRef.current = true;
    setState((current) => ({
      hydrated: current.hydrated,
      value:
        typeof next === "function"
          ? (next as (previous: T) => T)(current.value)
          : next,
    }));
  }, []);

  const effectiveValue =
    enabled && !state.hydrated && !dirtyRef.current
      ? initialValue
      : state.value;

  return [effectiveValue, setValue, { hydrated: state.hydrated, error }];
}

export function createJsonCodec<T>(normalize: (value: unknown) => T): ValueCodec<T> {
  return {
    parse: normalize,
    serialize: (value) => value,
    legacyParse: (raw) => normalize(JSON.parse(raw)),
  };
}

export function stringCodec(): ValueCodec<string> {
  return {
    parse: (value) => {
      if (typeof value !== "string") throw new Error("期望字符串");
      return value;
    },
    serialize: (value) => value,
    legacyParse: (raw) => raw,
  };
}

export function numberCodec(normalize: (value: number) => number): ValueCodec<number> {
  return {
    parse: (value) => {
      const parsed = Number(value);
      if (!Number.isFinite(parsed)) throw new Error("期望数字");
      return normalize(parsed);
    },
    serialize: (value) => value,
    legacyParse: (raw) => normalize(Number(raw)),
  };
}

export function booleanCodec(): ValueCodec<boolean> {
  return {
    parse: (value) => {
      if (typeof value !== "boolean") throw new Error("期望布尔值");
      return value;
    },
    serialize: (value) => value,
    legacyParse: (raw) => raw === "1" || raw === "true",
  };
}

export function nullablePositiveIntegerCodec(): ValueCodec<number | null> {
  const normalize = (value: unknown) => {
    const parsed = Number(value);
    return Number.isInteger(parsed) && parsed > 0 ? parsed : null;
  };
  return {
    parse: normalize,
    serialize: (value) => value,
    legacyParse: (raw) => normalize(Number.parseInt(raw, 10)),
  };
}
