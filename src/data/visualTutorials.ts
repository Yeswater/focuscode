export type DiagramTone =
  | "start"
  | "process"
  | "action"
  | "result"
  | "warning";

export type DiagramNode = {
  id: string;
  title: string;
  detail: string;
  tone: DiagramTone;
};

export type VisualChapter = {
  id: string;
  title: string;
  kicker: string;
  summary: string;
  nodes: DiagramNode[];
  steps: string[];
  insight: string;
  kind?: "model" | "trace" | "code" | "guard";
  code?: string;
  codeCaption?: string;
  cards?: Array<{ label: string; value: string }>;
};

export type VisualTutorial = {
  topicId: string;
  title: string;
  subtitle: string;
  chapters: VisualChapter[];
  pattern?: string;
  codeLanguage?: string;
  exampleInput?: string;
  exampleExpected?: string;
};

type NodeInput = [title: string, detail: string, tone?: DiagramTone];

function makeChapter(
  id: string,
  title: string,
  kicker: string,
  summary: string,
  inputs: NodeInput[],
  steps: string[],
  insight: string,
): VisualChapter {
  return {
    id,
    title,
    kicker,
    summary,
    nodes: inputs.map(([nodeTitle, detail, tone = "process"], index) => ({
      id: `${id}-${index + 1}`,
      title: nodeTitle,
      detail,
      tone,
    })),
    steps,
    insight,
  };
}

