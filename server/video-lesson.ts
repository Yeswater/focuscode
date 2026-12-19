import type { Topic } from "../src/types";

export type VisualTone = "mint" | "blue" | "amber" | "coral" | "violet" | "muted";

export type VisualChip = {
  label: string;
  value: string;
  tone?: VisualTone;
};

export type ArrayState = {
  active?: number;
  pointers?: Array<{ name: string; index: number; tone?: VisualTone }>;
  ranges?: Array<{
    start: number;
    end: number;
    tone?: VisualTone;
    label?: string;
  }>;
  chips?: VisualChip[];
  result?: string;
};

export type SequenceState = {
  active?: number;
  marked?: number[];
  stack?: string[];
  path?: string[];
  used?: number[];
  output?: string[];
  result?: string;
};

export type IntervalState = {
  active?: number;
  merged: Array<[number, number]>;
  result?: string;
};

export type TreeState = {
  activeLevel?: number;
  queue?: string[];
  processed?: string[];
  result?: string;
};

export type LinkedState = {
  reversed: number;
  previous?: number;
  current?: number;
  next?: number;
  result?: string;
};

export type AlgorithmVisual =
  | {
      kind: "array";
      presentation: "cells" | "bars";
      values: Array<string | number>;
      states: ArrayState[];
    }
  | {
      kind: "sequence";
      items: string[];
      stackLabel?: string;
      pathLabel?: string;
      states: SequenceState[];
    }
  | {
      kind: "intervals";
      intervals: Array<[number, number]>;
      states: IntervalState[];
    }
  | {
      kind: "tree";
      levels: string[][];
      states: TreeState[];
    }
  | {
      kind: "linked";
      values: number[];
      states: LinkedState[];
    };

export type LessonVisual =
  | AlgorithmVisual
  | {
      kind: "concept";
      items: Array<{ label: string; title: string; detail: string }>;
    }
  | {
      kind: "code";
      lines: string[];
      focusRanges: Array<[number, number]>;
      caption: string;
    }
  | {
      kind: "checklist";
      items: string[];
    }
  | {
      kind: "recap";
      items: Array<{ label: string; value: string; tone: VisualTone }>;
    };

export type LessonBeat = {
  spoken: string;
  caption: string;
  emphasis?: string[];
  visualStep: number;
  aside: string;
};

export type LessonScene = {
  id: string;
  phase: string;
  title: string;
  subtitle: string;
  visual: LessonVisual;
  beats: LessonBeat[];
};

export type LessonSpec = {
  topicId: string;
  title: string;
  pattern: string;
  difficulty: Topic["difficulty"];
  timeComplexity: string;
  spaceComplexity: string;
  scenes: LessonScene[];
};

type AlgorithmBlueprint = {
  visual: AlgorithmVisual;
  outcome: string;
};

function compact(text: string, limit = 48) {
  const normalized = text.replace(/\s+/g, " ").trim();
  if (normalized.length <= limit) return normalized;

  const clauses = normalized.match(/[^，。；！？]+[，。；！？]?/g) ?? [normalized];
  let result = "";
  for (const clause of clauses) {
    if (result && result.length + clause.length > limit) break;
    result += clause;
  }
  if (!result) result = normalized.slice(0, limit - 1);
  return `${result.replace(/[，；、\s]+$/, "")}。`;
}

function codeFocusRanges(lines: string[], count = 2): Array<[number, number]> {
  const meaningful = lines
    .map((line, index) => ({ line: line.trim(), index }))
    .filter(({ line }) => line && !line.startsWith("//") && !line.startsWith("/*"));
  if (!meaningful.length) return [[0, Math.max(0, lines.length - 1)]];

  const ranges: Array<[number, number]> = [];
  for (let group = 0; group < count; group++) {
    const slice = meaningful.slice(
      Math.floor((group * meaningful.length) / count),
      Math.floor(((group + 1) * meaningful.length) / count),
    );
    if (!slice.length) continue;
    ranges.push([
      slice[0].index,
      slice.at(-1)?.index ?? slice[0].index,
    ]);
  }
  return ranges;
}

