import fs from "node:fs/promises";
import path from "node:path";
import { hot200Problems } from "../src/data/hot200";
import {
  buildJavaSources,
  normalizeJavaType,
  parseJudgeOutput,
} from "../src/lib/java-judge";
import { runJavaFiles } from "../server/java-runner";
import type {
  CompareMode,
  JavaJudgeSpec,
  JavaMethodSpec,
  ProblemBrief,
  ProblemTest,
} from "../src/types";

type LeetCodeMeta = {
  questionId?: string;
  exampleTestcases?: string;
  metaData?: string;
  codeSnippets?: Array<{ langSlug: string; code: string }> | null;
};

type ParsedMeta = {
  name?: string;
  classname?: string;
  manual?: boolean;
  params?: Array<{ type: string; name?: string; lang?: string }>;
  return?: { type: string };
  output?: { paramindex?: number };
  constructor?: { params?: Array<{ type: string; name?: string; lang?: string }> };
  methods?: Array<{
    name: string;
    params?: Array<{ type: string; name?: string; lang?: string }>;
    return?: { type: string };
  }>;
};

const root = process.cwd();
const metaBySlug = JSON.parse(
  await fs.readFile(path.join(root, ".cache/problem-bank/lc-meta.json"), "utf8"),
) as Record<string, LeetCodeMeta>;

let briefs: Record<string, ProblemBrief> = {};
try {
  const module = (await import("../src/data/problemBriefs")) as {
    problemBriefs?: Record<string, ProblemBrief>;
  };
  briefs = module.problemBriefs ?? {};
} catch {
  briefs = {};
}

const compareModes: Record<string, CompareMode> = {
  "powx-n": "float",
  "path-with-maximum-probability": "float",
  "evaluate-division": "float",
  "sliding-window-median": "float",
  "find-median-from-data-stream": "float",
  "subsets": "unorderedDeep",
  "subsets-ii": "unorderedDeep",
  "permutations": "unorderedDeep",
  "permutations-ii": "unorderedDeep",
  "combinations": "unorderedDeep",
  "combination-sum": "unorderedDeep",
  "combination-sum-ii": "unorderedDeep",
  "combination-sum-iii": "unorderedDeep",
  "group-anagrams": "unorderedDeep",
  "palindrome-partitioning": "unorderedDeep",
  "critical-connections-in-a-network": "unorderedDeep",
  "pacific-atlantic-water-flow": "unorderedDeep",
  "find-k-pairs-with-smallest-sums": "unorderedDeep",
  "top-k-frequent-elements": "unorderedDeep",
  "minimum-height-trees": "unorderedDeep",
  "word-search-ii": "unorderedOuter",
  "generate-parentheses": "unorderedOuter",
  "letter-combinations-of-a-phone-number": "unorderedOuter",
  "restore-ip-addresses": "unorderedOuter",
  "n-queens": "unorderedOuter",
  "accounts-merge": "accountsMerge",
  "course-schedule-ii": "topoOrder",
};

function parseMaybeLine(line: string): unknown {
  try {
    return JSON.parse(line);
  } catch {
    return line;
  }
}

function parseExampleGroups(raw: string | undefined, groupSize: number) {
  const lines = (raw ?? "")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const groups: unknown[][] = [];
  for (let index = 0; index + groupSize <= lines.length; index += groupSize) {
    groups.push(lines.slice(index, index + groupSize).map(parseMaybeLine));
    if (groups.length >= 4) break;
  }
  return groups;
}

function javaParams(params: ParsedMeta["params"] = []) {
  return params
    .filter((param) => !param.lang || param.lang === "java")
    .map((param) => normalizeJavaType(param.type));
}

function methodSpec(method: NonNullable<ParsedMeta["methods"]>[number]): JavaMethodSpec {
  return {
    name: method.name,
    paramTypes: javaParams(method.params),
    returnType: normalizeJavaType(method.return?.type ?? "void"),
  };
}

const starterParamNames: Record<string, string[]> = {
  "alien-dictionary": ["words"],
  "number-of-connected-components-in-an-undirected-graph": ["n", "edges"],
  "connecting-cities-with-minimum-cost": ["n", "connections"],
  "graph-valid-tree": ["n", "edges"],
};

