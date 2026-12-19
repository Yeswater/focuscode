import assert from "node:assert/strict";
import test from "node:test";
import {
  fetchLeetCodeProblems,
  fetchProblemDetail,
  fetchProblems,
  requestGraphQLRaw,
} from "./leetcode-client";

test("fetchProblems 只请求 LeetCode CN 题单真实字段并正确映射", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{
    url: string;
    body: { query: string; variables: Record<string, unknown> };
  }> = [];

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    requests.push({
      url: String(input),
      body: JSON.parse(String(init?.body)) as {
        query: string;
        variables: Record<string, unknown>;
      },
    });
    return new Response(
      JSON.stringify({
        data: {
          problemsetQuestionList: {
            total: 4531,
            hasMore: true,
            questions: [
              {
                title: "Two Sum",
                titleCn: "两数之和",
                titleSlug: "two-sum",
                difficulty: "Easy",
                paidOnly: false,
                status: "AC",
                topicTags: [
                  { name: "Array", nameTranslated: "数组" },
                  { name: "Hash Table", nameTranslated: "哈希表" },
                ],
              },
              {
                title: "Median of Two Sorted Arrays",
                titleCn: "寻找两个正序数组的中位数",
                titleSlug: "median-of-two-sorted-arrays",
                difficulty: "Hard",
                paidOnly: true,
                status: "TRIED",
                topicTags: [{ name: "Array", nameTranslated: null }],
              },
            ],
          },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const result = await fetchProblems(
      { session: "test-session", csrf: "test-csrf" },
      { limit: 20, difficulty: "Medium" },
    );

    assert.equal(requests.length, 1);
    const request = requests[0];
    assert.equal(request.url, "https://leetcode.cn/graphql/");
    assert.doesNotMatch(
      request.body.query,
      /translatedName/,
      "题单的 CommonTagNode 只有 nameTranslated，请求 translatedName 会让整条查询返回 400",
    );
    assert.match(request.body.query, /topicTags\s*\{\s*name\s+nameTranslated\s*\}/);
    assert.deepEqual(request.body.variables, {
      categorySlug: "all-code-essentials",
      limit: 20,
      skip: 0,
      filters: { difficulty: "MEDIUM" },
    });
    assert.equal(result.total, 4531);
    assert.equal(result.hasMore, true);
    assert.deepEqual(result.problems[0], {
      remoteId: "two-sum",
      title: "两数之和",
      difficulty: "Easy",
      tags: ["数组", "哈希表"],
      externalUrl: "https://leetcode.cn/problems/two-sum/",
      paidOnly: false,
      progress: "solved",
    });
    assert.deepEqual(result.problems[1], {
      remoteId: "median-of-two-sorted-arrays",
      title: "寻找两个正序数组的中位数",
      difficulty: "Hard",
      tags: ["Array"],
      externalUrl: "https://leetcode.cn/problems/median-of-two-sorted-arrays/",
      paidOnly: true,
      progress: "attempted",
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchLeetCodeProblems 使用全量题单查询并透传分页、分类、筛选与排序", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{
    url: string;
    body: { query: string; variables: Record<string, unknown> };
  }> = [];

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    requests.push({
      url: String(input),
      body: JSON.parse(String(init?.body)) as {
        query: string;
        variables: Record<string, unknown>;
      },
    });
    return new Response(
      JSON.stringify({
        data: {
          problemsetQuestionList: {
            total: 4531,
            hasMore: true,
            questions: [
              {
                titleSlug: "two-sum",
                title: "Two Sum",
                titleCn: "两数之和",
                frontendQuestionId: "1",
                paidOnly: false,
                difficulty: "EASY",
                status: "AC",
                isFavor: true,
                acRate: 0.5231,
                topicTags: [{ name: "Array", nameTranslated: "数组" }],
              },
              {
                titleSlug: "add-two-numbers",
                title: "Add Two Numbers",
                titleCn: null,
                frontendQuestionId: "2",
                paidOnly: null,
                difficulty: null,
                status: "TRIED",
                isFavor: null,
                acRate: null,
                topicTags: [
                  { name: "Linked List", nameTranslated: "链表" },
                  { name: "Math", nameTranslated: null },
                ],
              },
            ],
          },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  }) as typeof fetch;

  try {
    const result = await fetchLeetCodeProblems(
      { session: "test-session", csrf: "test-csrf" },
      {
        skip: 100,
        limit: 50,
        categorySlug: "algorithms",
        searchKeyword: " 动态规划 ",
        difficulty: "Hard",
        status: "SOLVED",
        sortField: "AC_RATE",
        sortOrder: "DESCENDING",
      },
    );

    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "https://leetcode.cn/graphql/");
    assert.match(requests[0].body.query, /problemsetQuestionList\(/);
    assert.deepEqual(requests[0].body.variables, {
      categorySlug: "algorithms",
      limit: 50,
      skip: 100,
      filters: {
        difficulty: "HARD",
        status: "AC",
        orderBy: "AC_RATE",
        sortOrder: "DESCENDING",
        searchKeywords: "动态规划",
      },
    });
    assert.equal(result.total, 4531);
    assert.equal(result.hasMore, true);
    assert.deepEqual(result.problems[0], {
      id: 1,
      frontendId: "1",
      title: "两数之和",
      titleEn: "Two Sum",
      slug: "two-sum",
      difficulty: "Easy",
      paidOnly: false,
      status: "solved",
      isFavorite: true,
      acRate: 52.31,
      tags: ["数组"],
    });
    assert.deepEqual(result.problems[1], {
      id: 2,
      frontendId: "2",
      title: "Add Two Numbers",
      titleEn: "Add Two Numbers",
      slug: "add-two-numbers",
      difficulty: "Medium",
      paidOnly: false,
      status: "attempted",
      isFavorite: false,
      acRate: null,
      tags: ["链表", "Math"],
    });
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("匿名 GraphQL 请求不带 Cookie，并支持第二个网关", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{ url: string; headers: Record<string, string> }> = [];

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    requests.push({
      url: String(input),
      headers: (init?.headers ?? {}) as Record<string, string>,
    });
    return new Response(JSON.stringify({ data: { ok: true } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    await requestGraphQLRaw(
      { session: "", csrf: "" },
      "query health { ok }",
      {},
      "noj-go",
    );
    const anonymous = requests[0];
    assert.equal(anonymous.url, "https://leetcode.cn/graphql/noj-go/");
    assert.equal(anonymous.headers.cookie, undefined);
    assert.equal(anonymous.headers["x-csrftoken"], undefined);

    await requestGraphQLRaw(
      { session: "session-value", csrf: "csrf-value" },
      "query health { ok }",
    );
    const authenticated = requests[1];
    assert.equal(
      authenticated.headers.cookie,
      "csrftoken=csrf-value; LEETCODE_SESSION=session-value",
    );
    assert.equal(authenticated.headers["x-csrftoken"], "csrf-value");
  } finally {
    globalThis.fetch = originalFetch;
  }
});

test("fetchProblemDetail 返回富文本题面、Java 模板与首组运行样例", async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async () =>
    new Response(
      JSON.stringify({
        data: {
          question: {
            questionId: "1",
            questionFrontendId: "1",
            title: "Two Sum",
            translatedTitle: "两数之和",
            translatedContent: "<p>给定一个整数数组 <code>nums</code>。</p>",
            content: "<p>Given an array of integers.</p>",
            difficulty: "Easy",
            likes: 18000,
            status: "SOLVED",
            exampleTestcases:
              "nums = [2,7,11,15], target = 9\nnums = [3,2,4], target = 6",
            hints: ["尝试哈希表。"],
            isPaidOnly: false,
            topicTags: [
              { name: "Array", translatedName: "数组" },
              { name: "Hash Table", translatedName: "哈希表" },
            ],
            codeSnippets: [
              { lang: "Python3", langSlug: "python3", code: "class Solution:" },
              {
                lang: "Java",
                langSlug: "java",
                code: "class Solution { public int[] twoSum(int[] nums, int target) { return new int[]{}; } }",
              },
            ],
            metaData: JSON.stringify({
              name: "twoSum",
              params: [{ name: "nums" }, { name: "target" }],
            }),
          },
        },
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    )) as typeof fetch;

  try {
    const detail = await fetchProblemDetail(null, "two-sum");
    assert.equal(detail.title, "两数之和");
    assert.equal(detail.contentHtml, "<p>给定一个整数数组 <code>nums</code>。</p>");
    assert.equal(detail.prompt, "给定一个整数数组 nums 。");
    assert.equal(detail.langSlug, "java");
    assert.match(detail.starterCode, /twoSum/);
    assert.equal(detail.sampleInput, "nums = [2,7,11,15], target = 9\nnums = [3,2,4], target = 6");
    assert.deepEqual(detail.tags, ["数组", "哈希表"]);
    assert.equal(detail.difficulty, "Easy");
    assert.equal(detail.likes, 18000);
    assert.equal(detail.status, "SOLVED");
  } finally {
    globalThis.fetch = originalFetch;
  }
});
