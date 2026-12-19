export type RunnerCaseResult = {
  index: number;
  label: string;
  passed: boolean;
  input: unknown[];
  expected: unknown;
  actual?: unknown;
  error?: string;
};

export type RunnerResult = {
  passed: boolean;
  passedCount: number;
  totalCount: number;
  durationMs: number;
  output: string;
  cases: RunnerCaseResult[];
};

type TestCase = {
  input: unknown[];
  expected: unknown;
  label?: string;
  unordered?: boolean;
};

const listNode = (value: number, next: unknown = null) => ({
  val: value,
  next,
});

const treeNode = (
  val: number,
  left: unknown = null,
  right: unknown = null,
) => ({ val, left, right });

const testCases: Record<string, TestCase[]> = {
  "two-sum": [
    { input: [[2, 7, 11, 15], 9], expected: [0, 1], label: "样例" },
    { input: [[3, 2, 4], 6], expected: [1, 2], label: "无首元素" },
    { input: [[3, 3], 6], expected: [0, 1], label: "重复值" },
    { input: [[-3, 4, 3, 90], 0], expected: [0, 2], label: "负数" },
    { input: [[0, 4, 3, 0], 0], expected: [0, 3], label: "两个零" },
  ],
  "longest-substring": [
    { input: ["abcabcbb"], expected: 3, label: "样例" },
    { input: ["bbbbb"], expected: 1, label: "全重复" },
    { input: ["pwwkew"], expected: 3, label: "最长在中间" },
    { input: [""], expected: 0, label: "空串" },
    { input: ["dvdf"], expected: 3, label: "左边界跳转" },
  ],
  "valid-parentheses": [
    { input: ["()[]{}"], expected: true, label: "并列" },
    { input: ["(]"], expected: false, label: "类型错误" },
    { input: ["([{}])"], expected: true, label: "嵌套" },
    { input: [")("], expected: false, label: "先右括号" },
    { input: ["(("], expected: false, label: "未闭合" },
  ],
  "binary-search": [
    { input: [[-1, 0, 3, 5, 9, 12], 9], expected: 4, label: "样例" },
    { input: [[-1, 0, 3, 5, 9, 12], 2], expected: -1, label: "不存在" },
    { input: [[5], 5], expected: 0, label: "单元素命中" },
    { input: [[5], -5], expected: -1, label: "单元素未命中" },
    { input: [[], 1], expected: -1, label: "空数组" },
  ],
  "maximum-subarray": [
    { input: [[-2, 1, -3, 4, -1, 2, 1, -5, 4]], expected: 6, label: "样例" },
    { input: [[1]], expected: 1, label: "单元素" },
    { input: [[5, 4, -1, 7, 8]], expected: 23, label: "跨越负数" },
    { input: [[-8, -3, -6, -2, -5, -4]], expected: -2, label: "全负数" },
    { input: [[0]], expected: 0, label: "零值" },
  ],
  "merge-intervals": [
    {
      input: [[[1, 3], [2, 6], [8, 10], [15, 18]]],
      expected: [[1, 6], [8, 10], [15, 18]],
      label: "样例",
    },
    {
      input: [[[1, 4], [4, 5]]],
      expected: [[1, 5]],
      label: "端点相接",
    },
    { input: [[[1, 4]]], expected: [[1, 4]], label: "单区间" },
    {
      input: [[[1, 10], [2, 3], [4, 8]]],
      expected: [[1, 10]],
      label: "被包含区间",
    },
    { input: [[]], expected: [], label: "空数组" },
  ],
  "binary-tree-level-order": [
    {
      input: [
        treeNode(
          3,
          treeNode(9),
          treeNode(20, treeNode(15), treeNode(7)),
        ),
      ],
      expected: [[3], [9, 20], [15, 7]],
      label: "样例",
    },
    { input: [null], expected: [], label: "空树" },
    { input: [treeNode(1)], expected: [[1]], label: "单节点" },
    {
      input: [
        treeNode(1, treeNode(2, treeNode(4), null), treeNode(3, null, treeNode(5))),
      ],
      expected: [[1], [2, 3], [4, 5]],
      label: "左右不完整",
    },
    {
      input: [treeNode(0, treeNode(-1), treeNode(1))],
      expected: [[0], [-1, 1]],
      label: "零与负数",
    },
  ],
  permutations: [
    {
      input: [[1, 2, 3]],
      expected: [[1, 2, 3], [1, 3, 2], [2, 1, 3], [2, 3, 1], [3, 1, 2], [3, 2, 1]],
      label: "样例",
      unordered: true,
    },
    {
      input: [[0, 1]],
      expected: [[0, 1], [1, 0]],
      label: "两个元素",
      unordered: true,
    },
    { input: [[1]], expected: [[1]], label: "单元素", unordered: true },
    { input: [[]], expected: [[]], label: "空数组", unordered: true },
    {
      input: [[-1, 2]],
      expected: [[-1, 2], [2, -1]],
      label: "负数",
      unordered: true,
    },
  ],
  "kth-largest": [
    { input: [[3, 2, 1, 5, 6, 4], 2], expected: 5, label: "样例" },
    { input: [[3, 2, 3, 1, 2, 4, 5, 5, 6], 4], expected: 4, label: "重复元素" },
    { input: [[1], 1], expected: 1, label: "单元素" },
    { input: [[-1, -2], 1], expected: -1, label: "全负数" },
    { input: [[5, 5, 5], 2], expected: 5, label: "全部相同" },
  ],
  "reverse-linked-list": [
    {
      input: [listNode(1, listNode(2, listNode(3, listNode(4, listNode(5)))))],
      expected: listNode(5, listNode(4, listNode(3, listNode(2, listNode(1))))),
      label: "样例",
    },
    { input: [listNode(1, listNode(2))], expected: listNode(2, listNode(1)), label: "两个节点" },
    { input: [listNode(7)], expected: listNode(7), label: "单节点" },
    { input: [null], expected: null, label: "空链表" },
    {
      input: [listNode(-1, listNode(0, listNode(1)))],
      expected: listNode(1, listNode(0, listNode(-1))),
      label: "包含零与负数",
    },
  ],
};

