import type { Topic } from "../types";
import { topics } from "./topics";
import type {
  DiagramTone,
  VisualChapter,
  VisualTutorial,
} from "./visualTutorials";

type Family =
  | "dp"
  | "graph"
  | "tree"
  | "design"
  | "backtracking"
  | "binary"
  | "pointer"
  | "stack"
  | "linked"
  | "hash"
  | "heap"
  | "matrix"
  | "math"
  | "array";

type FamilyProfile = {
  model: [string, string];
  trace: [string, string];
  code: [string, string];
  guard: [string, string];
};

const profiles: Record<Family, FamilyProfile> = {
  dp: {
    model: ["状态定义与转移", "把题目压缩成什么状态"],
    trace: ["按顺序填表", "从样例看懂一次转移"],
    code: ["Java 状态实现", "状态、循环顺序和返回值"],
    guard: ["边界与空间", "写完后用这三问自检"],
  },
  graph: {
    model: ["建图与不变量", "节点、边和访问状态"],
    trace: ["遍历 / 松弛顺序", "为什么这个顺序能得到答案"],
    code: ["Java 图论实现", "邻接结构、队列或距离数组"],
    guard: ["环、重边与不可达", "图题丢分集中区"],
  },
  tree: {
    model: ["递归定义", "当前节点要向父节点返回什么"],
    trace: ["沿样例树走一遍", "先处理子树再合并结果"],
    code: ["Java 树形实现", "递归参数与返回值的对应"],
    guard: ["空节点与返回值", "树题最常见的边界"],
  },
  design: {
    model: ["操作契约", "每个方法必须维护什么"],
    trace: ["一次调用链", "数据在多个操作之间怎样变化"],
    code: ["Java 类实现", "字段、构造器和每个 public 方法"],
    guard: ["均摊复杂度与失效", "更新和查询必须成对维护"],
  },
  backtracking: {
    model: ["决策树", "每一层做什么选择"],
    trace: ["一条分支的展开", "选择、递归、撤销三步"],
    code: ["Java 回溯实现", "路径变量和终止条件"],
    guard: ["剪枝与恢复现场", "避免重复和漏解"],
  },
  binary: {
    model: ["单调性与边界", "答案空间为什么可以二分"],
    trace: ["区间怎样收缩", "每次丢掉哪一半"],
    code: ["Java 二分实现", "闭区间还是左闭右开"],
    guard: ["死循环与越界", "mid 和边界的写法要统一"],
  },
  pointer: {
    model: ["指针 / 窗口不变量", "左右边界之间始终满足什么"],
    trace: ["样例移动轨迹", "指针何时前进、何时收缩"],
    code: ["Java 指针实现", "移动顺序决定是否正确"],
    guard: ["移动顺序与边界", "先判断还是先更新"],
  },
  stack: {
    model: ["栈顶语义", "栈里为什么要保留这些元素"],
    trace: ["进出栈顺序", "一次弹出何时结算"],
    code: ["Java 栈实现", "使用 Deque 还是数组模拟"],
    guard: ["空栈与单调性", "相等元素和收尾处理"],
  },
  linked: {
    model: ["指针重连", "prev / current / next 各指向哪里"],
    trace: ["沿样例链表走", "每次修改前先保存哪条边"],
    code: ["Java 链表实现", "哑节点与断链顺序"],
    guard: ["空节点与断链", "不要丢失后续链表"],
  },
  hash: {
    model: ["键与查询设计", "哈希表里存什么、查什么"],
    trace: ["样例查询过程", "命中与未命中分别怎么办"],
    code: ["Java 哈希实现", "Map / Set 的更新时机"],
    guard: ["先查后写", "重复键和计数细节"],
  },
  heap: {
    model: ["堆序与容量", "堆中保留哪 k 个候选"],
    trace: ["进出堆过程", "什么时候弹出堆顶"],
    code: ["Java 堆实现", "PriorityQueue 比较器方向"],
    guard: ["比较器与空堆", "Top K 的容量控制"],
  },
  matrix: {
    model: ["坐标与边界", "行列方向如何映射到访问顺序"],
    trace: ["样例网格推演", "每一步移动到哪里"],
    code: ["Java 矩阵实现", "行列下标与原地修改"],
    guard: ["越界与原地覆盖", "先保存再写入"],
  },
  math: {
    model: ["数学不变量", "化简后真正要算什么"],
    trace: ["样例计算路径", "每一步保留哪些信息"],
    code: ["Java 数学实现", "溢出、负数与整数除法"],
    guard: ["溢出与边界值", "不要用 int 承接中间结果"],
  },
  array: {
    model: ["线性状态", "扫描到当前位置时需要记住什么"],
    trace: ["样例逐步推演", "每一步状态如何更新"],
    code: ["Java 数组实现", "循环、下标与返回"],
    guard: ["下标与边界", "空输入和单元素先过一遍"],
  },
};