function makeStarter(judge: JavaJudgeSpec, paramNames: string[] = []) {
  if (judge.kind === "design") {
    const methods = (judge.methods ?? [])
      .map(
        (method) =>
          `    public ${method.returnType} ${method.name}(${method.paramTypes
            .map((type, index) => `${type} arg${index}`)
            .join(", ")}) {\n        // TODO\n        return ${defaultReturn(method.returnType)};\n    }`,
      )
      .join("\n\n");
    const ctor = (judge.constructorParamTypes ?? [])
      .map((type, index) => `${type} arg${index}`)
      .join(", ");
    return `${javaHelperComments()}\nclass ${judge.className} {\n    public ${judge.className}(${ctor}) {\n        // TODO\n    }\n\n${methods}\n}\n`;
  }
  const params = (judge.paramTypes ?? [])
    .map((type, index) => `${type} ${paramNames[index] ?? `arg${index}`}`)
    .join(", ");
  return `${javaHelperComments()}\nclass ${judge.className} {\n    public ${judge.returnType ?? "void"} ${judge.methodName}(${params}) {\n        // TODO\n    }\n}\n`;
}

function defaultReturn(type: string) {
  if (type === "void") return "";
  if (type === "boolean") return "false";
  if (type === "int" || type === "long" || type === "double") return "0";
  if (type === "char") return "' '";
  return "null";
}

function javaHelperComments() {
  return `/* 本地 Java 判题会提供 ListNode、TreeNode、Node 辅助类。 */`;
}

function buildJudgeSpec(
  slug: string,
  parsed: ParsedMeta,
): { judge: JavaJudgeSpec; groupSize: number; codecInput?: boolean } {
  switch (slug) {
    case "linked-list-cycle":
      return {
        groupSize: 2,
        judge: {
          kind: "linkedCycle",
          className: "Solution",
          methodName: "hasCycle",
          paramTypes: ["ListNode"],
          returnType: "boolean",
        },
      };
    case "linked-list-cycle-ii":
      return {
        groupSize: 2,
        judge: {
          kind: "linkedCycle",
          className: "Solution",
          methodName: "detectCycle",
          paramTypes: ["ListNode"],
          returnType: "ListNode",
          outputNodeIndex: true,
        },
      };
    case "intersection-of-two-linked-lists":
      return {
        groupSize: 5,
        judge: {
          kind: "intersection",
          className: "Solution",
          methodName: "getIntersectionNode",
          paramTypes: ["ListNode", "ListNode"],
          returnType: "ListNode",
        },
      };
    case "lowest-common-ancestor-of-a-binary-tree":
      return {
        groupSize: 3,
        judge: {
          kind: "lca",
          className: "Solution",
          methodName: "lowestCommonAncestor",
          paramTypes: ["TreeNode", "TreeNode", "TreeNode"],
          returnType: "TreeNode",
        },
      };
    case "serialize-and-deserialize-binary-tree":
      return {
        groupSize: 1,
        codecInput: true,
        judge: {
          kind: "codec",
          className: "Codec",
          methodName: "serialize",
          paramTypes: ["TreeNode"],
          returnType: "String",
        },
      };
    case "clone-graph":
      return {
        groupSize: 1,
        judge: {
          kind: "method",
          className: "Solution",
          methodName: "cloneGraph",
          paramTypes: ["Node"],
          returnType: "Node",
        },
      };
    case "number-of-islands":
      return {
        groupSize: 1,
        judge: {
          kind: "method",
          className: "Solution",
          methodName: "numIslands",
          paramTypes: ["char[][]"],
          returnType: "int",
        },
      };
    case "search-a-2d-matrix-ii":
      return {
        groupSize: 2,
        judge: {
          kind: "method",
          className: "Solution",
          methodName: "searchMatrix",
          paramTypes: ["int[][]", "int"],
          returnType: "boolean",
        },
      };
    default:
      break;
  }
  if (parsed.classname && Array.isArray(parsed.methods)) {
    return {
      groupSize: 2,
      judge: {
        kind: "design",
        className: parsed.classname,
        constructorParamTypes: javaParams(parsed.constructor?.params),
        methods: parsed.methods.map(methodSpec),
      },
    };
  }
  if (!parsed.name) {
    throw new Error(`无法从 ${slug} 的 metaData 推断题解方法`);
  }
  return {
    groupSize: javaParams(parsed.params).length,
    judge: {
      kind: "method",
      className: "Solution",
      methodName: parsed.name,
      paramTypes: javaParams(parsed.params),
      returnType: normalizeJavaType(parsed.return?.type ?? "void"),
      mutatedParam: parsed.output?.paramindex,
    },
  };
}

