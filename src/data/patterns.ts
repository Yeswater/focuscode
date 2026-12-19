export type PatternGuide = {
  id: string;
  order: number;
  name: string;
  english: string;
  monogram: string;
  accent: string;
  soft: string;
  summary: string;
  signals: string[];
  steps: string[];
  template: string;
  complexity: string;
  pitfalls: string[];
  topicIds: string[];
};

export const patterns: PatternGuide[] = [
  {
    id: "hash",
    order: 1,
    name: "哈希表",
    english: "Hash Map / Set",
    monogram: "H",
    accent: "#16705a",
    soft: "#e5f4ee",
    summary: "把“回头找另一个数”变成 O(1) 查询，核心是记录已经见过的信息。",
    signals: ["两数之和 / 配对", "统计出现次数", "判断重复或只出现一次", "需要同时记住值和下标"],
    steps: ["确认要查询的 key 是什么", "在遍历当前元素时查询历史记录", "先查再写，避免同一元素被重复使用"],
    template: `const seen = new Map();

for (let i = 0; i < nums.length; i++) {
  const need = target - nums[i];
  if (seen.has(need)) return [seen.get(need), i];
  seen.set(nums[i], i);
}`,
    complexity: "时间 O(n)，空间 O(n)",
    pitfalls: ["先 set 再查会把当前元素和自己配对", "重复值需要保留哪一个下标要想清楚", "计数题要区分 Map 与 Set"],
    topicIds: ["two-sum"],
  },
  {
    id: "two-pointers",
    order: 2,
    name: "双指针",
    english: "Two Pointers",
    monogram: "↔",
    accent: "#2563a8",
    soft: "#e7f0fb",
    summary: "用两个位置把 O(n²) 枚举压缩成 O(n)，关键是每一步都能排除一个候选。",
    signals: ["有序数组", "从两端逼近目标", "原地删除 / 去重", "回文或反转"],
    steps: ["明确左右指针分别代表什么", "写出当前状态要做的判断", "证明每次移动一定排除了不可能答案"],
    template: `let left = 0;
let right = nums.length - 1;

while (left < right) {
  const sum = nums[left] + nums[right];
  if (sum === target) return [left, right];
  if (sum < target) left++;
  else right--;
}`,
    complexity: "时间 O(n)，额外空间 O(1)",
    pitfalls: ["无序数组不能直接套对撞双指针", "相等后左右都要移动，否则死循环", "快慢指针要解释 slow 指向哪里"],
    topicIds: ["merge-intervals"],
  },
  {
    id: "sliding-window",
    order: 3,
    name: "滑动窗口",
    english: "Sliding Window",
    monogram: "▣",
    accent: "#7552b8",
    soft: "#efe9fa",
    summary: "连续子数组或子串问题，让右边界扩张、左边界收缩，窗口内只维护必要状态。",
    signals: ["最长 / 最短连续子串", "满足某条件的连续区间", "固定长度窗口", "字符频率约束"],
    steps: ["右指针加入当前元素", "窗口不合法时持续移动左指针", "每次恢复合法后更新答案"],
    template: `const count = new Map();
let left = 0;
let best = 0;

for (let right = 0; right < s.length; right++) {
  count.set(s[right], (count.get(s[right]) || 0) + 1);
  while (count.get(s[right]) > 1) {
    count.set(s[left], count.get(s[left]) - 1);
    left++;
  }
  best = Math.max(best, right - left + 1);
}`,
    complexity: "左右指针都不回退，时间 O(n)，空间取决于字符集",
    pitfalls: ["求最短窗口时要在 while 内更新答案", "收缩时要完整撤销左端状态", "窗口长度是 right - left + 1"],
    topicIds: ["longest-substring"],
  },
  {
    id: "stack",
    order: 4,
    name: "栈",
    english: "Stack / Monotonic Stack",
    monogram: "S",
    accent: "#b25d28",
    soft: "#faeee6",
    summary: "只关心“最近且尚未处理”的元素时，用后进先出保持顺序。",
    signals: ["括号匹配", "嵌套结构", "下一个更大 / 更小元素", "表达式求值"],
    steps: ["想清楚栈里存值还是下标", "写出入栈条件", "想全出栈条件与遍历结束后的收尾"],
    template: `const pairs = { ")": "(", "]": "[", "}": "{" };
const stack = [];

for (const ch of s) {
  if (ch in pairs) {
    if (stack.pop() !== pairs[ch]) return false;
  } else {
    stack.push(ch);
  }
}
return stack.length === 0;`,
    complexity: "每个元素最多进出栈一次，时间 O(n)，空间 O(n)",
    pitfalls: ["栈为空时仍调用 pop", "遍历结束忘记检查剩余元素", "单调栈通常存下标而不是值"],
    topicIds: ["valid-parentheses"],
  },
  {
    id: "binary-search",
    order: 5,
    name: "二分查找",
    english: "Binary Search",
    monogram: "⌁",
    accent: "#137b83",
    soft: "#e3f4f4",
    summary: "在单调答案空间里，每次排除一半。难点不是 mid，而是边界和循环不变量。",
    signals: ["有序数组查找", "第一个 / 最后一个满足条件", "答案具有单调性", "O(log n) 要求"],
    steps: ["定义搜索区间是闭区间还是左闭右开", "根据条件保留一定包含答案的一半", "循环结束后检查插入位置"],
    template: `let left = 0;
let right = nums.length - 1;

while (left <= right) {
  const mid = left + Math.floor((right - left) / 2);
  if (nums[mid] === target) return mid;
  if (nums[mid] < target) left = mid + 1;
  else right = mid - 1;
}
return -1;`,
    complexity: "时间 O(log n)，额外空间 O(1)",
    pitfalls: ["区间写成左闭右开后，right 初值与更新要配套", "普通 mid 在小数组中不会溢出，大数场景写 left + (right-left)/2", "有重复元素时普通二分不保证第一个位置"],
    topicIds: ["binary-search"],
  },
  {
    id: "bfs",
    order: 6,
    name: "广度优先搜索",
    english: "Breadth-first Search",
    monogram: "B",
    accent: "#0e7490",
    soft: "#e4f3f7",
    summary: "按距离一层层扩展，第一次到达目标时就是最少步数。",
    signals: ["无权图最短路径", "按层输出", "最少操作次数", "多源同时扩散"],
    steps: ["把起点放入队列并标记访问", "记录当前层长度后批量处理", "把合法邻居入队，入队即判重"],
    template: `const queue = [root];
let head = 0;

while (head < queue.length) {
  const levelSize = queue.length - head;
  for (let i = 0; i < levelSize; i++) {
    const node = queue[head++];
    // 处理当前节点，并把下一层节点加入 queue
  }
}`,
    complexity: "每个节点访问一次，时间 O(V+E)，空间 O(V)",
    pitfalls: ["用 shift 会反复搬移数组，改用 head 下标", "一定要先标记再入队，避免重复访问", "树不需要 visited，图通常需要"],
    topicIds: ["binary-tree-level-order"],
  },
  {
    id: "backtracking",
    order: 7,
    name: "回溯",
    english: "Backtracking / DFS",
    monogram: "↳",
    accent: "#a23b67",
    soft: "#f8e8ef",
    summary: "把决策过程画成一棵树：做选择、递归、撤销选择。剪枝决定是否超时。",
    signals: ["全部排列 / 组合 / 子集", "棋盘或路径搜索", "需要枚举所有可行解", "题目要求返回方案列表"],
    steps: ["定义递归参数和 path 含义", "确定收集答案的时机", "遍历候选，跳过不合法选择，递归后撤销"],
    template: `function dfs(path, used) {
  if (path.length === nums.length) {
    result.push([...path]);
    return;
  }
  for (let i = 0; i < nums.length; i++) {
    if (used[i]) continue;
    used[i] = true;
    path.push(nums[i]);
    dfs(path, used);
    path.pop();
    used[i] = false;
  }
}`,
    complexity: "排列 O(n·n!)，空间 O(n) 递归栈（不计答案）",
    pitfalls: ["答案要 push([...path])，不能 push(path)", "撤销选择必须和做出选择对称", "组合题用 start 去重，排列题用 used"],
    topicIds: ["permutations"],
  },
  {
    id: "dp",
    order: 8,
    name: "动态规划",
    english: "Dynamic Programming",
    monogram: "D",
    accent: "#5b5fc7",
    soft: "#e9e9fb",
    summary: "定义状态、写对转移、决定遍历顺序。若只依赖上一状态，就能压缩空间。",
    signals: ["最大 / 最小 / 方案数", "大问题由同类子问题组成", "选择之间相互影响", "连续子数组的结尾状态"],
    steps: ["用一句话定义 dp[i]", "写出最后一步如何从前面的状态转移", "确定初始值、遍历顺序和最终答案"],
    template: `let current = nums[0];
let best = nums[0];

for (let i = 1; i < nums.length; i++) {
  current = Math.max(nums[i], current + nums[i]);
  best = Math.max(best, current);
}`,
    complexity: "一维状态通常 O(n²) 优化到 O(n)，滚动变量可降空间",
    pitfalls: ["dp[i] 的含义必须包含“以 i 结尾”等限制", "初始化不能随便设 0，负数题尤其危险", "空间压缩后要保留被覆盖的旧值"],
    topicIds: ["maximum-subarray"],
  },
  {
    id: "greedy",
    order: 9,
    name: "贪心",
    english: "Greedy",
    monogram: "G",
    accent: "#9a6b12",
    soft: "#f9f0dc",
    summary: "每一步都取局部最优，前提是能说清这个选择不会破坏全局最优。",
    signals: ["区间调度", "最少操作 / 最少数量", "当前选择不影响后续可行性", "排序后做决策"],
    steps: ["找到可交换的排序维度", "提出局部最优选择", "用交换论证说明为什么不选它不会更好"],
    template: `intervals.sort((a, b) => a[0] - b[0]);
const result = [];

for (const [start, end] of intervals) {
  const last = result[result.length - 1];
  if (!last || start > last[1]) result.push([start, end]);
  else last[1] = Math.max(last[1], end);
}`,
    complexity: "主要成本是排序，时间 O(n log n)，空间 O(n)",
    pitfalls: ["贪心不是“感觉对”，面试要给出局部最优理由", "先排序再合并时，区间端点相等通常也要合并", "区间必须按起点排序，不能依赖输入顺序"],
    topicIds: ["merge-intervals"],
  },
  {
    id: "heap",
    order: 10,
    name: "堆 / Top K",
    english: "Heap / Top K",
    monogram: "K",
    accent: "#bd4a35",
    soft: "#f9e8e4",
    summary: "只关心最大或最小的 K 个元素时，保留大小为 K 的堆，而不是全部排序。",
    signals: ["第 K 大 / 前 K 个高频", "数据流中位数", "合并 K 个有序序列", "O(n log k) 可接受"],
    steps: ["确定堆中保留哪 K 个候选", "选择大顶堆或小顶堆", "超过容量时淘汰最不可能入选的元素"],
    template: `// JavaScript 没有内置堆。面试中若排序足够：
const sorted = [...values].sort((a, b) => b - a);
return sorted[k - 1];

// 追求最优时：维护大小为 k 的小顶堆，时间 O(n log k)。`,
    complexity: "小顶堆 O(n log k)，排序 O(n log n)，空间 O(n)",
    pitfalls: ["第 K 大对应小顶堆，方向很容易写反", "输入会变化时，先复制再排序", "手写堆必须实现 push / pop / peek 三个操作"],
    topicIds: ["kth-largest"],
  },
  {
    id: "linked-list",
    order: 11,
    name: "链表指针",
    english: "Linked List",
    monogram: "→",
    accent: "#3f6f52",
    soft: "#e8f1ea",
    summary: "画图确认 prev、cur、next 三个指针，先保存后修改，永远不要丢链。",
    signals: ["反转 / 重排链表", "找中点或环", "删除第 N 个节点", "合并有序链表"],
    steps: ["画出节点和指针指向", "创建 dummy 或 prev 哨兵", "修改 next 之前先保存下一个节点"],
    template: `let prev = null;
let current = head;

while (current) {
  const next = current.next;
  current.next = prev;
  prev = current;
  current = next;
}
return prev;`,
    complexity: "时间 O(n)，额外空间 O(1)",
    pitfalls: ["先改 current.next 会丢失后面整条链", "空链表与单节点要靠循环自然处理", "插入或删除时 dummy.next 才是新头"],
    topicIds: ["reverse-linked-list"],
  },
];

export function getPattern(id: string) {
  return patterns.find((pattern) => pattern.id === id);
}
