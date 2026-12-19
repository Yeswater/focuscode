import "fake-indexeddb/auto";
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  clearArea,
  loadDocument,
  peekDocument,
  preloadArea,
  resetPersistenceQueueForTests,
  saveDocument,
} from "./persistence";
import { PersistenceError } from "./persistence/types";
import { webAdapter } from "./persistence/web";
import {
  loadStoredAppData,
  normalizeLegacySnapshot,
  splitSnapshot,
} from "./storage";

const storageMemory = new Map<string, string>();
const localStorageMock = {
  getItem(key: string) {
    return storageMemory.get(key) ?? null;
  },
  setItem(key: string, value: string) {
    storageMemory.set(key, value);
  },
  removeItem(key: string) {
    storageMemory.delete(key);
  },
};

Object.defineProperty(globalThis, "localStorage", {
  value: localStorageMock,
  configurable: true,
});

function deleteDatabase(name: string) {
  return new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error(`数据库 ${name} 被占用`));
  });
}

function putRaw(databaseName: string, key: string, value: string) {
  return new Promise<void>((resolve, reject) => {
    const open = indexedDB.open(databaseName, 1);
    open.onupgradeneeded = () => {
      if (!open.result.objectStoreNames.contains("documents")) {
        open.result.createObjectStore("documents");
      }
    };
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction("documents", "readwrite");
      transaction.objectStore("documents").put(value, key);
      transaction.oncomplete = () => {
        database.close();
        resolve();
      };
      transaction.onerror = () => {
        database.close();
        reject(transaction.error);
      };
    };
  });
}

beforeEach(async () => {
  storageMemory.clear();
  resetPersistenceQueueForTests();
  await deleteDatabase("focuscode-learning");
  await deleteDatabase("focuscode-cache");
  await deleteDatabase("focuscode-agent");
});

test("旧版快照迁移时拆分学习记录与可删除生成缓存", async () => {
  const legacy = {
    notes: { "two-sum": "保留这段笔记" },
    progress: { "two-sum": { status: "reviewing" } },
    studies: {
      "two-sum": {
        topicId: "two-sum",
        explanation: "可重建讲义",
        videoScript: "脚本",
        generatedAt: 1,
      },
    },
    videos: {
      "two-sum": {
        topicId: "two-sum",
        filename: "two-sum.mp4",
        sizeBytes: 10,
        durationSeconds: 5,
        createdAt: 1,
      },
    },
  };
  localStorageMock.setItem(
    "focuscode.snapshot.v1",
    JSON.stringify(legacy),
  );

  const loaded = await loadStoredAppData();
  const migratedNotes = loaded.learning.notes["leetcode:two-sum"];
  assert.equal(migratedNotes.length, 1);
  assert.equal(migratedNotes[0].kind, "reflection");
  assert.equal(migratedNotes[0].content, "保留这段笔记");
  assert.equal("studies" in loaded.learning, false);
  assert.equal(loaded.generated.studies["two-sum"].explanation, "可重建讲义");
  assert.equal(
    localStorageMock.getItem("focuscode.snapshot.v1") !== null,
    true,
  );

  const learningDocument = await loadDocument("learning", "snapshot");
  const cacheDocument = await loadDocument("cache", "generated");
  const storedLearning = learningDocument.value as {
    notes: Record<string, Array<{ content: string }>>;
  };
  assert.equal(
    storedLearning.notes["leetcode:two-sum"][0].content,
    "保留这段笔记",
  );
  assert.equal(
    (cacheDocument.value as typeof legacy).videos["two-sum"].filename,
    "two-sum.mp4",
  );

  await clearArea("cache");
  assert.equal((await loadDocument("cache", "generated")).value, null);
  const afterClear = await loadDocument("learning", "snapshot");
  assert.equal(
    (afterClear.value as typeof storedLearning).notes["leetcode:two-sum"][0]
      .content,
    "保留这段笔记",
  );
});

test("当前记录损坏时恢复最近备份并保留损坏副本", async () => {
  await webAdapter.saveDocument("learning", "snapshot", { revision: 1 });
  await webAdapter.saveDocument("learning", "snapshot", { revision: 2 });
  await webAdapter.saveDocument("learning", "snapshot", { revision: 3 });
  await putRaw("focuscode-learning", "snapshot", "{broken");

  const result = await webAdapter.loadDocument("learning", "snapshot");
  assert.equal(result.recovered, true);
  assert.deepEqual(result.value, { revision: 2 });

  const corruptCopy = await new Promise<IDBValidKey[]>(async (resolve, reject) => {
    const open = indexedDB.open("focuscode-learning", 1);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const database = open.result;
      const transaction = database.transaction("documents", "readonly");
      const request = transaction.objectStore("documents").getAllKeys();
      request.onsuccess = () => {
        database.close();
        resolve(request.result);
      };
      request.onerror = () => reject(request.error);
    };
  });
  assert.equal(
    corruptCopy.some((key) => String(key).startsWith("corrupt:snapshot:")),
    true,
  );
});

test("损坏且无备份时进入恢复锁定，不会写入空数据", async () => {
  await putRaw("focuscode-learning", "snapshot", "{broken");
  await assert.rejects(
    () => webAdapter.loadDocument("learning", "snapshot"),
    (error: unknown) =>
      error instanceof PersistenceError && error.code === "corrupt",
  );
  await assert.rejects(
    () => webAdapter.saveDocument("learning", "snapshot", { empty: true }),
    /等待恢复确认/,
  );
});

