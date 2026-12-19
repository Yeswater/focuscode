import type {
  CompareMode,
  JavaJudgeSpec,
  ProblemBrief,
  ProblemTest,
  Topic,
} from "../types";
import { legacyTopics } from "./legacyTopics";
import bankJson from "./problemBank.generated.json";

type BankProblem = {
  slug: string;
  questionNumber: number;
  title: string;
  titleEn: string;
  difficulty: Topic["difficulty"];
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

const bank = (bankJson as { problems: BankProblem[] }).problems;
const legacyById = new Map(legacyTopics.map((topic) => [topic.id, topic]));

function clarificationQuestions(problem: BankProblem) {
  const tags = new Set(problem.tags);
  const questions = [
    `空输入或最小规模输入时，「${problem.title}」期望返回什么？`,
  ];
  if (tags.has("数组")) questions.push("数组是否有序、是否包含负数或重复元素？");
  if (tags.has("字符串")) questions.push("字符集、大小写和空串分别有什么约定？");
  if (tags.has("树") || tags.has("二叉树")) questions.push("树是否可能为空，节点值范围和树高是否有限制？");
  if (tags.has("图")) questions.push("节点编号从 0 还是 1 开始，是否存在重边、自环或不连通？");
  if (tags.has("设计")) questions.push("操作调用次数和每个方法的均摊复杂度要求是什么？");
  if (tags.has("动态规划")) questions.push("状态规模与数值范围多大，是否可能出现溢出？");
  if (questions.length < 3) {
    questions.push("结果只要求一个最优解，还是需要返回全部方案？");
    questions.push("时间复杂度和空间复杂度的目标分别是什么？");
  }
  return questions.slice(0, 3);
}

function recognitionCues(problem: BankProblem) {
  const cues = [
    problem.brief.insight,
    `${problem.pattern}：${problem.tags.slice(0, 2).join(" + ")}`,
  ];
  const tags = new Set(problem.tags);
  if (tags.has("数组")) cues.push("连续区间 / 下标边界");
  if (tags.has("哈希表")) cues.push("重复查询可降为 O(1)");
  if (tags.has("动态规划")) cues.push("重叠子问题与最优子结构");
  if (tags.has("回溯")) cues.push("枚举全部方案并剪枝");
  if (tags.has("图") || tags.has("广度优先搜索") || tags.has("深度优先搜索")) {
    cues.push("节点、边与访问标记");
  }
  return cues.slice(0, 3);
}

function bruteForceText(problem: BankProblem) {
  const tags = new Set(problem.tags);
  if (tags.has("数组") && tags.has("双指针")) {
    return "先用两层循环枚举所有区间或数对，检查条件并更新答案，时间 O(n²)。";
  }
  if (tags.has("动态规划")) {
    return "先枚举所有选择或路径并逐一验证，再观察哪些子问题被重复计算。";
  }
  if (tags.has("回溯")) {
    return "枚举所有可能的决策序列，在到达叶子时检查合法性，再通过剪枝去掉无效分支。";
  }
  if (tags.has("图") || tags.has("树") || tags.has("广度优先搜索")) {
    return "把每种可能的路径或访问顺序都尝试一遍，记录访问状态以避免重复检查。";
  }
  return `按定义枚举「${problem.title}」的全部候选并逐一验证，再分析重复计算发生在哪里。`;
}

function followUps(problem: BankProblem, legacy: Topic | undefined) {
  if (legacy?.followUps.length) return legacy.followUps;
  return [
    {
      question: `如果把「${problem.title}」的输入规模扩大十倍，${problem.brief.time} 的解法还够用吗？`,
      answer: `主要看增长最快的项。当前方案为 ${problem.brief.time}，若输入数量级继续放大，需要优先压缩状态或避免重复扫描。`,
    },
    {
      question: "如果要求输出所有最优方案而不是最优值，需要改哪里？",
      answer: "把“维护一个最优值”改成“为每个状态保存方案列表”，回溯或 DP 记录前驱，并注意结果数量本身可能是指数级。",
    },
  ];
}

function frequencyFor(problem: BankProblem): Topic["frequency"] {
  if (problem.stage === "入门" || problem.stage === "基础") return "极高";
  if (problem.stage === "提升" || problem.stage === "强化") return "很高";
  return "高频";
}

function toTopic(problem: BankProblem): Topic {
  const legacy = legacyById.get(problem.topicId);
  const brief = problem.brief;
  const pitfalls = [
    brief.pitfall,
    ...(legacy?.pitfalls ?? []),
  ].filter((item, index, list) => item && list.indexOf(item) === index);
  const steps = brief.steps;
  return {
    id: problem.topicId,
    title: problem.title,
    difficulty: problem.difficulty,
    platform: "LeetCode",
    tags: problem.tags,
    prompt: legacy?.prompt ?? brief.prompt,
    starterCode: problem.starterCode,
    functionName: problem.functionName,
    hint: steps[0] ?? brief.insight,
    externalUrl: `https://leetcode.cn/problems/${problem.slug}/`,
    canonicalSolution: problem.canonicalSolution,
    explanation: [
      `### 核心判断\n${brief.insight}`,
      `### 解法步骤\n${steps.map((step, index) => `${index + 1}. ${step}`).join("\n")}`,
      `### 易错点\n${brief.pitfall}`,
      `### 复杂度\n时间 ${brief.time}，空间 ${brief.space}。`,
    ].join("\n\n"),
    patternId: problem.patternId,
    pattern: problem.pattern,
    frequency: frequencyFor(problem),
    timeLimitMinutes:
      problem.difficulty === "Easy"
        ? 15
        : problem.difficulty === "Medium"
          ? 25
          : 40,
    clarifyQuestions: legacy?.clarifyQuestions ?? clarificationQuestions(problem),
    recognitionCues: legacy?.recognitionCues ?? recognitionCues(problem),
    bruteForce: legacy?.bruteForce ?? bruteForceText(problem),
    approachTitle: brief.insight,
    approachSteps: steps,
    timeComplexity: brief.time,
    spaceComplexity: brief.space,
    oralPitch: [
      brief.insight,
      `具体做法是：${steps.join("；")}。`,
      `整个算法的时间复杂度是 ${brief.time}，空间复杂度是 ${brief.space}。`,
    ],
    pitfalls: pitfalls.length ? pitfalls : [brief.pitfall],
    followUps: followUps(problem, legacy),
    slug: problem.slug,
    questionNumber: problem.questionNumber,
    paidOnly: problem.paidOnly,
    judge: problem.judge,
    tests: problem.tests,
    compare: problem.compare,
    brief,
  };
}

export const topics: Topic[] = bank.map(toTopic);

export const topicById = new Map(topics.map((topic) => [topic.id, topic]));

export const bankTopicIdBySlug = new Map(
  bank.map((problem) => [problem.slug, problem.topicId] as const),
);