function genericBlueprint(topic: Topic): AlgorithmBlueprint {
  const firstTest = topic.tests?.[0];
  const firstArg = firstTest?.input?.[0];
  const inputText = compact(JSON.stringify(firstTest?.input ?? []), 34);
  const expectedText = compact(JSON.stringify(firstTest?.expected ?? ""), 26);
  const steps = topic.brief?.steps ?? topic.approachSteps;
  const stepLabel = (index: number) =>
    compact(steps[index] ?? `推进第 ${index + 1} 个状态`, 30);
  const values =
    Array.isArray(firstArg) &&
    firstArg.length > 0 &&
    firstArg.length <= 10 &&
    firstArg.every((item) => typeof item === "number" || typeof item === "string")
      ? (firstArg as Array<string | number>)
      : null;

  if (values) {
    const last = values.length - 1;
    return {
      outcome: `样例输入 ${inputText} 得到 ${expectedText}，时间 ${topic.timeComplexity}。`,
      visual: {
        kind: "array",
        presentation: "cells",
        values,
        states: [
          {
            pointers: [{ name: "start", index: 0, tone: "mint" }],
            chips: [{ label: "样例", value: inputText, tone: "amber" }],
            result: stepLabel(0),
          },
          {
            active: Math.min(1, last),
            pointers: [{ name: "state", index: Math.min(1, last), tone: "blue" }],
            chips: [{ label: "不变量", value: compact(topic.brief?.insight ?? topic.approachTitle, 26), tone: "mint" }],
            result: stepLabel(1),
          },
          {
            active: Math.max(0, last - 1),
            ranges: [{ start: 0, end: last, tone: "blue", label: "处理范围" }],
            chips: [{ label: "动作", value: stepLabel(2), tone: "violet" }],
            result: stepLabel(2),
          },
          {
            active: last,
            ranges: [{ start: 0, end: last, tone: "mint", label: "结果" }],
            chips: [{ label: "输出", value: expectedText, tone: "mint" }],
            result: `样例输出 ${expectedText}`,
          },
        ],
      },
    };
  }

  return {
    outcome: `样例输入得到 ${expectedText}，时间 ${topic.timeComplexity}，空间 ${topic.spaceComplexity}。`,
    visual: {
      kind: "sequence",
      items: [topic.pattern, "状态", "答案"],
      states: [
        { active: 0, result: `输入 ${inputText}` },
        { active: 1, result: stepLabel(0) },
        { active: 1, result: stepLabel(1) },
        { active: 2, result: `${stepLabel(2)} → ${expectedText}` },
      ],
    },
  };
}