test("连续保存通过串行队列保持调用顺序", async () => {
  const writes = Array.from({ length: 30 }, (_, index) =>
    saveDocument("learning", "snapshot", { revision: index }),
  );
  await Promise.all(writes);
  const loaded = await loadDocument("learning", "snapshot");
  assert.deepEqual(loaded.value, { revision: 29 });
});

test("会话内已读写文档可直接同步读取，页面重新挂载无需等待存储", async () => {
  assert.equal(peekDocument("learning", "draft:demo"), undefined);
  await saveDocument("learning", "draft:demo", "class Demo {}");
  await saveDocument("cache", "generated", { videos: { demo: "demo.mp4" } });
  assert.deepEqual(peekDocument("learning", "draft:demo"), {
    value: "class Demo {}",
    recovered: false,
    message: null,
  });

  await clearArea("cache");
  assert.equal(peekDocument("cache", "generated"), undefined);
  assert.equal(
    (peekDocument("learning", "draft:demo") as { value: string }).value,
    "class Demo {}",
  );
});

test("启动预取学习库后，设置与草稿可同步命中", async () => {
  await saveDocument("learning", "setting:editor.fontSize", 16);
  await saveDocument("learning", "draft:two-sum", "class TwoSum {}");
  resetPersistenceQueueForTests();
  assert.equal(peekDocument("learning", "draft:two-sum"), undefined);

  await preloadArea("learning");
  assert.equal(
    (peekDocument("learning", "draft:two-sum") as { value: string }).value,
    "class TwoSum {}",
  );
  assert.equal(
    (peekDocument("learning", "setting:editor.fontSize") as { value: number })
      .value,
    16,
  );
});

test("Agent 会话使用独立存储区域，不混入学习快照或缓存", async () => {
  await saveDocument("learning", "snapshot", { notes: { demo: "保留" } });
  await saveDocument("agent", "session:demo-agent", {
    schemaVersion: 1,
    events: [{ type: "user", content: "给一个提示" }],
  });
  await saveDocument("cache", "generated", { studies: {} });

  assert.deepEqual(
    (await loadDocument("agent", "session:demo-agent")).value,
    {
      schemaVersion: 1,
      events: [{ type: "user", content: "给一个提示" }],
    },
  );
  assert.deepEqual((await loadDocument("learning", "snapshot")).value, {
    notes: { demo: "保留" },
  });
  await clearArea("cache");
  assert.notEqual(
    (await loadDocument("agent", "session:demo-agent")).value,
    null,
  );
});

test("旧快照可规范化，生成内容不会进入持久快照", () => {
  const full = normalizeLegacySnapshot({
    solvedIds: ["two-sum"],
    studies: {},
    videos: {},
  });
  const split = splitSnapshot(full);
  assert.equal(
    split.learning.progress["leetcode:two-sum"].status,
    "reviewing",
  );
  assert.equal(split.learning.progress["leetcode:two-sum"].passes, 1);
  assert.equal("solvedIds" in split.learning, false);
  assert.deepEqual(split.generated, { studies: {}, videos: {} });
  assert.equal("videos" in split.learning, false);
});

test("旧版进度、Hot 200 状态与双份笔记合并到规范题目身份", () => {
  const normalized = normalizeLegacySnapshot({
    progress: {
      "two-sum": {
        status: "learning",
        attempts: 3,
        passes: 2,
        lastPracticedAt: 200,
        lastPassedAt: 100,
        nextReviewAt: 500,
        confidence: "good",
        oralReady: true,
      },
      "remote:two-sum": {
        status: "mastered",
        attempts: 2,
        passes: 2,
        lastPracticedAt: 300,
        lastPassedAt: 250,
        nextReviewAt: 400,
        confidence: "easy",
        oralReady: false,
      },
    },
    hot200Progress: { "102": "done" },
    notes: { "binary-tree-level-order": "复盘：先记录下一层节点" },
    archivedNotes: {
      "remote:binary-tree-level-order-traversal": [
        {
          id: "solution-1",
          topicId: "remote:binary-tree-level-order-traversal",
          kind: "solution",
          title: "题解",
          content: "用队列逐层遍历",
          diagrams: [],
          createdAt: 50,
        },
      ],
    },
  });

  const mergedProgress = normalized.progress["leetcode:two-sum"];
  assert.equal(mergedProgress.status, "mastered");
  assert.equal(mergedProgress.attempts, 3);
  assert.equal(mergedProgress.passes, 2);
  assert.equal(mergedProgress.lastPracticedAt, 300);
  assert.equal(mergedProgress.lastPassedAt, 250);
  assert.equal(mergedProgress.nextReviewAt, 400);
  assert.equal(mergedProgress.confidence, "good");
  assert.equal(mergedProgress.oralReady, true);

  const hot200Progress =
    normalized.progress["leetcode:binary-tree-level-order-traversal"];
  assert.equal(hot200Progress.status, "reviewing");
  assert.equal(hot200Progress.attempts, 1);
  assert.equal(hot200Progress.passes, 1);

  const notes =
    normalized.notes["leetcode:binary-tree-level-order-traversal"];
  assert.deepEqual(
    notes.map((note) => note.kind).sort(),
    ["reflection", "solution"],
  );
  assert.equal(
    notes.find((note) => note.kind === "reflection")?.content,
    "复盘：先记录下一层节点",
  );
  assert.equal(
    notes.find((note) => note.kind === "solution")?.content,
    "用队列逐层遍历",
  );
  assert.equal("hot200Progress" in normalized, false);
  assert.equal("archivedNotes" in normalized, false);
});