function detectFamily(topic: Topic): Family {
  const text = `${topic.pattern} ${topic.tags.join(" ")} ${topic.title}`;
  if (topic.tags.includes("设计") || /Cache|数据结构|Trie|MapSum|MedianFinder/.test(topic.canonicalSolution)) {
    return "design";
  }
  if (/动态规划|记忆化|背包/.test(text)) return "dp";
  if (/回溯/.test(text)) return "backtracking";
  if (/树|二叉树/.test(text) && !/图/.test(text)) return "tree";
  if (/图|并查集|拓扑|最短路|欧拉/.test(text)) return "graph";
  if (/二分查找|二分/.test(text)) return "binary";
  if (/堆|优先队列|Top K/.test(text)) return "heap";
  if (/滑动窗口|双指针|前缀和/.test(text)) return "pointer";
  if (/栈/.test(text)) return "stack";
  if (/链表/.test(text)) return "linked";
  if (/字典树|哈希表/.test(text)) return "hash";
  if (/矩阵|模拟/.test(text)) return "matrix";
  if (/数学|位运算|数论/.test(text)) return "math";
  return "array";
}

function shorten(value: string, limit: number) {
  const text = value.replace(/\s+/g, " ").trim();
  return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`;
}

function formatValue(value: unknown) {
  const text = JSON.stringify(value);
  return text === undefined ? String(value) : text;
}

function signatureOf(topic: Topic) {
  const line = topic.starterCode
    .split("\n")
    .map((item) => item.trim())
    .find((item) => item.startsWith("public ") && !item.startsWith("public class Node"));
  return line ?? topic.canonicalSolution.split("\n").find((line) => line.includes("public "))?.trim() ?? topic.functionName;
}

function structureOf(topic: Topic) {
  const code = topic.canonicalSolution;
  if (/PriorityQueue|Queue<|Deque</.test(code)) return "队列 / 堆维护候选";
  if (/Map<|HashMap|Set<|HashSet/.test(code)) return "哈希表保存历史状态";
  if (/\bdp\b|new int\[.*\]\[/.test(code)) return "状态数组与转移";
  if (/dfs\s*\(/.test(code)) return "递归 DFS 与访问标记";
  if (/left|right/.test(code)) return "左右指针维护区间";
  return "循环扫描与局部状态更新";
}

function node(
  chapterId: string,
  index: number,
  title: string,
  detail: string,
  tone: DiagramTone,
) {
  return {
    id: `${chapterId}-${index}`,
    title,
    detail: shorten(detail, 76),
    tone,
  };
}

function buildTutorial(topic: Topic): VisualTutorial {
  const family = detectFamily(topic);
  const profile = profiles[family];
  const brief = topic.brief ?? {
    prompt: topic.prompt,
    steps: topic.approachSteps,
    pitfall: topic.pitfalls[0] ?? "注意边界条件。",
    insight: topic.approachTitle,
    time: topic.timeComplexity,
    space: topic.spaceComplexity,
  };
  const sample = topic.tests?.[0];
  const inputText = sample ? formatValue(sample.input) : "见题目示例";
  const expectedText = sample ? formatValue(sample.expected) : "见题目输出";
  const steps = brief.steps.length ? brief.steps : topic.approachSteps;
  const s1 = steps[0] ?? "确定状态与边界";
  const s2 = steps[1] ?? "按顺序更新状态";
  const s3 = steps[2] ?? "核对结果与复杂度";
  const signature = signatureOf(topic);
  const modelId = "model";
  const traceId = "trace";
  const codeId = "code";
  const guardId = "guard";

  const modelChapter: VisualChapter = {
    id: modelId,
    kind: "model",
    title: profile.model[0],
    kicker: profile.model[1],
    summary: brief.insight,
    nodes: [
      node(modelId, 1, "题目要求", brief.prompt, "start"),
      node(
        modelId,
        2,
        "识别信号",
        topic.recognitionCues.join(" · "),
        "process",
      ),
      node(modelId, 3, "核心不变量", brief.insight, "action"),
      node(modelId, 4, "样例目标", `输入 ${inputText} → ${expectedText}`, "result"),
    ],
    steps: [
      `先复述题意：${brief.prompt}`,
      `识别到「${topic.recognitionCues[0] ?? topic.pattern}」，优先尝试${topic.pattern}。`,
      `把不变量说清楚：${brief.insight}`,
    ],
    insight: `面试第一句话：这题属于${topic.pattern}，我准备维护“${shorten(brief.insight, 30)}”。`,
    cards: [
      { label: "核心模式", value: topic.pattern },
      { label: "识别信号", value: topic.recognitionCues.slice(0, 2).join(" / ") },
      { label: "目标复杂度", value: `${brief.time} · ${brief.space}` },
    ],
  };

  const traceChapter: VisualChapter = {
    id: traceId,
    kind: "trace",
    title: profile.trace[0],
    kicker: profile.trace[1],
    summary: `用 ${sample?.label ?? "题目样例"} 走一遍：输入 ${shorten(inputText, 44)}。`,
    nodes: [
      node(traceId, 1, "读入样例", inputText, "start"),
      node(traceId, 2, "动作 1", s1, "process"),
      node(traceId, 3, "动作 2", s2, "action"),
      node(traceId, 4, "结算", `${s3} → ${expectedText}`, "result"),
    ],
    steps: [
      `读入 ${shorten(inputText, 42)}`,
      shorten(s1, 54),
      `${shorten(s2, 44)}，核对 ${shorten(expectedText, 22)}`,
    ],
    insight: `跟着样例只盯一个变量：${shorten(brief.insight, 32)}。每一步都问“它现在是什么”。`,
    cards: [
      { label: "输入", value: inputText },
      { label: "更新动作", value: `${s1}；${s2}` },
      { label: "期望输出", value: expectedText },
    ],
  };

  const codeChapter: VisualChapter = {
    id: codeId,
    kind: "code",
    title: profile.code[0],
    kicker: profile.code[1],
    summary: `Java 实现重点：${structureOf(topic)}；对外签名是 ${shorten(signature, 64)}。`,
    nodes: [
      node(codeId, 1, "方法签名", signature, "start"),
      node(codeId, 2, "核心结构", structureOf(topic), "process"),
      node(codeId, 3, "更新顺序", s2, "action"),
      node(codeId, 4, "返回结果", `返回 ${shorten(expectedText, 34)}`, "result"),
    ],
    steps: [
      "先写清变量含义，再写主循环或递归。",
      "更新状态前保存会被覆盖的旧值。",
      `返回前用 ${sample?.label ?? "首个样例"} 再走一遍。`,
    ],
    insight: `这段 Java 代码的时间复杂度为 ${brief.time}，空间复杂度为 ${brief.space}，面试时要主动报出。`,
    code: topic.canonicalSolution,
    codeCaption: `${signature} · 完整 Java 参考实现`,
    cards: [
      { label: "语言", value: "Java 21" },
      { label: "时间", value: brief.time },
      { label: "空间", value: brief.space },
    ],
  };

  const guardChapter: VisualChapter = {
    id: guardId,
    kind: "guard",
    title: profile.guard[0],
    kicker: profile.guard[1],
    summary: `写之前先预判：${brief.pitfall}`,
    nodes: [
      node(guardId, 1, "最易出错", brief.pitfall, "warning"),
      node(guardId, 2, "时间预算", brief.time, "process"),
      node(guardId, 3, "空间预算", brief.space, "process"),
      node(guardId, 4, "复述模板", brief.insight, "result"),
    ],
    steps: [
      `边界自检：${brief.pitfall}`,
      `样例自检：${sample?.label ?? "首个样例"} 输出应为 ${shorten(expectedText, 28)}`,
      `追问准备：${topic.followUps[0]?.question ?? "如果输入规模扩大十倍，瓶颈在哪里？"}`,
    ],
    insight: topic.followUps[0]
      ? `如果面试官继续追问：${topic.followUps[0].question} —— ${shorten(topic.followUps[0].answer, 54)}`
      : "能在一分钟内复述“信号—状态—动作—复杂度”，才算真正掌握。",
    cards: [
      { label: "易错点", value: brief.pitfall },
      { label: "复述", value: brief.insight },
      { label: "追问", value: topic.followUps[0]?.question ?? "优化空间" },
    ],
  };

  return {
    topicId: topic.id,
    title: `${topic.title} · 逐题图文讲解`,
    subtitle: `${topic.pattern} · ${shorten(brief.insight, 42)}`,
    pattern: topic.pattern,
    codeLanguage: "Java",
    exampleInput: inputText,
    exampleExpected: expectedText,
    chapters: [modelChapter, traceChapter, codeChapter, guardChapter],
  };
}

export const visualTutorials: VisualTutorial[] = topics.map(buildTutorial);

const tutorialByTopicId = new Map(
  visualTutorials.map((tutorial) => [tutorial.topicId, tutorial] as const),
);

export function getVisualTutorial(topicId: string) {
  return tutorialByTopicId.get(topicId);
}