function algorithmBlueprint(topic: Topic): AlgorithmBlueprint {
  switch (topic.id) {
    case "two-sum":
      return {
        outcome: "九由二和七组成，返回较早下标零和当前下标一。",
        visual: {
          kind: "array",
          presentation: "cells",
          values: [2, 7, 11, 15],
          states: [
            {
              chips: [
                { label: "target", value: "9", tone: "amber" },
                { label: "Map", value: "空", tone: "muted" },
              ],
            },
            {
              active: 0,
              pointers: [{ name: "i", index: 0, tone: "mint" }],
              chips: [
                { label: "need", value: "9 - 2 = 7", tone: "blue" },
                { label: "Map", value: "2 → 0", tone: "mint" },
              ],
              result: "先查搭档，再记录当前值",
            },
            {
              active: 1,
              pointers: [{ name: "i", index: 1, tone: "mint" }],
              ranges: [{ start: 0, end: 1, tone: "mint", label: "答案" }],
              chips: [
                { label: "need", value: "9 - 7 = 2", tone: "blue" },
                { label: "命中", value: "2 → 0", tone: "mint" },
              ],
              result: "哈希表把回头查找变成 O(1)",
            },
            {
              active: 1,
              pointers: [{ name: "i", index: 1, tone: "mint" }],
              ranges: [{ start: 0, end: 1, tone: "mint", label: "答案" }],
              chips: [{ label: "返回", value: "[0, 1]", tone: "mint" }],
              result: "返回 [0, 1]",
            },
          ],
        },
      };
    case "longest-substring":
      return {
        outcome: "左指针跳过旧位置，窗口始终没有重复字符，最大长度是三。",
        visual: {
          kind: "array",
          presentation: "cells",
          values: ["a", "b", "c", "a", "b", "c", "b", "b"],
          states: [
            {
              active: 2,
              pointers: [
                { name: "left", index: 0, tone: "blue" },
                { name: "right", index: 2, tone: "mint" },
              ],
              ranges: [{ start: 0, end: 2, tone: "mint", label: "abc" }],
              chips: [{ label: "best", value: "3", tone: "amber" }],
              result: "窗口 [left, right] 内没有重复",
            },
            {
              active: 3,
              pointers: [
                { name: "left", index: 1, tone: "blue" },
                { name: "right", index: 3, tone: "mint" },
              ],
              ranges: [{ start: 1, end: 3, tone: "mint", label: "bca" }],
              chips: [
                { label: "重复 a", value: "旧位置 0", tone: "coral" },
                { label: "新 left", value: "1", tone: "blue" },
              ],
              result: "left = max(left, 旧位置 + 1)",
            },
            {
              active: 5,
              pointers: [
                { name: "left", index: 3, tone: "blue" },
                { name: "right", index: 5, tone: "mint" },
              ],
              ranges: [{ start: 3, end: 5, tone: "mint", label: "abc" }],
              chips: [{ label: "best", value: "3", tone: "amber" }],
              result: "两个指针都只向右移动",
            },
            {
              active: 7,
              pointers: [
                { name: "left", index: 7, tone: "blue" },
                { name: "right", index: 7, tone: "mint" },
              ],
              ranges: [{ start: 7, end: 7, tone: "mint", label: "b" }],
              chips: [{ label: "最长长度", value: "3", tone: "mint" }],
              result: "答案 3 · 时间 O(n)",
            },
          ],
        },
      };
    case "valid-parentheses":
      return {
        outcome: "右括号总能匹配栈顶，扫描结束后栈也为空，所以返回真。",
        visual: {
          kind: "sequence",
          items: ["{", "[", "(", ")", "]", "}"],
          stackLabel: "栈 · 只检查栈顶",
          states: [
            { active: 0, stack: ["{"], result: "左括号入栈" },
            { active: 1, stack: ["{", "["], result: "继续压入左括号" },
            {
              active: 3,
              marked: [0, 1, 2, 3],
              stack: ["{", "["],
              result: "右括号与栈顶配对并弹出",
            },
            { active: 5, marked: [0, 1, 2, 3, 4, 5], stack: [], result: "栈为空 · 返回 true" },
          ],
        },
      };
    case "binary-search":
      return {
        outcome: "中点九正好等于目标，直接返回索引四。",
        visual: {
          kind: "array",
          presentation: "cells",
          values: [-1, 0, 3, 5, 9, 12],
          states: [
            {
              active: 2,
              pointers: [
                { name: "left", index: 0, tone: "blue" },
                { name: "mid", index: 2, tone: "amber" },
                { name: "right", index: 5, tone: "violet" },
              ],
              ranges: [{ start: 0, end: 5, tone: "blue", label: "候选区间" }],
              chips: [
                { label: "target", value: "9", tone: "amber" },
                { label: "nums[mid]", value: "3", tone: "blue" },
              ],
              result: "3 小于 9，丢掉左半部分",
            },
            {
              active: 4,
              pointers: [
                { name: "left", index: 3, tone: "blue" },
                { name: "mid", index: 4, tone: "amber" },
                { name: "right", index: 5, tone: "violet" },
              ],
              ranges: [{ start: 3, end: 5, tone: "blue", label: "新候选区间" }],
              chips: [{ label: "nums[mid]", value: "9", tone: "mint" }],
              result: "比较一次，排除一半候选",
            },
            {
              active: 4,
              pointers: [{ name: "mid", index: 4, tone: "mint" }],
              ranges: [{ start: 4, end: 4, tone: "mint", label: "命中" }],
              result: "返回索引 4",
            },
            {
              active: 4,
              pointers: [{ name: "mid", index: 4, tone: "mint" }],
              ranges: [{ start: 4, end: 4, tone: "mint", label: "命中" }],
              chips: [{ label: "答案", value: "index 4", tone: "mint" }],
              result: "时间 O(log n) · 空间 O(1)",
            },
          ],
        },
      };
    case "maximum-subarray":
      return {
        outcome: "以第四个位置开始的正数连续段累计到六，成为全局最大和。",
        visual: {
          kind: "array",
          presentation: "bars",
          values: [-2, 1, -3, 4, -1, 2, 1, -5, 4],
          states: [
            {
              active: 0,
              ranges: [{ start: 0, end: 0, tone: "blue", label: "当前结尾" }],
              chips: [
                { label: "current", value: "-2", tone: "blue" },
                { label: "best", value: "-2", tone: "amber" },
              ],
              result: "状态定义：以当前位置结尾",
            },
            {
              active: 1,
              ranges: [{ start: 1, end: 1, tone: "blue", label: "重新开始" }],
              chips: [
                { label: "current", value: "1", tone: "blue" },
                { label: "best", value: "1", tone: "amber" },
              ],
              result: "前面的贡献为负，就从当前数重新开始",
            },
            {
              active: 5,
              ranges: [{ start: 3, end: 5, tone: "blue", label: "当前段" }],
              chips: [
                { label: "current", value: "4 - 1 + 2 = 5", tone: "blue" },
                { label: "best", value: "5", tone: "amber" },
              ],
              result: "只保留前一位置的状态",
            },
            {
              active: 6,
              ranges: [
                { start: 3, end: 6, tone: "mint", label: "最优段" },
                { start: 3, end: 6, tone: "mint" },
              ],
              chips: [
                { label: "current", value: "6", tone: "blue" },
                { label: "best", value: "6", tone: "mint" },
              ],
              result: "最大和 6 · 空间 O(1)",
            },
          ],
        },
      };
    case "merge-intervals":
      return {
        outcome: "排序后只和最后一个结果区间比较，重叠就扩展，不重叠就另起一段。",
        visual: {
          kind: "intervals",
          intervals: [[1, 3], [2, 6], [8, 10], [15, 18]],
          states: [
            { active: 0, merged: [[1, 3]], result: "先放入第一个区间" },
            {
              active: 1,
              merged: [[1, 6]],
              result: "2 ≤ 3，合并为 [1, 6]",
            },
            {
              active: 2,
              merged: [[1, 6], [8, 10]],
              result: "8 > 6，另起一段",
            },
            {
              active: 3,
              merged: [[1, 6], [8, 10], [15, 18]],
              result: "共三组 · 时间由排序决定",
            },
          ],
        },
      };
    case "binary-tree-level-order":
      return {
        outcome: "每轮先固定队列长度，就能只处理当前层的节点。",
        visual: {
          kind: "tree",
          levels: [["1"], ["2", "3"], ["4", "5", "6", "7"]],
          states: [
            {
              activeLevel: 0,
              queue: ["2", "3"],
              processed: ["1"],
              result: "根节点出队，孩子进入下一层",
            },
            {
              activeLevel: 1,
              queue: ["4", "5", "6", "7"],
              processed: ["1", "2", "3"],
              result: "先记录 size = 2，只弹出两个节点",
            },
            {
              activeLevel: 2,
              queue: [],
              processed: ["1", "2", "3", "4", "5", "6", "7"],
              result: "每个节点入队、出队各一次",
            },
            {
              activeLevel: 2,
              queue: [],
              processed: ["1", "2", "3", "4", "5", "6", "7"],
              result: "输出 [[1], [2,3], [4,5,6,7]]",
            },
          ],
        },
      };
    case "permutations":
      return {
        outcome: "选满三个数字时保存路径副本，再弹栈并恢复使用标记。",
        visual: {
          kind: "sequence",
          items: ["1", "2", "3"],
          pathLabel: "path · 当前选择",
          states: [
            { active: 0, path: ["1"], used: [0], result: "选择一个未使用数字" },
            {
              active: 1,
              path: ["1", "2"],
              used: [0, 1],
              result: "继续向下一层选择",
            },
            {
              active: 2,
              path: ["1", "2", "3"],
              used: [0, 1, 2],
              output: ["123"],
              result: "选满长度 3，复制 path",
            },
            {
              path: [],
              used: [],
              output: ["123", "132"],
              result: "返回上一层：弹出 path，并撤销 used",
            },
          ],
        },
      };
    case "kth-largest":
      return {
        outcome: "只保留当前最大的两个数，扫描结束时堆顶五就是第二大的答案。",
        visual: {
          kind: "array",
          presentation: "bars",
          values: [3, 2, 1, 5, 6, 4],
          states: [
            {
              active: 0,
              chips: [
                { label: "k", value: "2", tone: "amber" },
                { label: "堆", value: "空", tone: "muted" },
              ],
              result: "维护大小为 k 的小顶堆",
            },
            {
              active: 3,
              ranges: [{ start: 0, end: 3, tone: "blue", label: "已扫描" }],
              chips: [{ label: "当前前 2 大", value: "3, 5", tone: "blue" }],
              result: "堆里始终保存目前最大的 k 个数",
            },
            {
              active: 5,
              ranges: [{ start: 3, end: 4, tone: "mint", label: "最终前 2 大" }],
              chips: [{ label: "小顶堆", value: "5, 6", tone: "mint" }],
              result: "遇到更大的数，替换堆顶",
            },
            {
              active: 3,
              ranges: [{ start: 3, end: 4, tone: "mint", label: "最终前 2 大" }],
              chips: [{ label: "答案", value: "堆顶 5", tone: "mint" }],
              result: "第 2 大是 5 · 时间 O(n log k)",
            },
          ],
        },
      };
    case "reverse-linked-list":
      return {
        outcome: "每轮先保存 next，再改箭头方向，最后让 prev 和 current 一起前进。",
        visual: {
          kind: "linked",
          values: [1, 2, 3, 4],
          states: [
            { reversed: 0, current: 0, next: 1, result: "prev = null，current 是头节点" },
            {
              reversed: 1,
              previous: 0,
              current: 1,
              next: 2,
              result: "先保存 next，再让 1 指向 null",
            },
            {
              reversed: 3,
              previous: 2,
              current: 3,
              next: 4,
              result: "箭头逐步反向，剩余链仍有入口",
            },
            {
              reversed: 4,
              previous: 3,
              result: "返回新头 4 · 空间 O(1)",
            },
          ],
        },
      };
    default:
      return genericBlueprint(topic);
  }
}

