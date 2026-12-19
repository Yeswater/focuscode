import type { Difficulty } from "../types";
import { bankTopicIdBySlug } from "./localProblems";

export type Hot200Stage = "入门" | "基础" | "提升" | "强化" | "冲刺";

export type Hot200Problem = {
  rank: number;
  questionNumber: number;
  title: string;
  titleEn: string;
  slug: string;
  difficulty: Difficulty;
  tags: string[];
  stage: Hot200Stage;
  paidOnly: boolean;
  localTopicId?: string;
};

export const hot200StageMeta: Array<{
  name: Hot200Stage;
  description: string;
  goal: string;
}> = [
  { name: "入门", description: "30 题", goal: "数组、链表、栈、树与二分基础" },
  { name: "基础", description: "45 题", goal: "双指针、滑动窗口、回溯与核心模板" },
  { name: "提升", description: "55 题", goal: "网格搜索、贪心、动态规划" },
  { name: "强化", description: "50 题", goal: "堆、Trie、图论、并查集与最短路" },
  { name: "冲刺", description: "20 题", goal: "矩阵、旋转数组、二分变体与压轴题" },
];

export const hot200Source = {
  name: "LeetCode-Hot200 社区精选路线",
  url: "https://github.com/FateDefier/LeetCode-Hot200",
  metadataUrl: "https://leetcode.cn/problemset/",
  syncedAt: "2026-12-19",
};