function parseExamples(
  meta: LeetCodeMeta,
  groupSize: number,
  codecInput: boolean,
) {
  const groups = parseExampleGroups(meta.exampleTestcases, groupSize);
  if (!groups.length) throw new Error("缺少示例测试数据");
  return groups.map((group, index) => {
    const input = codecInput ? group[0] : group;
    return {
      label: `示例 ${index + 1}`,
      input: Array.isArray(input) || codecInput ? input : group,
      expected: null,
    } as unknown as ProblemTest;
  });
}

function placeholderBrief(title: string): ProblemBrief {
  return {
    prompt: `请完成「${title}」的核心方法，并通过全部本地测试用例。`,
    steps: ["读清输入、输出与边界", "选择合适的数据结构维护关键状态", "写出核心逻辑并验证复杂度"],
    pitfall: "注意空输入、重复元素与边界下标。",
    insight: `${title}的关键是用清晰的状态定义替代暴力枚举。`,
    time: "见题解分析",
    space: "见题解分析",
  };
}

const report: Array<{
  slug: string;
  questionNumber: number;
  ok: boolean;
  error?: string;
  stderr?: string;
}> = [];

type GeneratedEntry = {
  slug: string;
  questionNumber: number;
  title: string;
  titleEn: string;
  difficulty: string;
  tags: string[];
  stage: string;
  paidOnly: boolean;
  topicId: string;
  patternId: string;
  pattern: string;
  brief: ProblemBrief;
  starterCode: string;
  canonicalSolution: string;
  functionName: string;
  className: string;
  judge: JavaJudgeSpec;
  compare: CompareMode;
  tests: ProblemTest[];
};

