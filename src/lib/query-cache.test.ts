import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import {
  clearSessionQueryCache,
  invalidateSessionQueries,
  loadSessionQuery,
  markSessionQueriesStale,
  peekSessionQuery,
  setSessionQuery,
  shouldRefreshSessionQuery,
  updateSessionQueries,
} from "./query-cache";

beforeEach(() => clearSessionQueryCache());

test("同一查询在并发调用时只请求一次并共享结果", async () => {
  let calls = 0;
  const loader = async () => {
    calls += 1;
    await new Promise((resolve) => setTimeout(resolve, 5));
    return { items: ["two-sum"] };
  };
  const [left, right] = await Promise.all([
    loadSessionQuery("leetcode:list:anonymous:1", loader),
    loadSessionQuery("leetcode:list:anonymous:1", loader),
  ]);
  assert.equal(calls, 1);
  assert.deepEqual(left, right);
  assert.deepEqual(peekSessionQuery("leetcode:list:anonymous:1")?.data, left);
});

test("新鲜缓存不触发刷新，过期后才需要刷新", async () => {
  const key = "nowcoder:1:catalog";
  setSessionQuery(key, { topics: [] }, 1_000);
  assert.equal(shouldRefreshSessionQuery(key, 60_000, 60_999), false);
  assert.equal(shouldRefreshSessionQuery(key, 60_000, 61_000), true);
});

test("按前缀失效会清除对应账号和页面缓存", async () => {
  await loadSessionQuery("nowcoder:7:questions:1", async () => ["one"]);
  await loadSessionQuery("nowcoder:7:catalog", async () => ["catalog"]);
  await loadSessionQuery("leetcode:7:problems:1", async () => ["leetcode"]);

  invalidateSessionQueries("nowcoder:7:");
  assert.equal(peekSessionQuery("nowcoder:7:questions:1"), undefined);
  assert.equal(peekSessionQuery("nowcoder:7:catalog"), undefined);
  assert.ok(peekSessionQuery("leetcode:7:problems:1"));
});

test("失效后在途请求不会把旧结果写回缓存", async () => {
  let release!: (value: string) => void;
  const gate = new Promise<string>((resolve) => {
    release = resolve;
  });
  const pending = loadSessionQuery("leetcode:7:problems:1", () => gate);
  await Promise.resolve();

  invalidateSessionQueries("leetcode:7:");
  release("stale");

  assert.equal(await pending, "stale");
  assert.equal(peekSessionQuery("leetcode:7:problems:1"), undefined);
});

test("标记过期会保留旧数据并允许后台刷新", () => {
  const key = "nowcoder:7:questions:1";
  setSessionQuery(key, ["row"], 1_000);

  markSessionQueriesStale("nowcoder:7:questions:");

  assert.deepEqual(peekSessionQuery(key)?.data, ["row"]);
  assert.equal(shouldRefreshSessionQuery(key, 60_000, Date.now()), true);
});

test("原地更新可写回收藏状态且不会被旧请求覆盖", async () => {
  const key = "leetcode:7:problems:page-1";
  setSessionQuery(
    key,
    { problems: [{ slug: "two-sum", isFavorite: false }] },
    1_000,
  );
  let release!: (value: { problems: Array<{ slug: string; isFavorite: boolean }> }) => void;
  const gate = new Promise<{ problems: Array<{ slug: string; isFavorite: boolean }> }>(
    (resolve) => {
      release = resolve;
    },
  );
  const pending = loadSessionQuery(key, () => gate);
  await Promise.resolve();

  updateSessionQueries("leetcode:7:problems:", (data) => {
    const page = data as {
      problems: Array<{ slug: string; isFavorite: boolean }>;
    };
    return {
      problems: page.problems.map((problem) =>
        problem.slug === "two-sum"
          ? { ...problem, isFavorite: true }
          : problem,
      ),
    };
  });
  release({ problems: [{ slug: "two-sum", isFavorite: false }] });
  await pending;

  const cached = peekSessionQuery<{
    problems: Array<{ slug: string; isFavorite: boolean }>;
  }>(key);
  assert.equal(cached?.data.problems[0].isFavorite, true);
  assert.equal(cached?.updatedAt, 1_000);
});