export function createLesson(topic: Topic): LessonSpec {
  const blueprint = algorithmBlueprint(topic);
  const pattern = topic.pattern;
  const traceNotes = [
    "先记录已经得到的信息，再尝试下一步。",
    "每次只改变一个核心变量，解释它为什么仍然合法。",
    "把当前状态和边界条件放在一起检查。",
    "最后一步要能自然翻译成返回值或结论。",
  ];
  const codeRanges = codeFocusRanges(topic.canonicalSolution.split("\n"));
  const codeBeats = [topic.oralPitch[0], topic.oralPitch[2] ?? topic.oralPitch[1]]
    .filter((line): line is string => Boolean(line))
    .slice(0, codeRanges.length);

  const hookCaption = compact(topic.hint, 52);
  const signalCaption = `看到「${topic.recognitionCues[0]}」和「${topic.recognitionCues[1]}」，先考虑${pattern}。`;
  const ideaOne = `先把问题改写成可以复用的状态，而不是枚举所有可能。`;
  const ideaTwo = `核心动作是：${compact(topic.approachTitle, 34)}`;
  const recap = `记住，${pattern}的关键是：${compact(topic.approachTitle, 30)} 时间${topic.timeComplexity}，空间${topic.spaceComplexity}。`;

  return {
    topicId: topic.id,
    title: topic.title,
    pattern,
    difficulty: topic.difficulty,
    timeComplexity: topic.timeComplexity,
    spaceComplexity: topic.spaceComplexity,
    scenes: [
      {
        id: "hook",
        phase: "先看目标",
        title: topic.title,
        subtitle: `${pattern} · 先用自己的话讲清输入、输出与瓶颈`,
        visual: blueprint.visual,
        beats: [
          {
            spoken: hookCaption,
            caption: hookCaption,
            emphasis: [topic.pattern, topic.recognitionCues[0] ?? pattern],
            visualStep: 0,
            aside: "如果只能用一句话解释，这道题在问什么？",
          },
          {
            spoken: `识别到${topic.recognitionCues.slice(0, 2).join("、")}时，先考虑${pattern}。`,
            caption: signalCaption,
            emphasis: [pattern, topic.recognitionCues[0]],
            visualStep: 1,
            aside: "识别信号比背下答案更容易迁移到新题。",
          },
        ],
      },
      {
        id: "idea",
        phase: "建立模型",
        title: "只盯住一个核心不变量",
        subtitle: "先决定维护什么状态，再讨论代码怎么写",
        visual: {
          kind: "concept",
          items: [
            {
              label: "01 · 信号",
              title: topic.recognitionCues[0] ?? "题目结构",
              detail: topic.recognitionCues.slice(1, 3).join(" · "),
            },
            {
              label: "02 · 模型",
              title: pattern,
              detail: compact(topic.approachSteps[0], 42),
            },
            {
              label: "03 · 迁移",
              title: compact(topic.approachTitle, 22),
              detail: `${topic.timeComplexity} · ${topic.spaceComplexity}`,
            },
          ],
        },
        beats: [
          {
            spoken: ideaOne,
            caption: ideaOne,
            emphasis: ["状态"],
            visualStep: 0,
            aside: topic.recognitionCues.slice(0, 3).join(" · "),
          },
          {
            spoken: ideaTwo,
            caption: ideaTwo,
            emphasis: [pattern],
            visualStep: 1,
            aside: "把不变量写清楚，代码只是它的机械翻译。",
          },
        ],
      },
      {
        id: "trace",
        phase: "跟着状态走",
        title: "让每一次变化都看得见",
        subtitle: "只观察核心变量，不同时追踪整份代码",
        visual: blueprint.visual,
        beats: [
          ...topic.approachSteps.slice(0, 3).map((step, index) => {
            const caption = compact(step, 56);
            return {
              spoken: caption,
              caption,
              emphasis: [topic.approachTitle, pattern].filter(Boolean),
              visualStep: index,
              aside: traceNotes[index],
            };
          }),
          {
            spoken: blueprint.outcome,
            caption: compact(blueprint.outcome, 58),
            emphasis: [topic.timeComplexity, topic.spaceComplexity],
            visualStep: blueprint.visual.states.length - 1,
            aside: "结果、时间与空间要能一起说清。",
          },
        ],
      },
      {
        id: "code",
        phase: "映射到代码",
        title: "图形变化怎样落到代码行",
        subtitle: "只高亮正在执行的半段，不在同一屏讲完所有细节",
        visual: {
          kind: "code",
          lines: topic.canonicalSolution.split("\n"),
          focusRanges: codeRanges,
          caption: "先说出变量代表什么，再指出循环与更新。",
        },
        beats: codeBeats.map((line, index) => {
          const caption = compact(line, 60);
          return {
            spoken: caption,
            caption,
            emphasis: [topic.timeComplexity, topic.spaceComplexity, pattern],
            visualStep: index,
            aside: index === 0 ? "先把状态映射到变量。" : "最后说明更新顺序与复杂度。",
          };
        }),
      },
      {
        id: "guards",
        phase: "写前防线",
        title: "最容易丢分的两个地方",
        subtitle: "边界不是补丁，而是解法的一部分",
        visual: {
          kind: "checklist",
          items: topic.pitfalls.slice(0, 2),
        },
        beats: topic.pitfalls.slice(0, 2).map((pitfall, index) => {
          const caption = compact(`注意：${pitfall}`, 58);
          return {
            spoken: caption,
            caption,
            emphasis: ["注意"],
            visualStep: index,
            aside: "写代码前先预判一个会出错的反例。",
          };
        }),
      },
      {
        id: "recap",
        phase: "30 秒复盘",
        title: "带走一个可复述的结论",
        subtitle: "识别信号 → 不变量 → 动作 → 复杂度",
        visual: {
          kind: "recap",
          items: [
            { label: "识别", value: topic.recognitionCues[0] ?? pattern, tone: "mint" },
            { label: "核心动作", value: compact(topic.approachTitle, 24), tone: "blue" },
            {
              label: "复杂度",
              value: `${topic.timeComplexity} / ${topic.spaceComplexity}`,
              tone: "amber",
            },
          ],
        },
        beats: [
          {
            spoken: recap,
            caption: recap,
            emphasis: [pattern, topic.timeComplexity, topic.spaceComplexity],
            visualStep: 0,
            aside: "能在 30 秒内复述，才算真正掌握。",
          },
        ],
      },
    ],
  };
}