const entries: GeneratedEntry[] = [];
for (const row of hot200Problems) {
  const meta = metaBySlug[row.slug];
  if (!meta) throw new Error(`缺少 ${row.slug} 的 LeetCode 元数据`);
  const parsed = JSON.parse(meta.metaData ?? "{}") as ParsedMeta;
  const slug = row.slug;
  let judge: JavaJudgeSpec;
  let groupSize = 1;
  let codecInput = false;
  try {
    const built = buildJudgeSpec(slug, parsed);
    judge = built.judge;
    groupSize = built.groupSize;
    codecInput = Boolean(built.codecInput);
  } catch (error) {
    report.push({
      slug,
      questionNumber: row.questionNumber,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
    continue;
  }
  let tests: ProblemTest[];
  try {
    tests = parseExamples(meta, groupSize, codecInput);
  } catch (error) {
    report.push({
      slug,
      questionNumber: row.questionNumber,
      ok: false,
      error: error instanceof Error ? error.message : String(error),
    });
    continue;
  }
  const solutionPath = path.join(root, `.cache/problem-bank/solutions/${row.questionNumber}.java`);
  let canonicalSolution = "";
  try {
    canonicalSolution = await fs.readFile(solutionPath, "utf8");
  } catch {
    report.push({
      slug,
      questionNumber: row.questionNumber,
      ok: false,
      error: `缺少参考答案 ${row.questionNumber}.java`,
    });
    continue;
  }
  const javaSnippet = meta.codeSnippets?.find((snippet) => snippet.langSlug === "java")?.code;
  const starterCode =
    (javaSnippet?.trim() || makeStarter(judge, starterParamNames[slug])).trim() +
    "\n";
  const brief = briefs[slug] ?? placeholderBrief(row.title);
  const patternId = pickPatternId(row.tags);
  const pattern = pickPattern(row.tags);
  entries.push({
    slug,
    questionNumber: row.questionNumber,
    title: row.title,
    titleEn: row.titleEn,
    difficulty: row.difficulty,
    tags: row.tags,
    stage: row.stage,
    paidOnly: row.paidOnly,
    topicId: row.localTopicId ?? slug,
    patternId,
    pattern,
    brief,
    starterCode,
    canonicalSolution,
    functionName:
      judge.kind === "design" ? judge.className : judge.methodName ?? judge.className,
    className: judge.className,
    judge,
    compare: compareModes[slug] ?? "exact",
    tests,
  });
}

function pickPattern(tags: string[]) {
  const haystack = tags.join(" ");
  if (/动态规划|记忆化/.test(haystack)) return "动态规划";
  if (/回溯/.test(haystack)) return "回溯";
  if (/并查集|图|拓扑排序|最短路/.test(haystack)) return "图论 / 并查集";
  if (/字典树/.test(haystack)) return "字典树";
  if (/堆|优先队列/.test(haystack)) return "堆 / Top K";
  if (/滑动窗口/.test(haystack)) return "滑动窗口";
  if (/双指针/.test(haystack)) return "双指针";
  if (/二分查找/.test(haystack)) return "二分查找";
  if (/贪心/.test(haystack)) return "贪心";
  if (/链表/.test(haystack)) return "链表指针";
  if (/树|二叉树/.test(haystack)) return "树 / 深度优先搜索";
  if (/广度优先搜索|队列/.test(haystack)) return "广度优先搜索";
  if (/栈|单调栈/.test(haystack)) return "栈";
  if (/哈希表/.test(haystack)) return "哈希表";
  if (/矩阵|模拟/.test(haystack)) return "矩阵 / 模拟";
  if (/位运算|数学|数论/.test(haystack)) return "位运算 / 数学";
  return "数组 / 基础";
}

function pickPatternId(tags: string[]) {
  const pattern = pickPattern(tags);
  const mapping: Record<string, string> = {
    动态规划: "dp",
    回溯: "backtracking",
    "图论 / 并查集": "graph",
    字典树: "trie",
    "堆 / Top K": "heap",
    滑动窗口: "sliding-window",
    双指针: "two-pointers",
    二分查找: "binary-search",
    贪心: "greedy",
    链表指针: "linked-list",
    "树 / 深度优先搜索": "tree",
    广度优先搜索: "bfs",
    栈: "stack",
    哈希表: "hash",
    "矩阵 / 模拟": "matrix",
    "位运算 / 数学": "math",
    "数组 / 基础": "array",
  };
  return mapping[pattern] ?? "array";
}

async function validateEntry(entry: (typeof entries)[number]) {
  const source = buildJavaSources({
    className: entry.judge.className,
    judge: entry.judge,
    code: entry.canonicalSolution,
    tests: entry.tests,
  });
  const run = await runJavaFiles({
    files: source.files,
    mainClass: source.mainClass,
    stdin: source.stdin,
  });
  if (!run.ok) {
    return {
      ok: false,
      error: `${run.stage === "compile" ? "编译失败" : "运行失败"}：${
        run.stderr || run.stdout || "无输出"
      }`,
    };
  }
  const results = parseJudgeOutput(run.stdout);
  if (!results || results.length !== entry.tests.length) {
    return {
      ok: false,
      error: `测试壳未返回完整结果：${run.stderr || run.stdout}`,
    };
  }
  for (const result of results) {
    if (result.error) {
      return {
        ok: false,
        error: `用例 ${result.index + 1} 运行错误：${result.error}`,
      };
    }
    entry.tests[result.index].expected = result.actual ?? null;
  }
  return { ok: true };
}

const queue = [...entries];
let cursor = 0;
const concurrency = 6;
const failures: typeof report = [];
await Promise.all(
  Array.from({ length: concurrency }, async () => {
    while (true) {
      const index = cursor++;
      if (index >= queue.length) return;
      const entry = queue[index];
      const result = await validateEntry(entry);
      if (result.ok) {
        report.push({
          slug: entry.slug,
          questionNumber: entry.questionNumber,
          ok: true,
        });
      } else {
        const item = {
          slug: entry.slug,
          questionNumber: entry.questionNumber,
          ok: false,
          error: result.error,
        };
        report.push(item);
        failures.push(item);
        console.error(`FAIL ${entry.questionNumber} ${entry.slug}: ${result.error?.slice(0, 500)}`);
      }
    }
  }),
);

const output = {
  generatedAt: new Date().toISOString(),
  source:
    "题面为本地重写摘要，测试输入来自公开示例并在本地用 Java 参考答案计算期望输出；参考代码参考 MIT 许可的公开题解后整理。",
  problems: entries,
};
await fs.writeFile(
  path.join(root, "src/data/problemBank.generated.json"),
  JSON.stringify(output, null, 2),
  "utf8",
);
await fs.mkdir(path.join(root, ".cache/problem-bank"), { recursive: true });
await fs.writeFile(
  path.join(root, ".cache/problem-bank/build-report.json"),
  JSON.stringify(
    {
      total: hot200Problems.length,
      validated: entries.length,
      ok: report.filter((item) => item.ok).length,
      failures,
    },
    null,
    2,
  ),
  "utf8",
);
console.log(
  `Problem bank: ${entries.length}/${hot200Problems.length} entries, ${report.filter((item) => item.ok).length} validated, ${failures.length} failures`,
);
if (failures.length) process.exitCode = 1;
