import {
  PersistenceError,
  type StorageAdapter,
  type StorageArea,
} from "./types";

const DATABASE_NAMES: Record<StorageArea, string> = {
  learning: "focuscode-learning",
  cache: "focuscode-cache",
  agent: "focuscode-agent",
};
const STORE_NAME = "documents";
const LEGACY_KEY = "focuscode.snapshot.v1";

function requestResult<T>(request: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new PersistenceError(
          "unavailable",
          request.error?.message ?? "IndexedDB 请求失败",
        ),
      );
  });
}

function transactionDone(transaction: IDBTransaction): Promise<void> {
  return new Promise((resolve, reject) => {
    transaction.oncomplete = () => resolve();
    transaction.onerror = () =>
      reject(
        new PersistenceError(
          "write-failed",
          transaction.error?.message ?? "IndexedDB 事务失败",
        ),
      );
    transaction.onabort = () =>
      reject(
        new PersistenceError(
          "write-failed",
          transaction.error?.message ?? "IndexedDB 事务已中止",
        ),
      );
  });
}

function openDatabase(area: StorageArea): Promise<IDBDatabase> {
  if (typeof indexedDB === "undefined") {
    return Promise.reject(
      new PersistenceError(
        "unavailable",
        "当前环境不支持 IndexedDB，无法安全保存学习记录。",
      ),
    );
  }
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DATABASE_NAMES[area], 1);
    request.onupgradeneeded = () => {
      if (!request.result.objectStoreNames.contains(STORE_NAME)) {
        request.result.createObjectStore(STORE_NAME);
      }
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () =>
      reject(
        new PersistenceError(
          "unavailable",
          request.error?.message ?? "无法打开本地数据库",
        ),
      );
  });
}

async function readNames(
  area: StorageArea,
  names: string[],
): Promise<Array<string | undefined>> {
  const database = await openDatabase(area);
  try {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const store = transaction.objectStore(STORE_NAME);
    return await Promise.all(
      names.map((name) => requestResult<string | undefined>(store.get(name))),
    );
  } finally {
    database.close();
  }
}

async function listDocumentNames(area: StorageArea): Promise<string[]> {
  const database = await openDatabase(area);
  try {
    const transaction = database.transaction(STORE_NAME, "readonly");
    const keys = await requestResult<IDBValidKey[]>(
      transaction.objectStore(STORE_NAME).getAllKeys(),
    );
    return keys.filter(
      (key): key is string =>
        typeof key === "string" &&
        !key.startsWith("backup:") &&
        !key.startsWith("corrupt:") &&
        !key.startsWith("recovery-needed:"),
    );
  } finally {
    database.close();
  }
}

async function writeRecords(
  area: StorageArea,
  operation: (
    store: IDBObjectStore,
    current: string | undefined,
  ) => void,
  name: string,
): Promise<void> {
  const database = await openDatabase(area);
  try {
    const transaction = database.transaction(STORE_NAME, "readwrite");
    const store = transaction.objectStore(STORE_NAME);
    const current = await requestResult<string | undefined>(store.get(name));
    operation(store, current);
    await transactionDone(transaction);
  } catch (error) {
    if (error instanceof PersistenceError) throw error;
    throw new PersistenceError(
      "write-failed",
      error instanceof Error ? error.message : "写入本地数据库失败",
    );
  } finally {
    database.close();
  }
}

function decode(raw: string): unknown {
  return JSON.parse(raw) as unknown;
}

export const webAdapter: StorageAdapter = {
  async loadArea(area) {
    const names = await listDocumentNames(area);
    const documents: Record<string, unknown> = {};
    let recovered = false;
    let message: string | null = null;
    for (const name of names) {
      const result = await webAdapter.loadDocument(area, name);
      if (result.value !== null) documents[name] = result.value;
      if (result.recovered) {
        recovered = true;
        message ??= result.message;
      }
    }
    return { documents, recovered, message };
  },

  async loadDocument(area, name) {
    const [raw, backup] = await readNames(area, [
      name,
      `backup:${name}`,
    ]);
    if (raw !== undefined) {
      try {
        return { value: decode(raw), recovered: false, message: null };
      } catch {
        await writeRecords(
          area,
          (store) => {
            store.put(raw, `corrupt:${name}:${Date.now()}`);
            store.delete(name);
          },
          name,
        );
      }
    }

    if (backup !== undefined) {
      try {
        const value = decode(backup);
        await writeRecords(
          area,
          (store) => {
            store.put(backup, name);
          },
          name,
        );
        return {
          value,
          recovered: true,
          message: "本地学习数据损坏，已从最近可用备份恢复。",
        };
      } catch {
        // A corrupt backup falls through to the blocked recovery state.
      }
    }

    if (raw !== undefined || backup !== undefined) {
      if (area === "learning") {
        await writeRecords(
          area,
          (store) => {
            store.put("blocked", `recovery-needed:${name}`);
          },
          `recovery-needed:${name}`,
        );
        throw new PersistenceError(
          "corrupt",
          "学习数据损坏且没有可用备份；原数据已隔离，未用空数据覆盖。",
        );
      }
      return {
        value: null,
        recovered: true,
        message: "生成缓存损坏，已清理；学习记录不受影响。",
      };
    }
    return { value: null, recovered: false, message: null };
  },

  async saveDocument(area, name, value) {
    const [blocked] = await readNames(area, [`recovery-needed:${name}`]);
    if (blocked !== undefined) {
      throw new PersistenceError(
        "corrupt",
        "学习数据正在等待恢复确认，已停止自动写入。",
      );
    }
    const serialized = JSON.stringify(value);
    await writeRecords(
      area,
      (store, current) => {
        if (current !== undefined) store.put(current, `backup:${name}`);
        store.put(serialized, name);
      },
      name,
    );
  },

  async deleteDocument(area, name) {
    const [blocked] = await readNames(area, [`recovery-needed:${name}`]);
    if (blocked !== undefined && area === "learning") {
      throw new PersistenceError(
        "corrupt",
        "学习数据正在等待恢复确认，已停止自动写入。",
      );
    }
    await writeRecords(
      area,
      (store) => {
        store.delete(name);
        store.delete(`backup:${name}`);
      },
      name,
    );
  },

  async clearArea(area) {
    if (area !== "cache") throw new Error("学习数据不支持整体清空。");
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(DATABASE_NAMES[area]);
      request.onsuccess = () => resolve();
      request.onerror = () =>
        reject(new PersistenceError("write-failed", "清理生成缓存失败。"));
      request.onblocked = () =>
        reject(new PersistenceError("write-failed", "生成缓存正被占用。"));
    });
  },

  async loadLegacySnapshot() {
    try {
      const raw = globalThis.localStorage?.getItem(LEGACY_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch (error) {
      throw new PersistenceError(
        "corrupt",
        `旧版学习记录无法读取：${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  },

  async resetLearningRecovery() {
    await new Promise<void>((resolve, reject) => {
      const request = indexedDB.deleteDatabase(DATABASE_NAMES.learning);
      request.onsuccess = () => resolve();
      request.onerror = () =>
        reject(new PersistenceError("write-failed", "重置学习数据失败。"));
      request.onblocked = () =>
        reject(new PersistenceError("write-failed", "学习数据库正被占用。"));
    });
    try {
      globalThis.localStorage?.removeItem(LEGACY_KEY);
    } catch {
      // The IndexedDB reset already completed.
    }
  },
};
