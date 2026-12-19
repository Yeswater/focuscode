import assert from "node:assert/strict";
import test from "node:test";
import {
  fetchDailyChallenge,
  fetchLeetCodeProblems,
  fetchLeetCodeOverview,
  fetchProblemDetail,
  fetchProblems,
} from "./leetcode-client";
import { resetLocalProxySessionForTests } from "./local-proxy";

function bootstrapResponse() {
  return new Response(
    JSON.stringify({
      ok: true,
      sessionToken: "test-local-session",
      csrfToken: "test-local-csrf",
      expiresAt: Date.now() + 60_000,
    }),
    { status: 200, headers: { "content-type": "application/json" } },
  );
}

test("fetchProblems 只请求 LeetCode CN 题单真实字段并正确映射", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{
    url: string;
    body: { query: string; variables: Record<string, unknown> };
  }> = [];

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).endsWith("/api/auth/bootstrap")) {
      return bootstrapResponse();
    }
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
    resetLocalProxySessionForTests();
    const result = await fetchProblems({ limit: 20, difficulty: "Medium" });

    assert.equal(requests.length, 1);
    const request = requests[0];
    assert.equal(request.url, "http://127.0.0.1:8787/api/leetcode/graphql");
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
    resetLocalProxySessionForTests();
  }
});

test("fetchLeetCodeProblems 使用全量题单查询并透传分页、分类、筛选与排序", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{
    url: string;
    body: { query: string; variables: Record<string, unknown> };
  }> = [];

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    if (String(input).endsWith("/api/auth/bootstrap")) {
      return bootstrapResponse();
    }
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
    resetLocalProxySessionForTests();
    const result = await fetchLeetCodeProblems({
        skip: 100,
        limit: 50,
        categorySlug: "algorithms",
        searchKeyword: " 动态规划 ",
        difficulty: "Hard",
        status: "SOLVED",
        sortField: "AC_RATE",
        sortOrder: "DESCENDING",
      });

    assert.equal(requests.length, 1);
    assert.equal(
      requests[0].url,
      "http://127.0.0.1:8787/api/leetcode/graphql",
    );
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
    resetLocalProxySessionForTests();
  }
});

test("前端只通过本机代理请求 GraphQL，不接触 Cookie 并支持第二个网关", async () => {
  const originalFetch = globalThis.fetch;
  const requests: Array<{
    url: string;
    headers: Headers;
    body: { query: string; variables: Record<string, unknown>; endpoint?: string };
  }> = [];

  globalThis.fetch = (async (input: string | URL | Request, init?: RequestInit) => {
    const url = String(input);
    if (url.endsWith("/api/auth/bootstrap")) {
      return bootstrapResponse();
    }
    const body = JSON.parse(String(init?.body)) as {
      query: string;
      variables: Record<string, unknown>;
      endpoint?: string;
    };
    requests.push({
      url,
      headers: new Headers(init?.headers),
      body,
    });
    let data: unknown = {
      todayRecord: [
        {
          date: "2026-12-19",
          userStatus: "NOT_START",
          question: {
            titleSlug: "two-sum",
            title: "Two Sum",
            translatedTitle: "两数之和",
            questionFrontendId: "1",
            paidOnly: false,
            difficulty: "Easy",
            status: "AC",
            isInMyFavorites: false,
            topicTags: [{ name: "Array", nameTranslated: "数组" }],
          },
        },
      ],
    };
    if (body.query.includes("userProfileUserQuestionProgressV2")) {
      data = {
        userProfileUserQuestionProgressV2: {
          numAcceptedQuestions: [
            { count: 1, difficulty: "EASY" },
            { count: 2, difficulty: "MEDIUM" },
            { count: 0, difficulty: "HARD" },
          ],
          totalQuestionBeatsPercentage: 50,
        },
      };
    } else if (body.query.includes("userProfileCalendar")) {
      data = { userCalendar: { streak: 3, totalActiveDays: 5 } };
    } else if (body.query.includes("query userStatus")) {
      data = {
        userStatus: {
          isSignedIn: true,
          checkedInToday: true,
          username: "alice",
          userSlug: "alice",
          avatar: null,
          isPremium: false,
        },
      };
    }
    return new Response(JSON.stringify({ data }), {
      status: 200,
      headers: { "content-type": "application/json" },
    });
  }) as typeof fetch;

  try {
    resetLocalProxySessionForTests();
    const daily = await fetchDailyChallenge();
    assert.equal(daily?.slug, "two-sum");
    const overview = await fetchLeetCodeOverview("alice");
    assert.equal(overview.solvedTotal, 3);
    assert.equal(overview.streak, 3);

    assert.equal(requests.length, 4);
    for (const request of requests) {
      assert.equal(request.url, "http://127.0.0.1:8787/api/leetcode/graphql");
      assert.equal(request.headers.get("authorization"), "Bearer test-local-session");
      assert.equal(request.headers.get("x-focuscode-csrf"), "test-local-csrf");
      assert.equal(request.headers.has("cookie"), false);
      assert.equal(request.headers.has("x-csrftoken"), false);
      assert.equal(JSON.stringify(request.body).includes("LEETCODE_SESSION"), false);
      assert.equal(JSON.stringify(request.body).includes("csrftoken"), false);
    }
    assert.equal(requests[0].body.endpoint, "main");
    assert.equal(
      requests.some((request) => request.body.endpoint === "noj-go"),
      true,
    );
  } finally {
    globalThis.fetch = originalFetch;
    resetLocalProxySessionForTests();
  }
});

test("fetchProblemDetail 返回富文本题面、Java 模板与首组运行样例", async () => {
  const originalFetch = globalThis.fetch;

  globalThis.fetch = (async (input: string | URL | Request) => {
    if (String(input).endsWith("/api/auth/bootstrap")) {
      return bootstrapResponse();
    }
    return new Response(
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
    );
  }) as typeof fetch;

  try {
    resetLocalProxySessionForTests();
    const detail = await fetchProblemDetail("two-sum");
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
    resetLocalProxySessionForTests();
  }
});