export function getTestCases(topicId: string) {
  return (testCases[topicId] ?? []).map((testCase, index) => ({
    index,
    label: testCase.label ?? `Case ${index + 1}`,
    input: testCase.input,
    expected: testCase.expected,
  }));
}

function format(value: unknown) {
  if (value === undefined) return "undefined";
  const seen = new WeakSet<object>();
  const serialized = JSON.stringify(value, (_key, current) => {
    if (current && typeof current === "object") {
      if (seen.has(current)) return "[Circular]";
      seen.add(current);
    }
    return current;
  });
  return serialized ?? String(value);
}

function deepEqual(left: unknown, right: unknown, unordered = false): boolean {
  if (Object.is(left, right)) return true;
  if (!left || !right || typeof left !== "object" || typeof right !== "object") {
    return false;
  }
  if (Array.isArray(left) || Array.isArray(right)) {
    if (!Array.isArray(left) || !Array.isArray(right) || left.length !== right.length) {
      return false;
    }
    if (unordered) {
      const leftItems = left.map(format).sort();
      const rightItems = right.map(format).sort();
      return leftItems.every((item, index) => item === rightItems[index]);
    }
    return left.every((item, index) => deepEqual(item, right[index]));
  }

  const leftRecord = left as Record<string, unknown>;
  const rightRecord = right as Record<string, unknown>;
  const leftKeys = Object.keys(leftRecord).sort();
  const rightKeys = Object.keys(rightRecord).sort();
  return (
    leftKeys.length === rightKeys.length &&
    leftKeys.every(
      (key, index) =>
        key === rightKeys[index] && deepEqual(leftRecord[key], rightRecord[key]),
    )
  );
}

export async function runJavaScript(
  code: string,
  functionName: string,
  topicId: string,
): Promise<RunnerResult> {
  const cases = testCases[topicId] ?? [];
  const logs: string[] = [];
  const originalLog = console.log;

  try {
    console.log = (...args: unknown[]) => {
      logs.push(args.map(format).join(" "));
    };

    const factory = new Function(`
      "use strict";
      let __result;
      ${code}
      try {
        __result = ${functionName};
      } catch (error) {
        throw new Error("找不到函数 ${functionName}: " + error.message);
      }
      return typeof __result === "function" ? __result : null;
    `);

    const solution = factory() as
      | ((...args: unknown[]) => unknown)
      | null;
    if (!solution) {
      return {
        passed: false,
        passedCount: 0,
        totalCount: cases.length,
        durationMs: 0,
        output: `未找到函数 ${functionName}。请保留或实现该函数。`,
        cases: [],
      };
    }

    const started = performance.now();
    let passedCount = 0;
    const results: RunnerCaseResult[] = [];

    for (let index = 0; index < cases.length; index++) {
      const testCase = cases[index];
      try {
        const actual = solution(...testCase.input);
        const passed = deepEqual(actual, testCase.expected, testCase.unordered);
        if (passed) passedCount++;
        results.push({
          index,
          label: testCase.label ?? `Case ${index + 1}`,
          passed,
          input: testCase.input,
          expected: testCase.expected,
          actual,
        });
      } catch (error) {
        results.push({
          index,
          label: testCase.label ?? `Case ${index + 1}`,
          passed: false,
          input: testCase.input,
          expected: testCase.expected,
          error: error instanceof Error ? error.message : String(error),
        });
      }
    }

    const durationMs = Math.round(performance.now() - started);
    const passed = passedCount === cases.length && cases.length > 0;
    const output = results
      .map((item) => {
        const title = `${item.passed ? "✅" : "❌"} ${item.label}`;
        if (item.error) {
          return `${title}\n输入: ${format(item.input)}\n错误: ${item.error}`;
        }
        return `${title}\n输入: ${format(item.input)}\n期望: ${format(item.expected)}\n实际: ${format(item.actual)}`;
      })
      .join("\n\n");

    return {
      passed,
      passedCount,
      totalCount: cases.length,
      durationMs,
      output: [...logs, output].filter(Boolean).join("\n\n"),
      cases: results,
    };
  } catch (error) {
    return {
      passed: false,
      passedCount: 0,
      totalCount: cases.length,
      durationMs: 0,
      output: error instanceof Error ? error.message : String(error),
      cases: [],
    };
  } finally {
    console.log = originalLog;
  }
}
