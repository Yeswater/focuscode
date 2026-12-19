import type { Topic } from "../types";

export const legacyTopics: Topic[] = [
  {
    id: "two-sum",
    title: "两数之和",
    difficulty: "Easy",
    platform: "LeetCode",
    tags: ["数组", "哈希表"],
    patternId: "hash",
    pattern: "哈希表",
    frequency: "极高",
    timeLimitMinutes: 15,
    prompt:
      "给定整数数组 nums 和目标值 target，请找出和为目标值的两个整数，并返回它们的数组下标。可以假设每种输入只会对应一个答案，且同一元素不能重复使用。",
    starterCode:
      "/**\n * @param {number[]} nums\n * @param {number} target\n * @return {number[]}\n */\nfunction twoSum(nums, target) {\n  // 先说出暴力解，再思考如何把“找另一个数”变成 O(1)。\n}",
    functionName: "twoSum",
    hint: "遍历到当前数时，用哈希表查询 target - nums[i] 是否已经出现过。",
    externalUrl: "https://leetcode.cn/problems/two-sum/",
    canonicalSolution:
      "function twoSum(nums, target) {\n  const seen = new Map();\n  for (let i = 0; i < nums.length; i++) {\n    const need = target - nums[i];\n    if (seen.has(need)) return [seen.get(need), i];\n    seen.set(nums[i], i);\n  }\n  return [];\n}",
    explanation:
      "### 一句话思路\n不要每到一个数就回头扫描，让哈希表记住“我还在等谁”。\n\n### 步骤\n1. 遍历当前数字 num。\n2. 查询之前是否出现过 target - num。\n3. 没出现就把 num 和下标存入哈希表。\n\n### 复杂度\n时间 O(n)，空间 O(n)。",
    clarifyQuestions: ["数组是否有序？", "是否保证恰好有一个答案？", "同一个下标能否使用两次？"],
    recognitionCues: ["两数配对", "目标为固定和", "需要返回下标"],
    bruteForce: "枚举所有 i < j，判断 nums[i] + nums[j] === target，时间 O(n²)。",
    approachTitle: "一次遍历 + 延迟入表",
    approachSteps: [
      "把已经遍历过的数字及下标放进 Map。",
      "对当前数字 num，查询 target - num 是否在 Map 中。",
      "若存在直接返回两个下标；否则记录当前数字，继续向右。",
    ],
    timeComplexity: "O(n)",
    spaceComplexity: "O(n)",
    oralPitch: [
      "暴力枚举是 O(n²)，主要浪费在每个数都回头找配对。",
      "我维护一个“已经出现过”的哈希表，当前只需要找 target - num。",
      "先查询再写入，保证不会把当前元素和它自己配对。",
    ],
    pitfalls: ["先写入再查询会重复使用当前元素", "返回顺序应是较早下标在前", "数组中可能有重复值，Map 会保留最新下标但本题仍然正确"],
    followUps: [
      { question: "如果数组已经有序，能否不用哈希表？", answer: "可以。左右指针相向移动，和偏小就左指针右移、偏大就右指针左移，空间降为 O(1)。" },
      { question: "如果要求返回所有不重复数对？", answer: "先排序再固定一个数，用左右指针找剩余两数，并在移动时跳过重复值。" },
    ],
  },
  {
    id: "longest-substring",
    title: "无重复字符的最长子串",
    difficulty: "Medium",
    platform: "LeetCode",
    tags: ["字符串", "哈希表", "滑动窗口"],
    patternId: "sliding-window",
    pattern: "滑动窗口",
    frequency: "极高",
    timeLimitMinutes: 25,
    prompt:
      "给定一个字符串 s，请找出其中不含重复字符的最长子串的长度。子串必须连续。",
    starterCode:
      "/**\n * @param {string} s\n * @return {number}\n */\nfunction lengthOfLongestSubstring(s) {\n  // 窗口内应该始终保持“无重复”。\n}",
    functionName: "lengthOfLongestSubstring",
    hint: "右指针不断扩张；一旦当前字符重复，就把左指针移到重复字符上次出现的后一位。",
    externalUrl: "https://leetcode.cn/problems/longest-substring-without-repeating-characters/",
    canonicalSolution:
      "function lengthOfLongestSubstring(s) {\n  const lastIndex = new Map();\n  let left = 0;\n  let best = 0;\n  for (let right = 0; right < s.length; right++) {\n    const ch = s[right];\n    if (lastIndex.has(ch)) {\n      left = Math.max(left, lastIndex.get(ch) + 1);\n    }\n    lastIndex.set(ch, right);\n    best = Math.max(best, right - left + 1);\n  }\n  return best;\n}",
    explanation:
      "### 一句话思路\n右指针负责扩张窗口，左指针只负责把重复字符赶出去，答案就是窗口的最大宽度。\n\n### 步骤\n1. 记录每个字符最近出现的位置。\n2. 遇到重复时，left 跳到上次位置 + 1。\n3. 更新字符位置和当前最大长度。\n\n### 复杂度\n时间 O(n)，空间 O(字符集大小)。",
    clarifyQuestions: ["字符串是否只包含 ASCII 字符？", "空串应返回什么？", "题目求的是子串还是子序列？"],
    recognitionCues: ["最长连续子串", "窗口内不能有重复", "条件是单调的"],
    bruteForce: "枚举所有起点和终点，对每个子串重新检查是否重复，时间 O(n³) 或 O(n²)。",
    approachTitle: "可变长度滑动窗口",
    approachSteps: [
      "用 Map 保存每个字符最后一次出现的位置。",
      "右指针每次读入新字符；若它在当前窗口内出现过，left 跳到上次位置的后一位。",
      "用 right - left + 1 更新最长长度。",
    ],
    timeComplexity: "O(n)",
    spaceComplexity: "O(k)，k 为字符集大小",
    oralPitch: [
      "所有字符都在一个连续窗口里，而且右移时条件只会变差，所以适合滑动窗口。",
      "我不需要一格一格移动左指针，直接记住字符上次出现的位置，left 跳到它后面。",
      "每个位置只被右指针访问一次，所以时间是线性的。",
    ],
    pitfalls: ["left 只能向右，必须取 max(left, last + 1)", "窗口长度是 right - left + 1", "最长答案在每次移动后更新，不是只在遇到重复时更新"],
    followUps: [
      { question: "如果窗口最多允许 k 个不同字符？", answer: "把 lastIndex 换成频率表，当频率表大小超过 k 时移动左指针并同步减少计数。" },
      { question: "如果求最长不重复子序列？", answer: "子序列不要求连续，问题会变成统计出现过的不同字符数量，不再是滑动窗口。" },
    ],
  },
  {
    id: "valid-parentheses",
    title: "有效的括号",
    difficulty: "Easy",
    platform: "LeetCode",
    tags: ["字符串", "栈"],
    patternId: "stack",
    pattern: "栈",
    frequency: "极高",
    timeLimitMinutes: 15,
    prompt:
      "给定一个只包括 '('、')'、'{'、'}'、'['、']' 的字符串 s，判断字符串是否有效。左括号必须用相同类型的右括号闭合，并且按正确顺序闭合。",
    starterCode:
      "/**\n * @param {string} s\n * @return {boolean}\n */\nfunction isValid(s) {\n  // 最近出现的左括号，最应该先被匹配。\n}",
    functionName: "isValid",
    hint: "遇到左括号入栈，遇到右括号检查栈顶；遍历结束后栈必须为空。",
    externalUrl: "https://leetcode.cn/problems/valid-parentheses/",
    canonicalSolution:
      "function isValid(s) {\n  const pairs = { ')': '(', ']': '[', '}': '{' };\n  const stack = [];\n  for (const ch of s) {\n    if (ch in pairs) {\n      if (stack.pop() !== pairs[ch]) return false;\n    } else {\n      stack.push(ch);\n    }\n  }\n  return stack.length === 0;\n}",
    explanation:
      "### 一句话思路\n最近出现的左括号最着急匹配，这正是栈的后进先出。\n\n### 易错点\n- 栈为空时遇到右括号。\n- 括号类型不匹配。\n- 遍历结束栈里还有剩余。\n\n### 复杂度\n时间 O(n)，空间 O(n)。",
    clarifyQuestions: ["是否只包含三种括号？", "空字符串是否视为有效？", "字符之间会有空格吗？"],
    recognitionCues: ["左右符号配对", "嵌套与先后顺序", "最近未匹配项"],
    bruteForce: "反复删除相邻的合法括号对，直到无法删除，再判断是否为空；时间复杂度可达 O(n²)。",
    approachTitle: "栈顶匹配",
    approachSteps: [
      "左括号直接入栈。",
      "右括号必须与栈顶的类型一致；不一致或栈空立即返回 false。",
      "扫描结束后，栈为空才说明没有未闭合的括号。",
    ],
    timeComplexity: "O(n)",
    spaceComplexity: "O(n)",
    oralPitch: [
      "嵌套关系决定了后出现的左括号必须先闭合，所以用栈。",
      "左括号入栈，右括号与栈顶配对；栈空、类型不匹配或最后有剩余都失败。",
      "每个字符只处理一次，时间 O(n)，最坏空间 O(n)。",
    ],
    pitfalls: ["栈空时仍调用 pop，需要检查返回值", "左括号类型也要判断，不能把任意左括号都入栈", "最后忘记检查 stack.length === 0"],
    followUps: [
      { question: "如果字符串里还有普通字符？", answer: "普通字符直接忽略，只处理括号，逻辑不变。" },
      { question: "如果要求返回最少添加多少个括号使其有效？", answer: "遍历时记录未匹配的右括号和剩余左括号，两者之和就是最少添加数；也可用栈或计数法。" },
    ],
  },
  {
    id: "binary-search",
    title: "二分查找",
    difficulty: "Easy",
    platform: "LeetCode",
    tags: ["数组", "二分查找"],
    patternId: "binary-search",
    pattern: "二分查找",
    frequency: "极高",
    timeLimitMinutes: 15,
    prompt:
      "给定一个升序排列且元素不重复的整数数组 nums 和目标值 target。如果 target 存在则返回它的下标，否则返回 -1。请写出 O(log n) 的算法。",
    starterCode:
      "/**\n * @param {number[]} nums\n * @param {number} target\n * @return {number}\n */\nfunction search(nums, target) {\n  // 先说明左右边界分别代表什么。\n}",
    functionName: "search",
    hint: "用闭区间 [left, right] 搜索，比较 mid 后排除一定不包含答案的一半。",
    externalUrl: "https://leetcode.cn/problems/binary-search/",
    canonicalSolution:
      "function search(nums, target) {\n  let left = 0;\n  let right = nums.length - 1;\n  while (left <= right) {\n    const mid = left + Math.floor((right - left) / 2);\n    if (nums[mid] === target) return mid;\n    if (nums[mid] < target) left = mid + 1;\n    else right = mid - 1;\n  }\n  return -1;\n}",
    explanation:
      "### 一句话思路\n用闭区间保存“答案可能存在的位置”，每次比较中点后排除一半。\n\n### 边界\n- 循环条件：left <= right。\n- 左半被排除：left = mid + 1。\n- 右半被排除：right = mid - 1。\n\n### 复杂度\n时间 O(log n)，空间 O(1)。",
    clarifyQuestions: ["数组是否保证升序？", "是否允许重复元素？", "找不到时返回 -1 还是插入位置？"],
    recognitionCues: ["有序数组", "查找固定值", "要求对数复杂度", "第一个满足条件的位置"],
    bruteForce: "从头遍历，遇到 target 返回下标，时间 O(n)。",
    approachTitle: "闭区间二分",
    approachSteps: [
      "初始化 left = 0，right = n - 1，区间 [left, right] 内寻找答案。",
      "计算 mid；相等则返回，偏小则排除 [left, mid]，偏大则排除 [mid, right]。",
      "区间为空仍未找到，返回 -1。",
    ],
    timeComplexity: "O(log n)",
    spaceComplexity: "O(1)",
    oralPitch: [
      "数组有序，并且比较一次就能排除一半候选，所以可以二分。",
      "我使用闭区间，循环条件是 left <= right；每次排除中点后，left 或 right 都向中间收紧。",
      "每轮区间减半，时间 O(log n)，只用了常数个变量。",
    ],
    pitfalls: ["left <= right 与 right = mid - 1 必须配套", "mid 计算不要用 (left + right) / 2 后直接当整数", "重复元素的二分要找边界，不能用找到一个就返回的模板"],
    followUps: [
      { question: "数组有重复元素，如何找第一个 target？", answer: "命中时不要立即返回，记录答案并继续搜索左侧：right = mid - 1。最后一个则继续搜索右侧。" },
      { question: "如果找不到时返回插入位置？", answer: "统一使用 lower_bound 模板，返回第一个 >= target 的 left；循环结束时 left 就是插入位置。" },
    ],
  },
  {
    id: "maximum-subarray",
    title: "最大子数组和",
    difficulty: "Medium",
    platform: "LeetCode",
    tags: ["数组", "动态规划"],
    patternId: "dp",
    pattern: "动态规划",
    frequency: "极高",
    timeLimitMinutes: 20,
    prompt:
      "给定一个整数数组 nums，请找出一个具有最大和的连续子数组（至少包含一个元素），返回其最大和。",
    starterCode:
      "/**\n * @param {number[]} nums\n * @return {number}\n */\nfunction maxSubArray(nums) {\n  // dp[i] 应该表示“必须以 nums[i] 结尾”的最大和。\n}",
    functionName: "maxSubArray",
    hint: "延续前面的累计和只有在它大于 0 时才有意义，否则从当前数字重新开始。",
    externalUrl: "https://leetcode.cn/problems/maximum-subarray/",
    canonicalSolution:
      "function maxSubArray(nums) {\n  let current = nums[0];\n  let best = nums[0];\n  for (let i = 1; i < nums.length; i++) {\n    current = Math.max(nums[i], current + nums[i]);\n    best = Math.max(best, current);\n  }\n  return best;\n}",
    explanation:
      "### 状态定义\n`current` 表示以当前元素结尾的最大子数组和。\n\n### 转移\n前面的累计和如果小于 0，只会拖累当前数字，所以重新开一段。\n\n### 复杂度\n时间 O(n)，空间 O(1)。",
    clarifyQuestions: ["数组是否一定非空？", "元素可以是负数吗？", "子数组必须连续吗？"],
    recognitionCues: ["连续子数组", "求和的最大值", "有正有负", "当前状态只依赖前一个状态"],
    bruteForce: "枚举所有左右端点并累加区间和，时间 O(n²)。",
    approachTitle: "结尾状态 + 滚动变量",
    approachSteps: [
      "定义 dp[i] 为必须以 nums[i] 结尾的最大子数组和。",
      "dp[i] = max(nums[i], dp[i - 1] + nums[i])，前者代表重新开始。",
      "所有 dp[i] 的最大值就是答案；只保留前一个状态即可 O(1) 空间。",
    ],
    timeComplexity: "O(n)",
    spaceComplexity: "O(1)",
    oralPitch: [
      "连续子数组且只看最大和，可以定义以 i 结尾的状态。",
      "如果前一状态小于 0，它对当前只有负贡献，所以直接丢弃；否则拼上当前元素。",
      "每个位置更新一次，并用 best 记录所有结尾中的最大值。",
    ],
    pitfalls: ["best 必须初始化为 nums[0]，不能设为 0 或 -Infinity 后忘记更新", "dp 状态强调“以 i 结尾”", "数组可能只有一个元素"],
    followUps: [
      { question: "如果还要返回子数组的左右下标？", answer: "在重新开始时记录 start，在更新 best 时记录 start 和当前 i。注意只在 best 被刷新时更新答案区间。" },
      { question: "如果允许空子数组？", answer: "最大和至少为 0，可在最后一次 return 时取 Math.max(best, 0)。" },
    ],
  },
  {
    id: "merge-intervals",
    title: "合并区间",
    difficulty: "Medium",
    platform: "LeetCode",
    tags: ["数组", "排序", "区间"],
    patternId: "greedy",
    pattern: "排序 / 贪心",
    frequency: "很高",
    timeLimitMinutes: 25,
    prompt:
      "给定一组区间 intervals，其中 intervals[i] = [start, end]。请合并所有重叠的区间，并返回互不重叠、按起点升序排列的结果。",
    starterCode:
      "/**\n * @param {number[][]} intervals\n * @return {number[][]}\n */\nfunction merge(intervals) {\n  // 先按起点排序，再决定当前区间是“并入”还是“另起一段”。\n}",
    functionName: "merge",
    hint: "按起点排序后，只需比较当前区间起点与结果中最后一个区间的终点。",
    externalUrl: "https://leetcode.cn/problems/merge-intervals/",
    canonicalSolution:
      "function merge(intervals) {\n  if (!intervals.length) return [];\n  const sorted = [...intervals].sort((a, b) => a[0] - b[0]);\n  const merged = [[...sorted[0]]];\n  for (let i = 1; i < sorted.length; i++) {\n    const [start, end] = sorted[i];\n    const last = merged[merged.length - 1];\n    if (start <= last[1]) last[1] = Math.max(last[1], end);\n    else merged.push([start, end]);\n  }\n  return merged;\n}",
    explanation:
      "### 一句话思路\n按起点排好序后，当前区间要么与最后一段重叠，要么一定从新的一段开始。\n\n### 步骤\n1. 复制并按 start 排序。\n2. 遍历时与结果末尾比较。\n3. 重叠就扩展右端点，不重叠就加入新数组。\n\n### 复杂度\n时间 O(n log n)，空间 O(n)。",
    clarifyQuestions: ["区间是否闭区间？端点相等是否算重叠？", "输入是否已经排好序？", "是否允许修改原数组？"],
    recognitionCues: ["区间重叠", "按起点排序后贪心", "需要合并成一维覆盖范围"],
    bruteForce: "反复两两检查并合并，直到没有重叠，可能需要多轮 O(n²)。",
    approachTitle: "先排序，再线性扫描",
    approachSteps: [
      "把区间按起点升序排列。",
      "维护结果数组，每次只和最后一个已合并区间比较。",
      "若 start <= lastEnd 就取更大的终点；否则当前区间不可能再和前文重叠，另起一段。",
    ],
    timeComplexity: "O(n log n)",
    spaceComplexity: "O(n)",
    oralPitch: [
      "重叠关系在未排序时很乱，先按起点排序。",
      "排序后，新来的区间只可能和结果最后一个区间相连，因为它的起点已经不小于前面的起点。",
      "重叠就扩展右端点，不重叠就另起一段；总时间由排序决定。",
    ],
    pitfalls: ["start === lastEnd 也要合并，条件应写 <=", "扩展到 last[1] 时取 max，不能直接覆盖", "不要原地修改调用方传入的内部区间数组"],
    followUps: [
      { question: "如果区间已经有序，复杂度是多少？", answer: "省去排序后只需一次线性扫描，时间 O(n)，结果空间 O(n)。" },
      { question: "如果要插入一个新区间并合并？", answer: "按起点线性扫描，新区间之前直接加入，与新区间重叠的不断扩展左右端点，之后的原样加入。" },
    ],
  },
  {
    id: "binary-tree-level-order",
    title: "二叉树的层序遍历",
    difficulty: "Medium",
    platform: "牛客网",
    tags: ["树", "广度优先搜索", "队列"],
    patternId: "bfs",
    pattern: "广度优先搜索",
    frequency: "极高",
    timeLimitMinutes: 20,
    prompt:
      "给定二叉树根节点 root，返回其节点值的层序遍历。即逐层地从左到右访问所有节点，每一层作为一个数组返回。",
    starterCode:
      "class TreeNode {\n  constructor(val, left = null, right = null) {\n    this.val = val;\n    this.left = left;\n    this.right = right;\n  }\n}\n\nfunction levelOrder(root) {\n  // 队列长度就是当前这一层还有多少个节点。\n}",
    functionName: "levelOrder",
    hint: "每轮循环先固定当前队列长度，只处理这一层的节点，并把孩子放到下一层。",
    externalUrl: "https://www.nowcoder.com/questionTerminal/04e556cae90e40f9a69ba2ee56a08d9c",
    canonicalSolution:
      "function levelOrder(root) {\n  if (!root) return [];\n  const queue = [root];\n  let head = 0;\n  const result = [];\n  while (head < queue.length) {\n    const size = queue.length - head;\n    const level = [];\n    for (let i = 0; i < size; i++) {\n      const node = queue[head++];\n      level.push(node.val);\n      if (node.left) queue.push(node.left);\n      if (node.right) queue.push(node.right);\n    }\n    result.push(level);\n  }\n  return result;\n}",
    explanation:
      "### 核心动作\nBFS 队列保存待处理节点。每层开始前固定队列长度，保证新加入的孩子不会混进当前层。\n\n### 复杂度\n时间 O(n)，空间 O(w)，w 是树的最大宽度。",
    clarifyQuestions: ["空树应返回空数组吗？", "每层一定从左到右吗？", "节点值是否都在整数范围内？"],
    recognitionCues: ["按层 / 逐层", "最短距离", "树或无权图", "需要当前层批量处理"],
    bruteForce: "为每一层单独做一次深度优先遍历，时间 O(n·h)。",
    approachTitle: "队列 + 当前层长度",
    approachSteps: [
      "根节点非空时入队。",
      "每轮先记录 size，只弹出 size 个节点组成当前层。",
      "把当前层节点的左右孩子依次加入队尾，进入下一轮。",
    ],
    timeComplexity: "O(n)",
    spaceComplexity: "O(w)",
    oralPitch: [
      "层序遍历要求先访问离根更近的节点，所以使用队列做 BFS。",
      "关键是每层开始前保存队列长度，循环 size 次就只会处理当前层。",
      "每个节点入队出队一次；空间取决于最大层宽。",
    ],
    pitfalls: ["每层循环使用会变化的 queue.length 会导致层级错乱", "用 shift 出队是 O(n)，应使用 head 指针", "空树要立即返回空数组"],
    followUps: [
      { question: "如何改为自底向上的层序遍历？", answer: "正常做层序遍历，最后把 result.reverse()；或在每层结果前用 unshift，但这会多移动数组。" },
      { question: "如果要求锯齿形遍历？", answer: "记录层号，偶数层正序加入，奇数层最后 reverse 当前层；也可用双端队列交替头插。" },
    ],
  },
  {
    id: "permutations",
    title: "全排列",
    difficulty: "Medium",
    platform: "LeetCode",
    tags: ["数组", "回溯"],
    patternId: "backtracking",
    pattern: "回溯",
    frequency: "很高",
    timeLimitMinutes: 25,
    prompt:
      "给定一个不含重复数字的数组 nums，返回其所有可能的全排列。可以按任意顺序返回答案。",
    starterCode:
      "/**\n * @param {number[]} nums\n * @return {number[][]}\n */\nfunction permute(nums) {\n  // 每一步从还没用过的数字里选一个。\n}",
    functionName: "permute",
    hint: "路径记录已选数字，used 记录哪些下标用过；递归到长度 n 时复制一份答案。",
    externalUrl: "https://leetcode.cn/problems/permutations/",
    canonicalSolution:
      "function permute(nums) {\n  const result = [];\n  const path = [];\n  const used = new Array(nums.length).fill(false);\n  function dfs() {\n    if (path.length === nums.length) {\n      result.push([...path]);\n      return;\n    }\n    for (let i = 0; i < nums.length; i++) {\n      if (used[i]) continue;\n      used[i] = true;\n      path.push(nums[i]);\n      dfs();\n      path.pop();\n      used[i] = false;\n    }\n  }\n  dfs();\n  return result;\n}",
    explanation:
      "### 一句话思路\n把结果看成决策树：第 1 位有 n 种选择，第 2 位有 n-1 种，依次递归并撤销。\n\n### 复杂度\n叶节点 n! 个，每个答案复制 O(n)，时间 O(n·n!)，递归栈 O(n)。",
    clarifyQuestions: ["数组是否一定没有重复元素？", "空数组应返回 [[]] 吗？", "结果顺序是否任意？"],
    recognitionCues: ["所有排列 / 组合", "每一步从候选集合选择", "需要撤销选择"],
    bruteForce: "递归枚举每个位置所有尚未使用的元素，本质就是回溯；关键是剪掉 used 的分支。",
    approachTitle: "选择 - 递归 - 撤销",
    approachSteps: [
      "path 表示当前已经选好的前缀，used 标记下标是否已使用。",
      "遍历所有未使用的数字，放入 path 后递归。",
      "递归返回后弹出 path，并把 used 恢复为 false；path 长度等于 n 时保存副本。",
    ],
    timeComplexity: "O(n · n!)",
    spaceComplexity: "O(n)（不计返回答案）",
    oralPitch: [
      "全排列要枚举所有长度为 n 的选择序列，每个位置不能重复用同一个下标。",
      "回溯参数只需要 path 和 used；递归出口是选满 n 个。",
      "每次保存的是 path 的副本，返回上一层时撤销路径和 used。",
    ],
    pitfalls: ["result.push(path) 会保存同一个引用", "撤销 path.pop 与 used[i] = false 必须成对", "有重复元素时直接套模板会产生重复排列"],
    followUps: [
      { question: "数组有重复数字时如何去重？", answer: "先排序；同一层中遇到与前一个未使用数字相等且前一个也未使用的候选就跳过，或者使用下一层计数选择。" },
      { question: "如果只要第 k 个排列？", answer: "用阶乘数系统逐位确定，每次用 k 除以 (n-1)! 决定选第几个候选，时间 O(n²)。" },
    ],
  },
  {
    id: "kth-largest",
    title: "数组中的第 K 个最大元素",
    difficulty: "Medium",
    platform: "LeetCode",
    tags: ["数组", "堆", "Top K"],
    patternId: "heap",
    pattern: "堆 / Top K",
    frequency: "很高",
    timeLimitMinutes: 25,
    prompt:
      "给定整数数组 nums 和整数 k，请返回数组中第 k 个最大的元素。注意是排序后的第 k 个最大元素，不是第 k 个不同元素。",
    starterCode:
      "/**\n * @param {number[]} nums\n * @param {number} k\n * @return {number}\n */\nfunction findKthLargest(nums, k) {\n  // 先给出排序解，再讨论堆或快速选择。\n}",
    functionName: "findKthLargest",
    hint: "排序后返回 nums[k-1] 最直观；若要 O(n log k)，用大小为 k 的小顶堆保留目前最大的 k 个数。",
    externalUrl: "https://leetcode.cn/problems/kth-largest-element-in-an-array/",
    canonicalSolution:
      "function findKthLargest(nums, k) {\n  const sorted = [...nums].sort((a, b) => b - a);\n  return sorted[k - 1];\n}",
    explanation:
      "### 一句话思路\n只需要前 k 大，不必保留全部顺序。最直接的基线是降序排序；进一步可用大小为 k 的小顶堆或快速选择。\n\n### 复杂度\n排序 O(n log n)，堆 O(n log k)，快速选择平均 O(n)。",
    clarifyQuestions: ["k 是否始终合法？", "重复元素如何计数？", "是否允许修改原数组？"],
    recognitionCues: ["第 K 大 / 前 K 个", "只需部分有序", "数据流或海量数据"],
    bruteForce: "完整排序后取 nums[k - 1]，时间 O(n log n)，空间 O(n) 或 O(log n) 排序栈。",
    approachTitle: "排序基线 → 小顶堆优化",
    approachSteps: [
      "把数组复制后降序排列，返回下标 k - 1，保证不改输入。",
      "若 n 很大，维护大小为 k 的小顶堆：先放 k 个，后续元素比堆顶大就替换堆顶。",
      "扫描结束，堆顶就是第 k 大；时间降到 O(n log k)。",
    ],
    timeComplexity: "堆 O(n log k)；排序基线 O(n log n)",
    spaceComplexity: "堆 O(k)",
    oralPitch: [
      "最直接是排序，但题目只关心前 k 大，完整排序做了多余工作。",
      "我维护一个大小为 k 的小顶堆，堆里始终是当前见过最大的 k 个数，堆顶正好是其中最小的。",
      "遇到比堆顶更大的新数就替换；总复杂度 O(n log k)。",
    ],
    pitfalls: ["“第 k 大”对应小顶堆，不是大顶堆", "重复元素要按个数计入", "JavaScript 没有内置优先队列，面试时要预留手写堆时间"],
    followUps: [
      { question: "如何手写快速选择？", answer: "随机选 pivot 做三路划分，若第 k 大位于大于 pivot 的区间就递归那一侧，等于则返回；平均 O(n)，最坏 O(n²)。" },
      { question: "数据是持续到来的流，怎么求中位数？", answer: "用大顶堆保存较小一半、小顶堆保存较大一半，维持两堆大小差不超过 1，中位数由堆顶得到。" },
    ],
  },
  {
    id: "reverse-linked-list",
    title: "反转链表",
    difficulty: "Easy",
    platform: "LeetCode",
    tags: ["链表", "双指针"],
    patternId: "linked-list",
    pattern: "链表指针",
    frequency: "极高",
    timeLimitMinutes: 15,
    prompt:
      "给定单链表的头节点 head，请反转链表，并返回反转后的头节点。",
    starterCode:
      "/**\n * function ListNode(val, next) {\n *   this.val = val === undefined ? 0 : val;\n *   this.next = next === undefined ? null : next;\n * }\n * @param {ListNode} head\n * @return {ListNode}\n */\nfunction reverseList(head) {\n  // 先保存 next，再改指向。\n}",
    functionName: "reverseList",
    hint: "维护 prev 和 current，每轮先用 next 保存剩余链，再让 current.next 指向 prev。",
    externalUrl: "https://leetcode.cn/problems/reverse-linked-list/",
    canonicalSolution:
      "function reverseList(head) {\n  let prev = null;\n  let current = head;\n  while (current) {\n    const next = current.next;\n    current.next = prev;\n    prev = current;\n    current = next;\n  }\n  return prev;\n}",
    explanation:
      "### 一句话思路\n把每个节点的 next 从“指向后面”改为“指向前一个”，三个指针滚动前进。\n\n### 循环不变量\nprev 是已反转部分的头，current 是尚未处理部分的头。\n\n### 复杂度\n时间 O(n)，空间 O(1)。",
    clarifyQuestions: ["空链表应返回什么？", "是否允许修改原链表节点？", "单节点链表是否也要处理？"],
    recognitionCues: ["原地修改 next", "反转、重排或删除链表", "常数空间指针操作"],
    bruteForce: "把节点值依次压栈，再重新写回值；时间 O(n)，空间 O(n)，且没有真正改指针。",
    approachTitle: "三指针原地反转",
    approachSteps: [
      "prev 初始为 null，current 指向 head。",
      "先用 next 保存 current.next，防止修改后丢掉剩余链。",
      "让 current.next 指向 prev，再把 prev 和 current 各前进一步。",
    ],
    timeComplexity: "O(n)",
    spaceComplexity: "O(1)",
    oralPitch: [
      "反转的本质是把每个节点的指针反过来，画图时关注 prev、current、next 三个变量。",
      "我先保存 next，再把 current.next 指向 prev，否则后面节点会全部丢失。",
      "每个节点走一次，只用了三个指针，所以时间 O(n)、空间 O(1)。",
    ],
    pitfalls: ["没有先保存 next 就修改 current.next", "循环结束后返回 current（它是 null）而不是 prev", "空链表无需特判，循环自然跳过并返回 null"],
    followUps: [
      { question: "如何用递归反转？", answer: "先递归反转 head.next，得到新头；让 head.next.next = head，并把 head.next 置空，最后返回新头。时间 O(n)，递归栈 O(n)。" },
      { question: "如何反转区间 [left, right]？", answer: "使用 dummy 节点走到 left 前一个节点，对该区间执行头插法或局部反转，再接回尾部。" },
    ],
  },
];

export function getTopic(id: string) {
  return legacyTopics.find((topic) => topic.id === id);
}