const catalog = `
1|1|两数之和|Two Sum|two-sum|Easy|入门|数组、哈希表|0|two-sum
2|283|移动零|Move Zeroes|move-zeroes|Easy|入门|数组、双指针|0|
3|26|删除有序数组中的重复项|Remove Duplicates from Sorted Array|remove-duplicates-from-sorted-array|Easy|入门|数组、双指针|0|
4|27|移除元素|Remove Element|remove-element|Easy|入门|数组、双指针|0|
5|88|合并两个有序数组|Merge Sorted Array|merge-sorted-array|Easy|入门|数组、双指针、排序|0|
6|217|存在重复元素|Contains Duplicate|contains-duplicate|Easy|入门|数组、哈希表、排序|0|
7|136|只出现一次的数字|Single Number|single-number|Easy|入门|位运算、数组|0|
8|169|多数元素|Majority Element|majority-element|Easy|入门|数组、哈希表、分治、计数|0|
9|206|反转链表|Reverse Linked List|reverse-linked-list|Easy|入门|递归、链表|0|reverse-linked-list
10|21|合并两个有序链表|Merge Two Sorted Lists|merge-two-sorted-lists|Easy|入门|递归、链表|0|
11|141|环形链表|Linked List Cycle|linked-list-cycle|Easy|入门|哈希表、链表、双指针|0|
12|160|相交链表|Intersection of Two Linked Lists|intersection-of-two-linked-lists|Easy|入门|哈希表、链表、双指针|0|
13|234|回文链表|Palindrome Linked List|palindrome-linked-list|Easy|入门|栈、递归、链表、双指针|0|
14|20|有效的括号|Valid Parentheses|valid-parentheses|Easy|入门|栈、字符串|0|valid-parentheses
15|155|最小栈|Min Stack|min-stack|Medium|入门|栈、设计|0|
16|232|用栈实现队列|Implement Queue using Stacks|implement-queue-using-stacks|Easy|入门|栈、设计、队列|0|
17|225|用队列实现栈|Implement Stack using Queues|implement-stack-using-queues|Easy|入门|栈、设计、队列|0|
18|94|二叉树的中序遍历|Binary Tree Inorder Traversal|binary-tree-inorder-traversal|Easy|入门|栈、树、深度优先搜索、二叉树|0|
19|144|二叉树的前序遍历|Binary Tree Preorder Traversal|binary-tree-preorder-traversal|Easy|入门|栈、树、深度优先搜索、二叉树|0|
20|145|二叉树的后序遍历|Binary Tree Postorder Traversal|binary-tree-postorder-traversal|Easy|入门|栈、树、深度优先搜索、二叉树|0|
21|102|二叉树的层序遍历|Binary Tree Level Order Traversal|binary-tree-level-order-traversal|Medium|入门|树、广度优先搜索、二叉树|0|binary-tree-level-order
22|104|二叉树的最大深度|Maximum Depth of Binary Tree|maximum-depth-of-binary-tree|Easy|入门|树、深度优先搜索、广度优先搜索、二叉树|0|
23|101|对称二叉树|Symmetric Tree|symmetric-tree|Easy|入门|树、深度优先搜索、广度优先搜索、二叉树|0|
24|226|翻转二叉树|Invert Binary Tree|invert-binary-tree|Easy|入门|树、深度优先搜索、广度优先搜索、二叉树|0|
25|543|二叉树的直径|Diameter of Binary Tree|diameter-of-binary-tree|Easy|入门|树、深度优先搜索、二叉树|0|
26|704|二分查找|Binary Search|binary-search|Easy|入门|数组、二分查找|0|binary-search
27|35|搜索插入位置|Search Insert Position|search-insert-position|Easy|入门|数组、二分查找|0|
28|509|斐波那契数|Fibonacci Number|fibonacci-number|Easy|入门|递归、记忆化、数学、动态规划|0|
29|70|爬楼梯|Climbing Stairs|climbing-stairs|Easy|入门|记忆化、数学、动态规划|0|
30|121|买卖股票的最佳时机|Best Time to Buy and Sell Stock|best-time-to-buy-and-sell-stock|Easy|入门|数组、动态规划|0|
31|15|三数之和|3Sum|3sum|Medium|基础|数组、双指针、排序|0|
32|11|盛最多水的容器|Container With Most Water|container-with-most-water|Medium|基础|贪心、数组、双指针|0|
33|42|接雨水|Trapping Rain Water|trapping-rain-water|Hard|基础|栈、数组、双指针、动态规划|0|
34|167|两数之和 II - 输入有序数组|Two Sum II - Input Array Is Sorted|two-sum-ii-input-array-is-sorted|Medium|基础|数组、双指针、二分查找|0|
35|18|四数之和|4Sum|4sum|Medium|基础|数组、双指针、排序|0|
36|3|无重复字符的最长子串|Longest Substring Without Repeating Characters|longest-substring-without-repeating-characters|Medium|基础|哈希表、字符串、滑动窗口|0|longest-substring
37|438|找到字符串中所有字母异位词|Find All Anagrams in a String|find-all-anagrams-in-a-string|Medium|基础|哈希表、字符串、滑动窗口|0|
38|76|最小覆盖子串|Minimum Window Substring|minimum-window-substring|Hard|基础|哈希表、字符串、滑动窗口|0|
39|239|滑动窗口最大值|Sliding Window Maximum|sliding-window-maximum|Hard|基础|队列、数组、滑动窗口、单调队列|0|
40|560|和为 K 的子数组|Subarray Sum Equals K|subarray-sum-equals-k|Medium|基础|数组、哈希表、前缀和|0|
41|209|长度最小的子数组|Minimum Size Subarray Sum|minimum-size-subarray-sum|Medium|基础|数组、二分查找、前缀和、滑动窗口|0|
42|53|最大子数组和|Maximum Subarray|maximum-subarray|Medium|基础|数组、分治、动态规划|0|maximum-subarray
43|238|除了自身以外数组的乘积|Product of Array Except Self|product-of-array-except-self|Medium|基础|数组、前缀和|0|
44|189|轮转数组|Rotate Array|rotate-array|Medium|基础|数组、数学、双指针|0|
45|41|缺失的第一个正数|First Missing Positive|first-missing-positive|Hard|基础|数组、哈希表|0|
46|128|最长连续序列|Longest Consecutive Sequence|longest-consecutive-sequence|Medium|基础|并查集、数组、哈希表|0|
47|49|字母异位词分组|Group Anagrams|group-anagrams|Medium|基础|数组、哈希表、字符串、排序|0|
48|242|有效的字母异位词|Valid Anagram|valid-anagram|Easy|基础|哈希表、字符串、排序|0|
49|383|赎金信|Ransom Note|ransom-note|Easy|基础|哈希表、字符串、计数|0|
50|202|快乐数|Happy Number|happy-number|Easy|基础|哈希表、数学、双指针|0|
51|146|LRU 缓存|LRU Cache|lru-cache|Medium|基础|设计、哈希表、链表、双向链表|0|
52|460|LFU 缓存|LFU Cache|lfu-cache|Hard|基础|设计、哈希表、链表、双向链表|0|
53|24|两两交换链表中的节点|Swap Nodes in Pairs|swap-nodes-in-pairs|Medium|基础|递归、链表|0|
54|19|删除链表的倒数第 N 个结点|Remove Nth Node From End of List|remove-nth-node-from-end-of-list|Medium|基础|链表、双指针|0|
55|2|两数相加|Add Two Numbers|add-two-numbers|Medium|基础|递归、链表、数学|0|
56|142|环形链表 II|Linked List Cycle II|linked-list-cycle-ii|Medium|基础|哈希表、链表、双指针|0|
57|25|K 个一组翻转链表|Reverse Nodes in k-Group|reverse-nodes-in-k-group|Hard|基础|递归、链表|0|
58|148|排序链表|Sort List|sort-list|Medium|基础|链表、双指针、分治、排序|0|
59|110|平衡二叉树|Balanced Binary Tree|balanced-binary-tree|Easy|基础|树、深度优先搜索、二叉树|0|
60|98|验证二叉搜索树|Validate Binary Search Tree|validate-binary-search-tree|Medium|基础|树、深度优先搜索、二叉搜索树、二叉树|0|
61|236|二叉树的最近公共祖先|Lowest Common Ancestor of a Binary Tree|lowest-common-ancestor-of-a-binary-tree|Medium|基础|树、深度优先搜索、二叉树|0|
62|105|从前序与中序遍历序列构造二叉树|Construct Binary Tree from Preorder and Inorder Traversal|construct-binary-tree-from-preorder-and-inorder-traversal|Medium|基础|树、数组、哈希表、分治|0|
63|437|路径总和 III|Path Sum III|path-sum-iii|Medium|基础|树、深度优先搜索、二叉树|0|
64|199|二叉树的右视图|Binary Tree Right Side View|binary-tree-right-side-view|Medium|基础|树、深度优先搜索、广度优先搜索、二叉树|0|
65|124|二叉树中的最大路径和|Binary Tree Maximum Path Sum|binary-tree-maximum-path-sum|Hard|基础|树、深度优先搜索、动态规划、二叉树|0|
66|103|二叉树的锯齿形层序遍历|Binary Tree Zigzag Level Order Traversal|binary-tree-zigzag-level-order-traversal|Medium|基础|树、广度优先搜索、二叉树|0|
67|230|二叉搜索树中第 K 小的元素|Kth Smallest Element in a BST|kth-smallest-element-in-a-bst|Medium|基础|树、深度优先搜索、二叉搜索树、二叉树|0|
68|297|二叉树的序列化与反序列化|Serialize and Deserialize Binary Tree|serialize-and-deserialize-binary-tree|Hard|基础|树、深度优先搜索、广度优先搜索、设计|0|
69|114|二叉树展开为链表|Flatten Binary Tree to Linked List|flatten-binary-tree-to-linked-list|Medium|基础|栈、树、深度优先搜索、链表|0|
70|208|实现 Trie (前缀树)|Implement Trie (Prefix Tree)|implement-trie-prefix-tree|Medium|基础|设计、字典树、哈希表、字符串|0|
71|46|全排列|Permutations|permutations|Medium|基础|数组、回溯|0|permutations
72|78|子集|Subsets|subsets|Medium|基础|位运算、数组、回溯|0|
73|77|组合|Combinations|combinations|Medium|基础|回溯|0|
74|22|括号生成|Generate Parentheses|generate-parentheses|Medium|基础|字符串、动态规划、回溯|0|
75|17|电话号码的字母组合|Letter Combinations of a Phone Number|letter-combinations-of-a-phone-number|Medium|基础|哈希表、字符串、回溯|0|
76|200|岛屿数量|Number of Islands|number-of-islands|Medium|提升|深度优先搜索、广度优先搜索、并查集、数组|0|
77|695|岛屿的最大面积|Max Area of Island|max-area-of-island|Medium|提升|深度优先搜索、广度优先搜索、并查集、数组|0|
78|463|岛屿的周长|Island Perimeter|island-perimeter|Easy|提升|深度优先搜索、广度优先搜索、数组、矩阵|0|
79|733|图像渲染|Flood Fill|flood-fill|Easy|提升|深度优先搜索、广度优先搜索、数组、矩阵|0|
80|130|被围绕的区域|Surrounded Regions|surrounded-regions|Medium|提升|深度优先搜索、广度优先搜索、并查集、数组|0|
81|994|腐烂的橘子|Rotting Oranges|rotting-oranges|Medium|提升|广度优先搜索、数组、矩阵|0|
82|127|单词接龙|Word Ladder|word-ladder|Hard|提升|广度优先搜索、哈希表、字符串|0|
83|752|打开转盘锁|Open the Lock|open-the-lock|Medium|提升|广度优先搜索、数组、哈希表、字符串|0|
84|433|最小基因变化|Minimum Genetic Mutation|minimum-genetic-mutation|Medium|提升|广度优先搜索、哈希表、字符串|0|
85|79|单词搜索|Word Search|word-search|Medium|提升|深度优先搜索、数组、字符串、回溯|0|
86|212|单词搜索 II|Word Search II|word-search-ii|Hard|提升|字典树、数组、字符串、回溯|0|
87|131|分割回文串|Palindrome Partitioning|palindrome-partitioning|Medium|提升|字符串、动态规划、回溯|0|
88|51|N 皇后|N-Queens|n-queens|Hard|提升|数组、回溯|0|
89|37|解数独|Sudoku Solver|sudoku-solver|Hard|提升|数组、哈希表、回溯、矩阵|0|
90|39|组合总和|Combination Sum|combination-sum|Medium|提升|数组、回溯|0|
91|40|组合总和 II|Combination Sum II|combination-sum-ii|Medium|提升|数组、回溯|0|
92|216|组合总和 III|Combination Sum III|combination-sum-iii|Medium|提升|数组、回溯|0|
93|90|子集 II|Subsets II|subsets-ii|Medium|提升|位运算、数组、回溯|0|
94|47|全排列 II|Permutations II|permutations-ii|Medium|提升|数组、回溯、排序|0|
95|93|复原 IP 地址|Restore IP Addresses|restore-ip-addresses|Medium|提升|字符串、回溯|0|
96|55|跳跃游戏|Jump Game|jump-game|Medium|提升|贪心、数组、动态规划|0|
97|45|跳跃游戏 II|Jump Game II|jump-game-ii|Medium|提升|贪心、数组、动态规划|0|
98|122|买卖股票的最佳时机 II|Best Time to Buy and Sell Stock II|best-time-to-buy-and-sell-stock-ii|Medium|提升|贪心、数组、动态规划|0|
99|134|加油站|Gas Station|gas-station|Medium|提升|贪心、数组|0|
100|135|分发糖果|Candy|candy|Hard|提升|贪心、数组|0|
101|435|无重叠区间|Non-overlapping Intervals|non-overlapping-intervals|Medium|提升|贪心、数组、动态规划、排序|0|
102|452|用最少数量的箭引爆气球|Minimum Number of Arrows to Burst Balloons|minimum-number-of-arrows-to-burst-balloons|Medium|提升|贪心、数组、排序|0|
103|56|合并区间|Merge Intervals|merge-intervals|Medium|提升|数组、排序|0|merge-intervals
104|57|插入区间|Insert Interval|insert-interval|Medium|提升|数组|0|
105|763|划分字母区间|Partition Labels|partition-labels|Medium|提升|贪心、哈希表、双指针、字符串|0|
106|198|打家劫舍|House Robber|house-robber|Medium|提升|数组、动态规划|0|
107|213|打家劫舍 II|House Robber II|house-robber-ii|Medium|提升|数组、动态规划|0|
108|337|打家劫舍 III|House Robber III|house-robber-iii|Medium|提升|树、深度优先搜索、动态规划、二叉树|0|
109|300|最长递增子序列|Longest Increasing Subsequence|longest-increasing-subsequence|Medium|提升|数组、二分查找、动态规划|0|
110|674|最长连续递增序列|Longest Continuous Increasing Subsequence|longest-continuous-increasing-subsequence|Easy|提升|数组|0|
111|1143|最长公共子序列|Longest Common Subsequence|longest-common-subsequence|Medium|提升|字符串、动态规划|0|
112|718|最长重复子数组|Maximum Length of Repeated Subarray|maximum-length-of-repeated-subarray|Medium|提升|数组、二分查找、动态规划、滑动窗口|0|
113|5|最长回文子串|Longest Palindromic Substring|longest-palindromic-substring|Medium|提升|双指针、字符串、动态规划|0|
114|647|回文子串|Palindromic Substrings|palindromic-substrings|Medium|提升|双指针、字符串、动态规划|0|
115|516|最长回文子序列|Longest Palindromic Subsequence|longest-palindromic-subsequence|Medium|提升|字符串、动态规划|0|
116|72|编辑距离|Edit Distance|edit-distance|Medium|提升|字符串、动态规划|0|
117|62|不同路径|Unique Paths|unique-paths|Medium|提升|数学、动态规划、组合数学|0|
118|63|不同路径 II|Unique Paths II|unique-paths-ii|Medium|提升|数组、动态规划、矩阵|0|
119|64|最小路径和|Minimum Path Sum|minimum-path-sum|Medium|提升|数组、动态规划、矩阵|0|
120|322|零钱兑换|Coin Change|coin-change|Medium|提升|广度优先搜索、数组、动态规划|0|
121|518|零钱兑换 II|Coin Change II|coin-change-ii|Medium|提升|数组、动态规划|0|
122|139|单词拆分|Word Break|word-break|Medium|提升|字典树、记忆化、数组、哈希表|0|
123|279|完全平方数|Perfect Squares|perfect-squares|Medium|提升|广度优先搜索、数学、动态规划|0|
124|152|乘积最大子数组|Maximum Product Subarray|maximum-product-subarray|Medium|提升|数组、动态规划|0|
125|416|分割等和子集|Partition Equal Subset Sum|partition-equal-subset-sum|Medium|提升|数组、动态规划|0|
126|494|目标和|Target Sum|target-sum|Medium|提升|数组、动态规划、回溯|0|
127|221|最大正方形|Maximal Square|maximal-square|Medium|提升|数组、动态规划、矩阵|0|
128|85|最大矩形|Maximal Rectangle|maximal-rectangle|Hard|提升|栈、数组、动态规划、矩阵|0|
129|84|柱状图中最大的矩形|Largest Rectangle in Histogram|largest-rectangle-in-histogram|Hard|提升|栈、数组、单调栈|0|
130|215|数组中的第K个最大元素|Kth Largest Element in an Array|kth-largest-element-in-an-array|Medium|提升|数组、分治、快速选择、排序|0|kth-largest
131|347|前 K 个高频元素|Top K Frequent Elements|top-k-frequent-elements|Medium|强化|数组、哈希表、分治、桶排序|0|
132|23|合并 K 个升序链表|Merge k Sorted Lists|merge-k-sorted-lists|Hard|强化|链表、分治、堆（优先队列）、归并排序|0|
133|373|查找和最小的 K 对数字|Find K Pairs with Smallest Sums|find-k-pairs-with-smallest-sums|Medium|强化|数组、堆（优先队列）|0|
134|295|数据流的中位数|Find Median from Data Stream|find-median-from-data-stream|Hard|强化|设计、双指针、数据流、排序|0|
135|703|数据流中的第 K 大元素|Kth Largest Element in a Stream|kth-largest-element-in-a-stream|Easy|强化|树、设计、二叉搜索树、二叉树|0|
136|480|滑动窗口中位数|Sliding Window Median|sliding-window-median|Hard|强化|数组、哈希表、滑动窗口、堆（优先队列）|0|
137|658|找到 K 个最接近的元素|Find K Closest Elements|find-k-closest-elements|Medium|强化|数组、双指针、二分查找、排序|0|
138|692|前K个高频单词|Top K Frequent Words|top-k-frequent-words|Medium|强化|字典树、数组、哈希表、字符串|0|
139|211|添加与搜索单词 - 数据结构设计|Design Add and Search Words Data Structure|design-add-and-search-words-data-structure|Medium|强化|深度优先搜索、设计、字典树、字符串|0|
140|648|单词替换|Replace Words|replace-words|Medium|强化|字典树、数组、哈希表、字符串|0|
141|677|键值映射|Map Sum Pairs|map-sum-pairs|Medium|强化|设计、字典树、哈希表、字符串|0|
142|421|数组中两个数的最大异或值|Maximum XOR of Two Numbers in an Array|maximum-xor-of-two-numbers-in-an-array|Medium|强化|位运算、字典树、数组、哈希表|0|
143|207|课程表|Course Schedule|course-schedule|Medium|强化|深度优先搜索、广度优先搜索、图、拓扑排序|0|
144|210|课程表 II|Course Schedule II|course-schedule-ii|Medium|强化|深度优先搜索、广度优先搜索、图、拓扑排序|0|
145|310|最小高度树|Minimum Height Trees|minimum-height-trees|Medium|强化|深度优先搜索、广度优先搜索、图、拓扑排序|0|
146|269|火星词典|Alien Dictionary|alien-dictionary|Hard|强化|深度优先搜索、广度优先搜索、图、拓扑排序|1|
147|329|矩阵中的最长递增路径|Longest Increasing Path in a Matrix|longest-increasing-path-in-a-matrix|Hard|强化|深度优先搜索、广度优先搜索、图、拓扑排序|0|
148|133|克隆图|Clone Graph|clone-graph|Medium|强化|深度优先搜索、广度优先搜索、图、哈希表|0|
149|547|省份数量|Number of Provinces|number-of-provinces|Medium|强化|深度优先搜索、广度优先搜索、并查集、图|0|
150|684|冗余连接|Redundant Connection|redundant-connection|Medium|强化|深度优先搜索、广度优先搜索、并查集、图|0|
151|685|冗余连接 II|Redundant Connection II|redundant-connection-ii|Hard|强化|深度优先搜索、广度优先搜索、并查集、图|0|
152|721|账户合并|Accounts Merge|accounts-merge|Medium|强化|深度优先搜索、广度优先搜索、并查集、数组|0|
153|399|除法求值|Evaluate Division|evaluate-division|Medium|强化|深度优先搜索、广度优先搜索、并查集、图|0|
154|990|等式方程的可满足性|Satisfiability of Equality Equations|satisfiability-of-equality-equations|Medium|强化|并查集、图、数组、字符串|0|
155|1319|连通网络的操作次数|Number of Operations to Make Network Connected|number-of-operations-to-make-network-connected|Medium|强化|深度优先搜索、广度优先搜索、并查集、图|0|
156|323|无向图中连通分量的数目|Number of Connected Components in an Undirected Graph|number-of-connected-components-in-an-undirected-graph|Medium|强化|深度优先搜索、广度优先搜索、并查集、图|1|
157|743|网络延迟时间|Network Delay Time|network-delay-time|Medium|强化|深度优先搜索、广度优先搜索、图、最短路|0|
158|1514|概率最大的路径|Path with Maximum Probability|path-with-maximum-probability|Medium|强化|图、数组、最短路、堆（优先队列）|0|
159|787|K 站中转内最便宜的航班|Cheapest Flights Within K Stops|cheapest-flights-within-k-stops|Medium|强化|深度优先搜索、广度优先搜索、图、动态规划|0|
160|1135|最低成本连通所有城市|Connecting Cities With Minimum Cost|connecting-cities-with-minimum-cost|Medium|强化|并查集、图、最小生成树、堆（优先队列）|1|
161|1976|到达目的地的方案数|Number of Ways to Arrive at Destination|number-of-ways-to-arrive-at-destination|Medium|强化|图、拓扑排序、动态规划、最短路|0|
162|1786|从第一个节点出发到最后一个节点的受限路径数|Number of Restricted Paths From First to Last Node|number-of-restricted-paths-from-first-to-last-node|Medium|强化|图、拓扑排序、动态规划、最短路|0|
163|882|细分图中的可到达节点|Reachable Nodes In Subdivided Graph|reachable-nodes-in-subdivided-graph|Hard|强化|图、最短路、堆（优先队列）|0|
164|1631|最小体力消耗路径|Path With Minimum Effort|path-with-minimum-effort|Medium|强化|深度优先搜索、广度优先搜索、并查集、数组|0|
165|778|水位上升的泳池中游泳|Swim in Rising Water|swim-in-rising-water|Hard|强化|深度优先搜索、广度优先搜索、并查集、极小化极大|0|
166|417|太平洋大西洋水流问题|Pacific Atlantic Water Flow|pacific-atlantic-water-flow|Medium|强化|深度优先搜索、广度优先搜索、数组、矩阵|0|
167|261|以图判树|Graph Valid Tree|graph-valid-tree|Medium|强化|深度优先搜索、广度优先搜索、并查集、图|1|
168|2101|引爆最多的炸弹|Detonate the Maximum Bombs|detonate-the-maximum-bombs|Medium|强化|深度优先搜索、广度优先搜索、图、几何|0|
169|332|重新安排行程|Reconstruct Itinerary|reconstruct-itinerary|Hard|强化|深度优先搜索、图、数组、字符串|0|
170|753|破解保险箱|Cracking the Safe|cracking-the-safe|Hard|强化|深度优先搜索、图、字符串、欧拉回路|0|
171|1462|课程表 IV|Course Schedule IV|course-schedule-iv|Medium|强化|深度优先搜索、广度优先搜索、图、拓扑排序|0|
172|815|公交路线|Bus Routes|bus-routes|Hard|强化|广度优先搜索、数组、哈希表|0|
173|909|蛇梯棋|Snakes and Ladders|snakes-and-ladders|Medium|强化|广度优先搜索、数组、矩阵|0|
174|1192|查找集群内的关键连接|Critical Connections in a Network|critical-connections-in-a-network|Hard|强化|深度优先搜索、图、双连通分量|0|
175|1557|可以到达所有点的最少点数目|Minimum Number of Vertices to Reach All Nodes|minimum-number-of-vertices-to-reach-all-nodes|Medium|强化|图|0|
176|802|找到最终的安全状态|Find Eventual Safe States|find-eventual-safe-states|Medium|强化|深度优先搜索、广度优先搜索、图、拓扑排序|0|
177|997|找到小镇的法官|Find the Town Judge|find-the-town-judge|Easy|强化|图、数组、哈希表|0|
178|797|所有可能的路径|All Paths From Source to Target|all-paths-from-source-to-target|Medium|强化|深度优先搜索、广度优先搜索、图、回溯|0|
179|886|可能的二分法|Possible Bipartition|possible-bipartition|Medium|强化|深度优先搜索、广度优先搜索、并查集、图|0|
180|785|判断二分图|Is Graph Bipartite?|is-graph-bipartite|Medium|强化|深度优先搜索、广度优先搜索、并查集、图|0|
181|31|下一个排列|Next Permutation|next-permutation|Medium|冲刺|数组、双指针|0|
182|48|旋转图像|Rotate Image|rotate-image|Medium|冲刺|数组、数学、矩阵|0|
183|54|螺旋矩阵|Spiral Matrix|spiral-matrix|Medium|冲刺|数组、矩阵、模拟|0|
184|59|螺旋矩阵 II|Spiral Matrix II|spiral-matrix-ii|Medium|冲刺|数组、矩阵、模拟|0|
185|240|搜索二维矩阵 II|Search a 2D Matrix II|search-a-2d-matrix-ii|Medium|冲刺|数组、二分查找、分治、矩阵|0|
186|74|搜索二维矩阵|Search a 2D Matrix|search-a-2d-matrix|Medium|冲刺|数组、二分查找、矩阵|0|
187|33|搜索旋转排序数组|Search in Rotated Sorted Array|search-in-rotated-sorted-array|Medium|冲刺|数组、二分查找|0|
188|81|搜索旋转排序数组 II|Search in Rotated Sorted Array II|search-in-rotated-sorted-array-ii|Medium|冲刺|数组、二分查找|0|
189|153|寻找旋转排序数组中的最小值|Find Minimum in Rotated Sorted Array|find-minimum-in-rotated-sorted-array|Medium|冲刺|数组、二分查找|0|
190|154|寻找旋转排序数组中的最小值 II|Find Minimum in Rotated Sorted Array II|find-minimum-in-rotated-sorted-array-ii|Hard|冲刺|数组、二分查找|0|
191|4|寻找两个正序数组的中位数|Median of Two Sorted Arrays|median-of-two-sorted-arrays|Hard|冲刺|数组、二分查找、分治|0|
192|162|寻找峰值|Find Peak Element|find-peak-element|Medium|冲刺|数组、二分查找|0|
193|34|在排序数组中查找元素的第一个和最后一个位置|Find First and Last Position of Element in Sorted Array|find-first-and-last-position-of-element-in-sorted-array|Medium|冲刺|数组、二分查找|0|
194|69|x 的平方根|Sqrt(x)|sqrtx|Easy|冲刺|数学、二分查找|0|
195|50|Pow(x, n)|Pow(x, n)|powx-n|Medium|冲刺|递归、数学|0|
196|166|分数到小数|Fraction to Recurring Decimal|fraction-to-recurring-decimal|Medium|冲刺|哈希表、数学、字符串|0|
197|172|阶乘后的零|Factorial Trailing Zeroes|factorial-trailing-zeroes|Medium|冲刺|数学|0|
198|204|计数质数|Count Primes|count-primes|Medium|冲刺|数组、数学、枚举、数论|0|
199|739|每日温度|Daily Temperatures|daily-temperatures|Medium|冲刺|栈、数组、单调栈|0|
200|10|正则表达式匹配|Regular Expression Matching|regular-expression-matching|Hard|冲刺|递归、字符串、动态规划|0|
`.trim();

export const hot200Problems: Hot200Problem[] = catalog
  .split("\n")
  .map((line) => {
    const [
      rank,
      questionNumber,
      title,
      titleEn,
      slug,
      difficulty,
      stage,
      tags,
      paidOnly,
      localTopicId,
    ] = line.split("|");
    return {
      rank: Number(rank),
      questionNumber: Number(questionNumber),
      title,
      titleEn,
      slug,
      difficulty: difficulty as Difficulty,
      tags: tags.split("、").filter(Boolean),
      stage: stage as Hot200Stage,
      paidOnly: paidOnly === "1",
      localTopicId: bankTopicIdBySlug.get(slug) ?? localTopicId ?? undefined,
    };
  });

export function getHot200Problem(questionNumber: number) {
  return hot200Problems.find(
    (problem) => problem.questionNumber === questionNumber,
  );
}