export const legacyVisualTutorials: VisualTutorial[] = [
  {
    topicId: "two-sum",
    title: "两数之和 · 图解",
    subtitle: "把“回头找配对”变成一次 O(1) 查询",
    chapters: [
      makeChapter(
        "map",
        "为什么用哈希表",
        "核心模型",
        "遍历到当前数时，把问题改写成：我之前有没有见过 target - num？",
        [
          ["当前数字 num", "从数组左到右读取", "start"],
          ["还差 target - num", "计算唯一需要的搭档", "process"],
          ["查询已见 Map", "值 → 最早下标", "action"],
          ["命中返回 / 未命中记录", "一次遍历得到答案", "result"],
        ],
        [
          "暴力枚举会对每个数重新扫描右侧，浪费在重复查找。",
          "哈希表保存已经出现过的数字，把查找搭档降为 O(1)。",
          "先查询再写入，当前元素不会和自己配对。",
        ],
        "面试第一句话：暴力解是 O(n²)，主要瓶颈是重复查找；我用哈希表记录历史值。",
      ),
      makeChapter(
        "trace",
        "跟着样例走一遍",
        "状态推演",
        "nums = [2, 7, 11, 15]，target = 9。",
        [
          ["读入 2", "Map = {2 → 0}", "start"],
          ["读入 7", "need = 2，Map 命中", "action"],
          ["拿到旧下标 0", "当前下标是 1", "process"],
          ["返回 [0, 1]", "答案来自历史记录 + 当前位置", "result"],
        ],
        [
          "第一个元素 2 没找到配对，记录 2 → 0。",
          "第二个元素 7 需要 2，哈希表中有 2。",
          "返回历史下标 0 和当前下标 1。",
        ],
        "哈希表里存的是“历史”，所以要先查当前需要的值，再把自己写进去。",
      ),
      makeChapter(
        "guard",
        "写前防线",
        "边界与复杂度",
        "代码很短，真正容易丢分的是顺序与边界解释。",
        [
          ["先查再写", "防止当前元素被重复使用", "warning"],
          ["重复值覆盖下标", "仍然正确，因为只需要一个答案", "process"],
          ["循环结束返回空数组", "处理无解输入", "warning"],
          ["时间 O(n) · 空间 O(n)", "每个数只处理一次", "result"],
        ],
        [
          "Map 保存数字到下标，查询时使用 has 再 get。",
          "负数、零、重复值都不需要特殊分支。",
          "主动说出空间复杂度来自哈希表。",
        ],
        "如果数组有序，可以改用左右双指针，把额外空间降为 O(1)。",
      ),
    ],
  },
  {
    topicId: "longest-substring",
    title: "无重复字符的最长子串 · 图解",
    subtitle: "右指针扩张，左指针只负责把重复字符赶出去",
    chapters: [
      makeChapter(
        "window",
        "窗口何时收缩",
        "核心模型",
        "窗口始终表示“当前没有重复字符”的连续子串。",
        [
          ["right 读入新字符", "窗口向右扩张", "start"],
          ["这个字符重复了吗", "检查上次出现位置", "process"],
          ["left 跳到上次 + 1", "把旧位置留在窗口外", "action"],
          ["更新窗口最大宽度", "right - left + 1", "result"],
        ],
        [
          "右指针每轮加入一个字符。",
          "如果字符上次出现在当前窗口内，左边界必须跳过它。",
          "窗口恢复合法后，再更新最长长度。",
        ],
        "左边界只能向右，因此写 left = Math.max(left, last + 1)。",
      ),
      makeChapter(
        "trace",
        "dvdf 为什么答案是 3",
        "状态推演",
        "重复发生时，左边界要跳到旧位置的后一位。",
        [
          ["窗口 d", "left = 0", "start"],
          ["窗口 dv", "长度 2", "process"],
          ["读入 d，旧位置 0", "left 跳到 1", "action"],
          ["窗口 vdf", "最终长度 3", "result"],
        ],
        [
          "d 在位置 0，第二次出现时位于位置 2。",
          "窗口不能同时容纳两个 d，所以 left 从 0 跳到 1。",
          "当前窗口变成 vdf，长度是 2 - 1 + 1 = 3。",
        ],
        "不要把 left 直接加一；重复字符可能不在窗口最左端。",
      ),
      makeChapter(
        "complexity",
        "为什么是线性时间",
        "模板与复杂度",
        "两个指针都只向前，没有回退与重新扫描。",
        [
          ["Map 记录最后位置", "字符 → 最近下标", "start"],
          ["right 从 0 到 n-1", "每个字符读一次", "process"],
          ["left 单调右移", "最多移动 n 次", "action"],
          ["时间 O(n) · 空间 O(k)", "k 为字符集大小", "result"],
        ],
        [
          "每次遇到重复，窗口左侧会一次性跳过旧字符。",
          "每个字符最多被左右指针各处理一次。",
          "如果字符集固定，额外空间可以看作 O(1)。",
        ],
        "把题目改成“最多 k 个不同字符”时，Map 换成频率表，模板仍然成立。",
      ),
    ],
  },
  {
    topicId: "valid-parentheses",
    title: "有效的括号 · 图解",
    subtitle: "最近出现的左括号，最着急被匹配",
    chapters: [
      makeChapter(
        "stack",
        "为什么自然想到栈",
        "核心模型",
        "括号嵌套要求后打开的先关闭，这正是后进先出。",
        [
          ["遇到左括号", "压入栈顶", "start"],
          ["遇到右括号", "只检查栈顶类型", "process"],
          ["不匹配或栈为空", "立即返回 false", "warning"],
          ["扫描结束栈为空", "全部正确闭合", "result"],
        ],
        [
          "左括号保存“还没闭合的期待”。",
          "右括号必须和最近一个期待配对。",
          "最后还有剩余左括号，同样无效。",
        ],
        "先概括：栈保存最近尚未匹配的左括号。",
      ),
      makeChapter(
        "trace",
        "嵌套样例如何变化",
        "状态推演",
        "输入 ([{}])，观察栈顶如何一路配对。",
        [
          ["读入 ( [ {", "栈：[ (, [, { ]", "start"],
          ["读入 }", "弹出 {，匹配成功", "action"],
          ["读入 ] )", "依次弹出 [ 与 (", "process"],
          ["栈为空", "返回 true", "result"],
        ],
        [
          "前三个字符都是左括号，直接入栈。",
          "第一个右括号是 }，必须匹配栈顶 {。",
          "每个右括号都命中栈顶，结束后栈为空。",
        ],
        "画图时把栈横着写，栈顶永远在最右边。",
      ),
      makeChapter(
        "edges",
        "三个高频漏判",
        "边界防线",
        "逻辑简单，但边界必须全部覆盖。",
        [
          ["空栈遇到右括号", "pop 后是 undefined", "warning"],
          ["括号类型不一致", "例如 (]", "warning"],
          ["输入 ((", "结束时栈非空", "warning"],
          ["完整收尾", "空串也算有效", "result"],
        ],
        [
          "把栈顶弹出值与右括号应匹配的左括号比较。",
          "循环结束后返回 stack.length === 0。",
          "左括号入栈前无需判断类型，因为题目限定三种括号。",
        ],
        "时间是 O(n)，最坏空间是 O(n)，每个字符只进出栈一次。",
      ),
    ],
  },
  {
    topicId: "binary-search",
    title: "二分查找 · 图解",
    subtitle: "先定义区间，再让每次比较排除一半",
    chapters: [
      makeChapter(
        "invariant",
        "闭区间模板",
        "循环不变量",
        "[left, right] 始终表示答案可能存在的位置。",
        [
          ["left = 0 · right = n - 1", "闭区间两端都可能命中", "start"],
          ["mid = left + (right-left)/2", "取中间位置", "process"],
          ["mid 偏小 → left = mid + 1", "排除左半", "action"],
          ["left > right", "区间为空，返回 -1", "result"],
        ],
        [
          "循环条件是 left <= right。",
          "命中直接返回；不命中就排除 mid 以及不可能的一半。",
          "left 越过 right 时，搜索区间为空。",
        ],
        "模板必须整体记忆：闭区间、left <= right、mid ± 1 三者配套。",
      ),
      makeChapter(
        "trace",
        "查找 target = 9",
        "状态推演",
        "数组 [-1, 0, 3, 5, 9, 12]。",
        [
          ["[0, 5] mid = 2", "nums[2] = 3 < 9", "start"],
          ["left = 3", "区间变成 [3, 5]", "action"],
          ["mid = 4", "nums[4] = 9，命中", "process"],
          ["返回下标 4", "只比较了两次", "result"],
        ],
        [
          "初始中点值是 3，比目标小，所以答案只可能在右侧。",
          "新区间 [3, 5] 的中点是 4，值正好为 9。",
          "每次区间至少减半，这是 O(log n) 的来源。",
        ],
        "写 mid 时用 left + Math.floor((right - left) / 2)，边界更清晰。",
      ),
      makeChapter(
        "boundary",
        "从模板到变体",
        "边界防线",
        "普通查找只是起点，重复元素与插入位置才是手撕高频。",
        [
          ["找第一个 target", "命中后继续搜左侧", "warning"],
          ["找插入位置", "循环结束的 left", "process"],
          ["退出时检查 left", "防止数组越界", "warning"],
          ["时间 O(log n) · 空间 O(1)", "只保留常数变量", "result"],
        ],
        [
          "找左边界时，即使命中也不返回，而是记录答案并收紧 right。",
          "lower_bound 返回第一个大于等于 target 的位置。",
          "若答案是区间末尾，要说明返回的是 n。",
        ],
        "二分题先口述不变量，再写循环，比背两套模板更稳。",
      ),
    ],
  },
  {
    topicId: "maximum-subarray",
    title: "最大子数组和 · 图解",
    subtitle: "只关心“以当前位置结尾”的最大和",
    chapters: [
      makeChapter(
        "dp",
        "状态怎么定义",
        "核心模型",
        "dp[i] 不是前 i 个元素的答案，而是必须以 nums[i] 结尾的最大和。",
        [
          ["当前数字 nums[i]", "子数组必须包含它", "start"],
          ["拼接前一段", "dp[i-1] + nums[i]", "process"],
          ["从当前数字重开", "nums[i]", "action"],
          ["取两者较大值", "current = max(...)", "result"],
        ],
        [
          "如果前一状态是负数，它只会拖累当前数字。",
          "所以每个位置只有两种选择：续上，或重新开始。",
          "全局答案要单独用 best 记录。",
        ],
        "把 dp[i] 念完整：必须以 nums[i] 结尾的连续子数组最大和。",
      ),
      makeChapter(
        "trace",
        "跟着数字滚动",
        "状态推演",
        "nums = [-2, 1, -3, 4, -1, 2, 1, -5, 4]。",
        [
          ["-2 → current = -2", "best = -2", "start"],
          ["1 → max(1, -1) = 1", "负数前缀被丢弃", "action"],
          ["4 → 重开后连续累加", "4, 3, 5, 6", "process"],
          ["最终 best = 6", "[4, -1, 2, 1]", "result"],
        ],
        [
          "处理 1 时，-2 + 1 小于 1，所以从 1 重新开始。",
          "到 4 时又发生一次重开，随后累计到 6。",
          "best 记录所有结尾状态中的最大值。",
        ],
        "空间从 O(n) 压到 O(1) 的原因：current 只依赖前一轮的 current。",
      ),
      makeChapter(
        "guards",
        "负数和初始化",
        "边界防线",
        "这道题最常见的错误，都来自默认答案应该大于 0 的错觉。",
        [
          ["best 初始化为 nums[0]", "不能初始化为 0", "warning"],
          ["全负数数组", "答案是最大的那个负数", "warning"],
          ["至少包含一个元素", "不能返回空数组的 0", "process"],
          ["时间 O(n) · 空间 O(1)", "一次扫描 + 两个变量", "result"],
        ],
        [
          "如果 best 从 0 开始，[-8, -3, -6] 会错误返回 0。",
          "如果还要返回区间，在重开时记录 start，在刷新 best 时记录答案。",
          "说明空数组不在题目输入范围内。",
        ],
        "分治也能做到 O(n log n)，但面试默认期待 Kadane 的线性解。",
      ),
    ],
  },
  {
    topicId: "merge-intervals",
    title: "合并区间 · 图解",
    subtitle: "先按起点排序，再把重叠关系变成一次线性扫描",
    chapters: [
      makeChapter(
        "sort",
        "为什么先排序",
        "核心模型",
        "起点有序后，新来的区间只可能和结果中的最后一个区间发生重叠。",
        [
          ["复制并按 start 排序", "不修改输入", "start"],
          ["当前区间 vs 最后一段", "比较 start 与 lastEnd", "process"],
          ["start <= lastEnd", "扩展右端点为 max", "action"],
          ["start > lastEnd", "另起一个新区间", "result"],
        ],
        [
          "排序把混乱的两两比较变成相邻判断。",
          "结果数组的最后一段永远是当前覆盖的最右边界。",
          "扩展终点时要取 max，不能直接覆盖。",
        ],
        "总复杂度由排序决定：O(n log n)，扫描本身只有 O(n)。",
      ),
      makeChapter(
        "trace",
        "三段区间如何合并",
        "状态推演",
        "先看 [1,3]、[2,6]，再处理 [8,10]。",
        [
          ["结果 [[1,3]]", "第一段直接加入", "start"],
          ["[2,6]：2 <= 3", "合并成 [1,6]", "action"],
          ["[8,10]：8 > 6", "另起一段", "process"],
          ["[[1,6], [8,10]]", "顺序天然有序", "result"],
        ],
        [
          "第二段起点 2 落在最后一段内部，因此重叠。",
          "右端点从 3 扩展到 6。",
          "第三段起点 8 大于 6，不可能再和前面重叠。",
        ],
        "画图时把每个区间画成一条横向线段，合并就是把相连线段描粗。",
      ),
      makeChapter(
        "edges",
        "端点与包含关系",
        "边界防线",
        "排序后仍有两个边界值得主动检查。",
        [
          ["[1,4] 与 [4,5]", "端点相等也要合并", "warning"],
          ["[1,10] 与 [2,3]", "右端点取 max，不能被缩小", "warning"],
          ["空数组", "在访问 sorted[0] 前返回 []", "warning"],
          ["不变式", "结果始终互不重叠", "result"],
        ],
        [
          "重叠条件写成 start <= last[1]。",
          "更新时写 last[1] = Math.max(last[1], end)。",
          "先复制输入，避免排序与内部数组修改调用方数据。",
        ],
        "如果区间已经有序，可以跳掉排序，直接线性合并。",
      ),
    ],
  },
  {
    topicId: "binary-tree-level-order",
    title: "二叉树层序遍历 · 图解",
    subtitle: "每层开始前固定队列长度，孩子就不会混进当前层",
    chapters: [
      makeChapter(
        "queue",
        "队列如何控制层级",
        "核心模型",
        "队列里既有当前层剩余节点，也可能有刚加入的下一层孩子。",
        [
          ["根节点入队", "队列 = [root]", "start"],
          ["记录 levelSize", "只处理当前这一批", "process"],
          ["弹出节点，孩子入队", "当前层写入 level", "action"],
          ["levelSize 次结束", "得到完整一层", "result"],
        ],
        [
          "队列本身遵循先进先出。",
          "每轮先保存 queue.length - head，避免循环边界变化。",
          "处理当前层时，孩子的数据放到队列尾部等待下一轮。",
        ],
        "BFS 的关键不是普通队列，而是“按层批量处理”的循环边界。",
      ),
      makeChapter(
        "trace",
        "三层树如何输出",
        "状态推演",
        "根为 3，左右孩子 9 和 20，20 的孩子是 15 和 7。",
        [
          ["队列 [3]", "size = 1 → 输出 [3]", "start"],
          ["队列 [9, 20]", "size = 2 → 输出 [9, 20]", "process"],
          ["处理 9 与 20", "把 15、7 放入下一层", "action"],
          ["队列 [15, 7]", "输出 [15, 7]", "result"],
        ],
        [
          "第一层只有根节点。",
          "处理根时把 9、20 入队，它们组成第二层。",
          "处理第二层时，15、7 被追加到队尾，不会进入当前输出。",
        ],
        "队列长度在每轮开始时固定，正好等于当前层节点数。",
      ),
      makeChapter(
        "edges",
        "从树推广到图",
        "边界与扩展",
        "模板可以推广到无权图最短路，但要注意访问标记。",
        [
          ["空树", "立即返回 []", "warning"],
          ["用 head 下标出队", "避免 shift 的 O(n)", "process"],
          ["图要先标记再入队", "树不需要 visited", "warning"],
          ["时间 O(n) · 空间 O(w)", "w 为最大宽度", "result"],
        ],
        [
          "每层结果单独 push 到 result。",
          "如果要求锯齿形，在奇数层反转当前 level。",
          "图 BFS 中同一个节点可能被多次发现，必须提前判重。",
        ],
        "空间复杂度报最大层宽 w；最坏情况下树退化成一条链，w 可以是 1。",
      ),
    ],
  },
  {
    topicId: "permutations",
    title: "全排列 · 图解",
    subtitle: "做选择、递归、撤销选择：把决策过程画成一棵树",
    chapters: [
      makeChapter(
        "backtrack",
        "回溯三步曲",
        "核心模型",
        "path 是当前前缀，used 记录哪些下标已经选过。",
        [
          ["从候选集合选一个", "跳过 used 的下标", "start"],
          ["标记并加入 path", "used[i] = true", "process"],
          ["递归下一层", "选满 n 个就保存答案", "action"],
          ["撤销选择", "pop + used[i] = false", "result"],
        ],
        [
          "递归参数只需要 path 与 used。",
          "保存答案时复制 path，不能保存引用。",
          "递归返回后，路径和 used 必须恢复原状。",
        ],
        "回溯的代码结构永远对称：做选择之后有什么，撤销时就还原什么。",
      ),
      makeChapter(
        "tree",
        "三个数字的决策树",
        "状态推演",
        "以 [1,2,3] 为例，第一层有三个选择，第二层有两个。",
        [
          ["第一层选 1", "path = [1]", "start"],
          ["第二层选 2 或 3", "[1,2] / [1,3]", "process"],
          ["第三层只剩一个", "[1,2,3] / [1,3,2]", "action"],
          ["回到第一层选 2", "继续生成另外四个排列", "result"],
        ],
        [
          "到达长度 3 时收集一个叶子答案。",
          "从 [1,2,3] 返回时先弹出 3，再尝试其他未使用数字。",
          "每个分支恢复现场后，父层才能继续选择。",
        ],
        "叶子有 n! 个；每个答案复制 O(n)，所以时间复杂度是 O(n · n!)。",
      ),
      makeChapter(
        "duplicates",
        "重复元素怎么办",
        "边界防线",
        "基础模板默认数字互不相同；有重复值时必须增加同层剪枝。",
        [
          ["先排序重复数字", "让相同值相邻", "start"],
          ["同层前一个相同值", "且前一个未使用 → 跳过", "warning"],
          ["保存 [...path]", "避免所有答案指向同一数组", "warning"],
          ["递归栈 O(n)", "不计返回答案所需空间", "result"],
        ],
        [
          "重复剪枝只跳过同一层，不跳过不同层的相同值。",
          "组合题用 start 控制顺序，排列题用 used 控制下标。",
          "如果只要第 k 个排列，可以用阶乘数系统逐位定位。",
        ],
        "把“为什么要撤销”讲清楚，比背模板更能获得面试官认可。",
      ),
    ],
  },
  {
    topicId: "kth-largest",
    title: "第 K 个最大元素 · 图解",
    subtitle: "不需要完整排序，只需要保留最有希望的 K 个候选",
    chapters: [
      makeChapter(
        "heap",
        "为什么是小顶堆",
        "核心模型",
        "堆里保存当前最大的 k 个数，堆顶是这 k 个数里最小的那个。",
        [
          ["先放入 k 个数字", "堆大小为 k", "start"],
          ["新数字比堆顶大吗", "它更有资格进入前 k", "process"],
          ["比堆顶大就替换", "弹出最小，加入新值", "action"],
          ["扫描结束", "堆顶就是第 k 大", "result"],
        ],
        [
          "如果是大顶堆，淘汰的是最大值，显然不对。",
          "维护大小为 k 的小顶堆，超过容量就丢掉当前前 k 里最小的。",
          "每个元素一次堆操作，总时间 O(n log k)。",
        ],
        "第 k 大 → 小顶堆；第 k 小 → 大顶堆。方向必须说清。",
      ),
      makeChapter(
        "trace",
        "k = 2 时如何淘汰",
        "状态推演",
        "nums = [3, 2, 1, 5, 6, 4]。",
        [
          ["处理 3、2", "堆 [2, 3]", "start"],
          ["看到 1", "1 < 堆顶 2，忽略", "process"],
          ["看到 5、6", "依次替换 2 与 3", "action"],
          ["堆顶是 5", "第 2 大就是 5", "result"],
        ],
        [
          "初始 k 个数直接形成容量为 k 的堆。",
          "后续只保留比堆顶更大的值。",
          "最终堆中是 5、6，堆顶 5 是其中较小的，也就是第 2 大。",
        ],
        "重复元素按个数处理，[5,5,5] 的第 2 大仍然是 5。",
      ),
      makeChapter(
        "choice",
        "三条解法怎么选",
        "复杂度取舍",
        "面试先给可运行基线，再根据数据规模选择优化。",
        [
          ["完整排序", "O(n log n)，代码最短", "start"],
          ["大小为 k 的堆", "O(n log k)，适合大数据流", "action"],
          ["快速选择", "平均 O(n)，最坏 O(n²)", "process"],
          ["说明 JavaScript 无内置堆", "预留手写时间或选排序", "warning"],
        ],
        [
          "先问 n 与 k 的规模，以及是否允许修改输入。",
          "k 远小于 n 时，小顶堆优势明显。",
          "快速选择需要随机 pivot 或三路划分降低最坏情况概率。",
        ],
        "如果题目只要求返回前 k 个而不要求排序，桶排序或堆通常更合适。",
      ),
    ],
  },
  {
    topicId: "reverse-linked-list",
    title: "反转链表 · 图解",
    subtitle: "先保存 next，再改方向，最后让两个指针一起前进",
    chapters: [
      makeChapter(
        "pointers",
        "三个指针的分工",
        "核心模型",
        "prev 是已反转部分的头，current 是尚未处理部分的头。",
        [
          ["next = current.next", "先保存剩余链表", "start"],
          ["current.next = prev", "把当前节点接到反向链", "action"],
          ["prev = current", "反向链头右移", "process"],
          ["current = next", "继续处理旧链", "result"],
        ],
        [
          "修改 next 前必须先保存原来的后继。",
          "prev 从 null 开始，因为原头节点最终会成为尾节点。",
          "循环结束时 current 为 null，新头是 prev。",
        ],
        "画图时给每个节点画两个格子：值和 next；逐轮擦掉旧箭头画新箭头。",
      ),
      makeChapter(
        "trace",
        "1 → 2 → 3 如何反向",
        "状态推演",
        "每一轮只改变一条边，但始终保留剩余链的入口。",
        [
          ["处理 1", "1 → null，prev = 1", "start"],
          ["处理 2", "2 → 1，prev = 2", "action"],
          ["处理 3", "3 → 2，prev = 3", "process"],
          ["current = null", "返回新头 3", "result"],
        ],
        [
          "初始 prev = null，current = 节点 1。",
          "处理节点 1 前先保存节点 2。",
          "每轮结束后，prev 前进一步，current 也前进一步。",
        ],
        "不要返回 current，它已经走到空；新头永远是 prev。",
      ),
      makeChapter(
        "edges",
        "空链表与递归解",
        "边界与追问",
        "基础循环能自然处理空链表与单节点。",
        [
          ["head = null", "循环跳过，返回 null", "warning"],
          ["只有一个节点", "next 为 null，仍返回原节点", "process"],
          ["递归写法", "先翻 head.next，再回头改向", "action"],
          ["时间 O(n) · 空间 O(1)", "循环版只用三个指针", "result"],
        ],
        [
          "循环版不需要对空链表额外特判。",
          "递归版整体时间为 O(n)，但递归栈是 O(n)。",
          "区间反转通常用 dummy 节点定位 left 前一个节点。",
        ],
        "反转链表是大量链表题的骨架，必须做到不看模板也能 5 分钟写稳。",
      ),
    ],
  },
];

export { visualTutorials, getVisualTutorial } from "./problemTutorials";
