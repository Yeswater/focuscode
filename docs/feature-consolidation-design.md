# FocusCode 功能整合与信息架构优化设计

> 目标：解决 Hot 200 与 LeetCode 的功能重叠、手撕 / LeetCode / 牛客三个编辑区的重叠，并系统性地收敛其他重复页面、重复状态和重复入口。

## 实施结论

本次按以下边界落地，避免把“题源”“题单筛选”“练习方式”混成平行产品：

- 主导航收敛为 **今日 / 题库 / 速查 / 模拟面试 / Agent**。
- `题库` 内按题源切换 **LeetCode / 牛客**；**Hot 200 是 LeetCode 的题单筛选项**，不是独立页面，也不是与 LeetCode 并列的题单或 collection。
- 同一道规范题目只有一个工作区标签 `problem:<canonicalId>`；精练、模拟、LeetCode、牛客模式复用该标签、草稿、进度和笔记。
- 三个工作区共用 `CodeWorkbench` 外壳与草稿迁移；讲解 / 图文 / 视频 / 笔记收敛到 `MaterialsDrawer`。
- 进度与笔记统一写入规范题目身份；旧 `hot200Progress`、`solvedIds`、`archivedNotes` 在加载时迁移。

## 1. 我的理解

当前的问题不是“页面数量多”，而是把三个本来正交的维度绑成了三套平行产品：

| 维度 | 回答的问题 | 系统里的现状 |
| --- | --- | --- |
| 题单 / 题源 | 练什么、按什么路线练 | `Hot 200`、`LeetCode`、`牛客` 各自是一个带列表的顶级入口 |
| 练习方式 / 判题环境 | 怎么练、在哪里判 | `限时手撕`、`LeetCode 工作区`、`牛客工作区` 各自实现了一套编辑器 |
| 学习资料 | 看什么讲解、记什么笔记 | 结构化题解、图文教程、视频、Agent 回答、归档笔记散落在多个入口 |

这导致三个直接后果：

1. **同一道题被当成多个对象。** `two-sum` 同时存在于本地题库、LeetCode 和 Hot 200 目录中，但草稿、进度、笔记各存各的。用户在 Hot 200 行里要先做一次系统内部选择：点“本地手撕”还是“LeetCode 刷题”（`src/components/Hot200View.tsx:402`、`:422`）。
2. **能力随入口被切断。** 图文讲解、视频、AI Agent、归档笔记只接在本地 `TrainingWorkspace` 上；从 LeetCode / 牛客工作区进来就看不到，哪怕题目就是同一道 Hot 200。
3. **统计口径互相打架。** 首页“已通过”、侧边栏“面试就绪度”、LeetCode 页面“已解”、Hot 200 完成百分比分别来自四套状态，数字对不上。

核心判断：

- **Hot 200 是 LeetCode 的题单筛选项，不是平台，也不是独立页面。** 它保留 LeetCode 的题源与顺序 / 阶段信息，复用 LeetCode 工作区；映射到本地内容的题目可再切到精练模式，而不是在列表页并列“本地手撕 / LeetCode 刷题”两个入口。
- **LeetCode / 牛客不是题单，而是题源 + 官方判题器。** 它们提供广度、真实提交与平台状态。
- **“手撕”不是页面，而是练习方式。** 它应该存在于工作区里，而不是导航栏里一个点了就按推荐直接开题的按钮。
- **一个题目只应有一个规范身份、一份草稿、一条进度、一处笔记。** 题单是题目的视图，判题器是工作区的适配器。

合理的冗余要保留：侧边栏 / 顶部标签 / 命令面板 / 最近页面都是同一批目的地的不同入口，这是效率设计；真正要消除的是“多个实现、多个事实源”。

## 2. 系统里还有哪些重复

### 2.1 题目列表与入口

| 重复项 | 位置 | 问题 | 整合方向 |
| --- | --- | --- | --- |
| 三套题目列表页 | `Hot200View.tsx`、`LeetCodePage.tsx`、`NowCoderPage.tsx` | 都有搜索框、难度筛选、状态筛选、分页、空状态、笔记入口；LeetCode 与牛客甚至直接复用 `leetcode-page` / `lc-*` 样式类，但逻辑各写一遍 | 合并为“题库”页并按 LeetCode / 牛客切换题源；Hot 200 收进 LeetCode 题单筛选，由 `LeetCodePage` 本地过滤，不再单独占页 |
| Hot 200 每行两个平级主操作 | `Hot200View.tsx:402`、`:422` | 把“用本地判题还是平台判题”这个实现细节暴露给用户，还会把同一道题开成不同标签 | 列表只保留一个主操作；从 Hot 200 进入 LeetCode 工作区，若映射本地内容则在同一个题目标签内切到精练模式 |
| 全局搜索与列表搜索重叠 | `CommandPalette` vs 三个列表的搜索框 | 全局 `⌘K` 搜 200 题、页面、速查；列表搜索只筛当前列表。功能本身不重复，但定位没有说清 | 保留两者并明确分工：`⌘K` 是“跳转”，列表搜索是“筛当前题单” |
| 动作型页面占据顶级导航 | `lib/navigation.ts:15` 的“限时手撕”、`:18` 的“讲解工坊” | “手撕”点进去只是用今日推荐开一道题，与首页主 CTA 重复；“讲解工坊”本质是视频生成控制台，不是每天会访问的目的地 | 从主导航移除；“手撕”作为首页 / 题单 / 工作区动作；视频生成收进题目资料抽屉，批量缓存管理收进设置 |
| 题目在多个入口重复出现 | 首页推荐、到期复习、今日计划、Hot 200、LeetCode 的 Hot 200 标记、`⌘K` | 同一题被多种卡片和列表重复呈现，但没有共享统一状态，用户不知道从哪里继续 | 所有入口指向同一个 `problemId` 与同一个工作区标签；已打开的题再次进入时切换模式而不是新开一份 |

### 2.2 编辑区与判题工作区

三个工作区文件合计约 3000 行：`TrainingWorkspace.tsx`（1243 行）、`NowCoderWorkspace.tsx`（1159 行）、`LeetCodeWorkspace.tsx`（672 行）。大量内容是复制的：

| 重复能力 | 现状 | 影响 |
| --- | --- | --- |
| 编辑器外壳 | 三处各自实现窗口圆点、文件标签、字号缩放、放大 / 还原、重置按钮 | 改动要改三遍，行为已经出现细节差异 |
| 字号偏好 | `focuscode.editor.fontSize`、`focuscode.lc.editorFontSize`、`focuscode.nc.editorFontSize` 三套键、三份 clamp | 用户每换一个工作区都要重新调字号 |
| 快捷键 | 三处各自监听 `⌘J`、`⌘±`、`⌘0`、`⌘Enter`（`TrainingWorkspace.tsx:270`、`LeetCodeWorkspace.tsx:129`、`NowCoderWorkspace.tsx:255`） | 规则可能漂移；全局与局部快捷键容易冲突 |
| 代码草稿 | 本地按 `topicId + mode`（`focuscode.editor.draft.practice.<id>`）、LeetCode 按 slug、牛客按 uuid，各自持久化 | 同一道题在精练、模拟、LeetCode、牛客下最多出现四份互不相通的草稿 |
| 题面渲染 | `ProblemStatement`、`.lc-problem-html`、`.nc-problem-html` 三套 | 排版、链接安全、样例展示不一致 |
| 测试输入 | LeetCode 单输入；牛客自测输入 + 预期输出；本地固定用例 | 可以统一为“测试区 slot + 判题适配器”，而不是三套页面 |
| 动作栏与运行结果 | 三处各自实现 run / submit、控制台折叠、结果 badge、空状态 | `RunConsole` 应该是同一个组件 |
| 训练外壳 | `TrainingWorkspace` 同时承担精练、模拟两种模式，内部大量条件分支 | 模拟模式与精练共享编辑区，但参考解锁、计时、步骤锁定逻辑混在一起 |

结论：不是保留三个工作区再抽几个公共组件，而是**一个 `ProblemWorkspace` 外壳 + 三种模式 + 三个判题适配器**。本地、LeetCode、牛客的差异只留在适配器里。

### 2.3 进度、状态与统计

这是重叠里最隐蔽、也最该先修的部分。

| 状态来源 | 写入位置 | 被谁使用 | 问题 |
| --- | --- | --- | --- |
| `snapshot.progress[topicId]` | `recordSubmission`、`completeTraining`、`markReviewed` | 首页推荐、今日计划、到期复习、就绪度、`⌘K` | 只认本地 `topics` 的 id |
| `snapshot.hot200Progress[questionNumber]` | `setHot200Status` | Hot 200 列表状态、完成百分比 | 按题号另存一份，优先级高于 `progress`，可覆盖出“手工标已过但实际没练”的矛盾状态 |
| `leetcodeSync.solved / attempted / overview` | 只读 `useLeetCodeSync` 缓存 | LeetCode 页头部、Hot 200 的“平台已过”筛选和 chip | 不进入本地掌握度、复习、推荐 |
| 牛客远端题目状态 | 牛客列表接口 | 牛客列表筛选 | 完全不留存、不参与任何本地统计 |
| `snapshot.submissions` / `sessions` | 本地训练与远端判题都会写 | Agent 上下文、今日专注、连续天数 | 远端提交用 `remote:<slug>`、`nowcoder:<uuid>` 作为 `topicId` 写进 `progress`（`LeetCodeWorkspace.tsx:213`、`NowCoderWorkspace.tsx:365`），这些 id 不在 `topics` 中，进度函数直接忽略 |
| `solvedIds`、`failedReviewIds`、`streakDays`、`totalFocusSeconds` | 多处写入 | 首页“已通过”、Agent、状态栏 | 多数可从 `progress` / `sessions` 推导，属于冗余缓存；`solvedIds` 还会把 `remote:` / `nowcoder:` 伪 id 算进“已通过” |
| `bookmarks` | `toggleBookmark` | 无 UI 使用 | 死状态；收藏实际散落在 LeetCode 收藏夹与牛客收藏里 |

结果：

- 同一道 `two-sum` 在 Hot 200 点“本地手撕”通过，和在 LeetCode 工作区通过，写入的是两个不同的 key；前者影响推荐与复习，后者只影响 LeetCode chip。
- 首页“已通过 N 题”可能把远端伪 id 算进去；面试就绪度只算 200 道本地题；LeetCode 页显示平台全量已解数；Hot 200 百分比又看手工状态。
- `snapshot.notes`（复盘输入框）与 `snapshot.archivedNotes`（Agent 归档）是两套笔记：复盘笔记只在训练页显示，归档笔记只在题解弹窗显示，互不可见；`snapshot.notes` 还只被 `⌘K` 的关键词顺带搜索。

### 2.4 讲解、视频与笔记

| 重复项 | 位置 | 问题 |
| --- | --- | --- |
| 结构化讲解出现 4 次 | `TrainingWorkspace.tsx:920`、`:973`、`:1061`、`:1102` 四个步骤都重新渲染 `ProblemStatement`，并在 explain / review 重复展示思路、复杂度、易错点、口述稿 | 同一内容反复渲染；步骤切换时左侧题面闪动，状态难以保持 |
| 视频有两套生成 / 预览 UI | `PlatformView.tsx`（讲解工坊）与 `VideoLessonModal.tsx` | 都调用 `requestVideoRender`、保存视频、展示占位与生成按钮；一个只有本机视频 + 分镜，一个有 B 站 + 本机缓存，入口分裂 |
| 题解来源过多且无层级 | 内置 `approachSteps / oralPitch / pitfalls / followUps`、`VisualTutorialModal` 四章图文、VideoLessonModal、Agent 回答与 `getReference` 工具、归档笔记、外链 LeetCode 题解 | 用户不知道“讲解”在哪一个；内容其实是同一道题的互补媒介，应有一个统一“资料”入口 |
| 图示有三处 | 图文教程 modal、Agent 对话里的 draw.io 图、归档笔记里的图 | 都是 draw.io，但分散在三个容器里 |

### 2.5 账号与同步

| 位置 | 承担的事 |
| --- | --- |
| 设置 → 账号与同步 | 两个平台的登录、恢复、退出、凭据状态 |
| 侧边栏底部 | 只展示“主账号”（LeetCode 优先，否则牛客），点击进设置 |
| LeetCode 列表头部 | 登录 CTA、平台统计、每日打卡、同步错误 |
| 牛客列表头部 | 账号 chip、退出、登录 / 恢复、登录 busy 状态 |
| 牛客工作区头部 | 又一套登录 / 恢复 / 重登按钮与提示 |
| Hot 200 列表 | 依赖 LeetCode 同步 chip，但未连接时没有任何账号入口 |

账号管理应该只有一套：全局 `AccountMenu`（两个账号一目了然）+ 设置里的凭据管理；页面与工作区只保留与当前动作直接相关的上下文门槛（如“登录 LeetCode 后可提交”），不重复渲染账号卡片与退出按钮。

### 2.6 页面元数据与标签模型

- 同一个视图的 label / icon / title 至少维护了 5 份：`lib/navigation.ts`、`lib/command-search.ts` 的 `pageEntries`、`WindowTabs.tsx` 的 `iconByView`、`RecentPagesModal.tsx` 的 `iconByView/labelByView`、`lib/app-tabs.ts` 的标题 switch。
- `AppView` 把“列表”和“工作区”混在同一层：`leetcode` 既可以是列表也可以是 `leetcodeTarget` 工作区，`practice` 直接就是工作区，`hot200` 是列表，`library` 是工具页。`tabIdForLocation` 因此产生 `leetcode:problem:two-sum`、`practice:guided:two-sum` 两个标签 id，同一道题可以同时开两份。
- `types.ts` 中 `AppView` 有 9 个值，对应 9 个侧边栏入口；整合后应只表达“稳定目的地”，工作区是题目的子视图而非和题库并列的频道。

### 2.7 数据文件层面的重复

- `src/data/hot200.ts` 的 `catalog` 重新写了 200 行的题号、中英文标题、slug、难度、标签、阶段、会员标记；这些字段在 `src/data/problemBank.generated.json`（经 `localProblems.ts` 转成 `topics`）中已有一份。实际比对：200 条全部能映射，`title / difficulty / tags / stage` 差异均为 0。
- `src/data/legacyTopics.ts` 是早期 10 题的遗留数据，仅被 `localProblems.ts` 当作题面、追问等字段的旧种子；应把需要的字段并入题库生成数据或迁移映射，避免长期并行。
- `hot200Progress`、`bookmarks`、`saveNote`、`markReviewed` 等接口已没有实际 UI 消费者或与主流程重复，属于可清理的遗留状态。

## 3. 目标模型

### 3.1 三层对象

```
Problem（规范题目，唯一身份）
   ├── 被 Collection（题单/视图）引用：Hot 200、LeetCode 全量、牛客题单、我的收藏、有笔记、到期复习
   ├── 挂载 Materials（本地内容）：题面摘要、判题用例、结构化题解、图文、视频、AI 笔记
   └── 拥有 Progress（学习状态）+ Notes（笔记）+ Drafts（草稿）

PracticeSession（一次练习）
   ├── problemId
   ├── mode: guided（精练）/ mock（模拟）/ platform（平台提交）
   └── judge adapter: local / leetcode / nowcoder
```

关键约束：

1. **规范身份唯一。** 以 LeetCode slug 的 `leetcode:<slug>` 作为 LeetCode 系题目的规范 id；牛客使用 `nowcoder:<uuid>`。Hot 200 的 200 道题都映射到 `leetcode:<slug>`（注意现有 3 个 `topicId` 与 slug 不同：`binary-tree-level-order`、`longest-substring`、`kth-largest`，统一用 slug 作为规范 id，`topicId` 作为本地内容别名保留）。
2. **Hot 200 是 LeetCode 内的题单筛选。** 保留 rank / stage / 顺序 / 是否付费等策展信息，作为 LeetCode 题源下的一种列表筛选；它不是顶级页面，也不是与 LeetCode 并列的 collection。题目字段从题库生成数据读取，不再手写第二份。
3. **模式与判题器分离。** 精练、模拟都是本地内容模式；平台模式绑定到来的题源。一个题可以同时拥有本地精练和平台提交两种能力，它们写同一条 `Progress`，只是 `platformStatus` 字段不同。

### 3.2 进度数据模型

建议把“事件”和“投影”分开：

```ts
type ProblemId = `leetcode:${string}` | `nowcoder:${string}`;

type ProblemProgress = {
  // 本地学习掌握度：驱动推荐、复习、就绪度
  local: {
    status: "new" | "learning" | "reviewing" | "mastered";
    attempts: number;
    passes: number;
    confidence: Confidence | null;
    oralReady: boolean;
    lastPracticedAt: number | null;
    lastPassedAt: number | null;
    nextReviewAt: number | null;
  };
  // 平台事实：只做镜像与展示，不冒充本地掌握
  platforms: {
    leetcode?: "solved" | "attempted";
    nowcoder?: "solved" | "attempted";
  };
};

type AttemptEvent = {
  id: string;
  problemId: ProblemId;
  source: "local" | "leetcode" | "nowcoder";
  mode: "guided" | "mock" | "platform";
  passed: boolean;
  durationSeconds?: number;
  createdAt: number;
};
```

规则：

- 本地运行 / 平台运行 / 平台提交都写 `AttemptEvent`，并关联到规范 `problemId`，不再出现 `remote:...` / `nowcoder:...` 这类只写进 `progress` 的伪 id。
- 平台 AC 更新 `platforms.leetcode = solved`，并计一次 `attempts`；是否推进本地 `status` 由产品规则决定。建议：平台 AC 至少把 `new` 推进到 `learning`，但不自动给 `mastered`；掌握度仍由复盘自评或独立通过确认。这样不会刷高面试就绪度。
- `solvedIds`、`failedReviewIds`、`streakDays`、`totalFocusSeconds` 改为从事件与 `progress` 计算的选择器结果，不再持久化多份。
- 删除 `hot200Progress`：Hot 200 的“未开始 / 在练 / 已通过”直接读 `local.status`；页面上可以额外提供“按平台已过筛”，但那是筛选维度，不是第二套状态。历史手工状态在迁移时转成一条 `manual` 事件或合并进 `local.status`。
- 收藏统一为题目上的一个 `favorite`（本地收藏为规范，平台收藏通过适配器尽力镜像）；`bookmarks` 与平台收藏并存的问题随之消失。

### 3.3 笔记模型

```ts
type ProblemNote = {
  id: string;
  problemId: ProblemId;
  kind: "reflection" | "solution" | "ai";
  title?: string;
  content: string;
  diagrams?: ArchivedSolutionDiagram[];
  sessionId?: string;
  createdAt: number;
  updatedAt: number;
};
```

- `snapshot.notes[topicId]` 的一次复盘文字迁移为 `kind: "reflection"`；`archivedNotes` 迁移为 `kind: "solution" | "ai"`（保留原 diagrams 与 sessionId）。
- 一道题只有一份笔记列表，按时间展示；训练页复盘框编辑当次 reflection，资料抽屉展示全部笔记与图示。
- 迁移幂等：同一个 id 只迁移一次；保留旧字段一个版本周期以便回滚，读取优先新结构。

## 4. 目标信息架构

### 4.1 导航收敛为 5 个目的地

| 保留 | 职责 | 变化 |
| --- | --- | --- |
| **今日** | 今日计划、推荐、到期复习、学习摘要、继续上次练习 | 保持首页定位；去掉与题库重复的统计口径 |
| **题库** | 先切题源，再筛选或检索题目 | 顶部切换 LeetCode / 牛客；Hot 200 作为 LeetCode 页内的题单筛选，不单独占入口 |
| **速查** | 11 类题型模板与识别信号 | 保持 |
| **模拟** | 选时长与题目，进入锁定参考的模拟面试 | 保留为仪式型入口；其内容仍是同一个工作区的 mock 模式 |
| **Agent** | 对话、工作区、会话 | 保持；扩展为能读取任意平台题目的上下文 |

移除的顶级入口：

- **LeetCode / 牛客** → 收敛为“题库”的两个题源页签；**Hot 200** → 收敛为 LeetCode 题源里的题单筛选项，不再保留独立页面或并列 collection。
- **限时手撕** → 变成“今日开始手撕”“题目行开始练习”“继续上次练习”这几个动作，不再占一个导航位。
- **讲解工坊** → 视频生成与分镜并入工作区的“视频”资料页签；批量预渲染 / 清理缓存放在设置 → 数据与存储。它现在的页面形态只是内容生产控制台，不是学习目的地。

### 4.2 统一“题库”页

```
┌ 题库 ──────────────────────────────────────────────────────────────┐
│ [LeetCode] [牛客]                 来源切换与说明                     │
├────────────────────────────────────────────────────────────────────┤
│ 题单筛选：全部题目 / Hot 200 题单 / 算法 / 数据库 ...                │
│ 搜索 / 难度 / 完成状态 / 排序                                       │
│ ────────────────────────────────────────────────────────────────── │
│ #1  两数之和   简单  Hot 200 #1 · 数组 哈希表        [打开题目 ▸]    │
│ #2  移动零     简单  Hot 200 #2 · 数组 双指针                      │
│ ...                                                                │
│ 分页 / 结果统计 / 空状态                                             │
└────────────────────────────────────────────────────────────────────┘
```

- **一个题库页面壳**：`ProblemsView` 统一题源切换与说明，当前只渲染一个题源；`LeetCodePage` 与 `NowCoderPage` 保留各自远端查询与分页能力。选择 `Hot 200 题单` 时，`LeetCodePage` 跳过远端列表查询，直接对 `hot200Problems` 做搜索、难度、平台完成状态筛选与本地分页。
- **统一行模型**：`ProblemRow` 只接收 `ProblemSummary`：编号、标题、难度、标签、所属题单、本地掌握状态、平台状态、笔记数、是否有本地内容。来源差异变成 badge / 文案，不再变成并列按钮。
- **唯一主操作**：每行只有“打开题目”。LeetCode（包括 Hot 200 筛选）默认进入 LeetCode 平台模式，牛客进入牛客模式；映射到本地内容的 LeetCode 题可在同一个标签内切到“本地精练”，而不是在列表页先做选择。
- **题单头部只放题单自己的信息**：LeetCode 集合头部保留平台概览（已解、连胜、每日一题、打卡）并明确标注“LeetCode 平台数据”；牛客集合头部保留题单目录与刷新。账号状态不在这里管理。
- `⌘K` 与题库搜索：`⌘K` 保留“跨题源、跨页面、跨题型”的跳转，并补上规范 `problemId` 的来源；题库搜索只筛当前 LeetCode 题单（含 Hot 200）或当前牛客题单。二者文案和占位符区分开。

### 4.3 统一“题目工作区”

```
┌ ← 题库   两数之和  [简单] [Hot 200 · 入门]   [精练|平台提交]  资料 笔记 收藏 原题 ┐
├──────────────────────┬───────────────────────────────────────┬──────────────────┤
│ ProblemPane          │ CodeWorkbench（共享）                   │ TrainingCoach    │
│ 题面 / 样例 / 约束    │  编辑器（JavaEditor / 纯文本）           │ 仅精练 & 模拟     │
│ 来源与平台提示        │  测试区（适配器 slot）                   │ 步骤 / 参考 / 复述 │
│                      │  动作栏（运行 / 提交）                    │ （模拟时锁定）     │
│                      │  RunConsole（统一结果视图）               │                  │
└──────────────────────┴───────────────────────────────────────┴──────────────────┘
                                     右侧滑出：资料（结构化讲解 / 图文 / 视频） + 笔记
```

组件与职责：

| 组件 | 职责 | 替换掉 |
| --- | --- | --- |
| `ProblemWorkspace` | 标签身份、布局、模式切换、资料 / 笔记抽屉 | 三个 workspace 页面外壳 |
| `ProblemPane` | 按统一 `NormalizedProblem` 渲染题面 / 样例 / 约束 / 来源提示 | `ProblemStatement` + `.lc-problem-html` + `.nc-problem-html` 三套 |
| `CodeWorkbench` | 编辑器 chrome、字号、放大、重置、草稿加载、`⌘J` / `⌘±` / `⌘Enter`、测试区与动作栏插槽、`RunConsole` | 三处复制的编辑器与快捷键、三套字号键、四套草稿键 |
| `TrainingCoach` | 四步导航、读题澄清、口述参考解锁、复盘评分 | `TrainingWorkspace` 内的步骤分支 |
| `MaterialsDrawer` | 讲解 / 图文 / 视频 / 笔记四个页签；统一挂载在题目上 | `VisualTutorialModal`、`VideoLessonModal`、`SolutionNotesModal`、`PlatformView` 的分散入口 |

判题适配器接口（示意）：

```ts
type JudgeAdapter = {
  source: "local" | "leetcode" | "nowcoder";
  load(problemId: ProblemId): Promise<NormalizedProblem>;
  actions: Array<"run-local" | "run-sample" | "submit">;
  capabilities: {
    localCases: boolean;
    selfTestOutput: boolean;
    languages: boolean;
    submissionHistory: boolean;
    favoriteSync: boolean;
  };
  execute(action: "run-sample" | "submit", input: JudgeInput): Promise<JudgeResult>;
  loadHistory?(problemId: ProblemId): Promise<SubmissionRecord[]>;
};
```

- **本地适配器**：固定用例，一次运行全部用例，返回逐用例 diff；写入本地 `AttemptEvent`。
- **LeetCode 适配器**：平台题面 HTML、`运行输入`、运行样例 / 提交、轮询结果、收藏、平台状态刷新。
- **牛客适配器**：公开题面、结构化样例、语言选择、自测输入 + 预期输出、自测 / 提交、提交历史、恢复上次 / 通过代码、收藏。

统一规则：

1. **一个题目一个标签**：标签 id 为 `problem:<canonicalId>`；在标签 location 里记录当前 mode 与 step。从题库或 Hot 200 再次打开同一题时，激活已有标签并切到对应 mode，不再出现“本地精练一份 + LeetCode 一份”。
2. **一份草稿，按题目 + 语言存**：`drafts[problemId][language]`。本地精练 → LeetCode 平台模式若模板签名兼容，直接复用同一份 Java 草稿；不兼容时提示并允许“带入当前代码”，而不是静默丢失。模拟模式使用同一份草稿（进入模拟时可选择是否从当前版本开始）。
3. **本地内容与平台能力解耦**：只要题目映射到本地内容，就显示“精练”模式与资料抽屉（图文 / 视频 / 结构化题解）；平台模式保留官方题面与提交动作，同时仍可打开资料 / 笔记。对非 Hot 200 的 LeetCode / 牛客题，资料抽屉只有 AI 讲解入口、笔记与外链题解。
4. **参考内容的解锁规则只属于精练 / 模拟**：精练默认可用；模拟在结束前锁定并在结束后统一解锁；平台模式不假装有“锁定”，直接展示平台题面与提交能力。
5. **草稿 / 运行结果 / 提交记录不丢**：切换模式时只切换能力面板，不销毁组件状态；运行结果保留最近一次 local 与最近一次 platform 结果（或在控制台加来源标签），避免来回切一次就清空。

## 5. 讲解、视频、笔记与账号的整合

### 5.1 一个“资料”入口，四类内容

| 页签 | 内容 | 数据来源 | 说明 |
| --- | --- | --- | --- |
| 讲解 | 结构化思路、步骤、复杂度、口述稿、易错点、追问 | `topic.brief / approachSteps / oralPitch / pitfalls / followUps` | 作为规范讲解；精练的 explain / review 直接复用这里的同一组件；模拟未结束时隐藏 |
| 图文 | 四章图文 + draw.io 预览 / 编辑 / 下载 | `visualTutorials` / `problemTutorials` | 保留与 Agent 图示相同的 draw.io 渲染器 |
| 视频 | B 站优先 + 本机缓存，按需生成 / 重新生成，分镜脚本 | `bilibiliVideos`、`video-client` 与 `VideoMaterialPanel` | 原 `PlatformView` / `VideoLessonModal` 的生成与预览逻辑已收敛到 `VideoMaterialPanel` |
| 笔记 | 当次复盘 + 全部历史笔记 + Agent 归档（含图示） | 统一后的 `notes[problemId]` | 可搜索、可删除；复盘输入框直接写这里 |

### 5.2 “讲解工坊”的去留

- 已删除顶级页面 `PlatformView`（旧 `case "library"`）与独立的 `VideoLessonModal`。
- 视频生成按钮、占位、重新生成、分镜展示已并入 `MaterialsDrawer → 视频` 页签，统一由 `VideoMaterialPanel` 承接。
- 需要批量预热或清理生成缓存时，放到设置 → 数据与存储，不再占用侧边栏。
- `CommandPalette` 中移除 `page:library`，保留“资料”作为题目内的动作（可选）或直接由工作区头部进入。

### 5.3 Agent 与资料的关系

- Agent 标签保留；它不再与“题解模式”并列，而是题目上下文里的助手。
- 从工作区头部“问 Agent”激活或打开 Agent 标签，并把当前规范题目、题面、代码、最新结果作为上下文；这一能力目前只对本地 `TrainingSurface` 开放，应扩到 LeetCode / 牛客。
- Agent 的“归档到题目”写入统一笔记，而不是单独只写 `archivedNotes`；题解列表与工作区笔记页签从同一数据读取。

### 5.4 账号中心

- 侧边栏底部改为 `AccountMenu`：列出 LeetCode 与牛客两个账号的状态、用户名、会员标记，点击进入设置 → 账号与同步；不再只显示“主账号”。
- 设置 → 账号与同步保留全部登录 / 恢复 / 退出 / 凭据状态。
- 页面级只保留上下文门槛组件 `AccountGate`：
  - LeetCode / 牛客集合头部不再放登录 / 退出卡片，只在未登录且某个能力需要登录时出现一行提示（如“登录后可提交与同步平台状态”）。
  - 工作区动作栏旁用短文案说明当前不可用原因，不重复做账号 chip / 退出按钮。
- Hot 200 作为 LeetCode 列表内的题单筛选，平台完成状态直接作为筛选项展示；未连接 LeetCode 时仍可浏览和本地筛选，状态列明确显示“未连接”语义。

## 6. 代码与数据层整合

### 6.1 单一视图注册表

新建 `src/lib/view-registry.ts`（或并入 `navigation.ts`）作为唯一来源：

```ts
type ViewMeta = {
  view: AppView;
  label: string;
  icon: IconName;
  tabTitle(location): string;
  tabId(location): string;
  command?: { subtitle: string; keywords: string[] };
};
```

`navigationItems`、`CommandPalette.pageEntries`、`WindowTabs.iconByView`、`RecentPagesModal` 的 icon / label、`app-tabs.ts` 的 tabTitle / tabId 全部从这里派生，避免新增页面时五处不同步。

调整后的 `AppView` 建议：

```ts
type AppView =
  | "home"        // 今日
  | "problems"    // 题库（problemSource 决定 LeetCode / 牛客；Hot 200 是 LeetCode 内的筛选）
  | "workspace"   // 题目工作区（problemId + mode + step）
  | "mock"        // 模拟设置；激活后渲染 workspace(mock)
  | "patterns"    // 速查
  | "agent";      // Agent
```

相应地 `AppLocation` 用 `{ view: "problems", problemSource: "leetcode" | "nowcoder" }` 与 `{ view: "workspace", problemId, mode, step, ... }` 表达，`tabIdForLocation` 返回 `problems:<source>` 或 `problem:<canonicalId>`。Hot 200 不进入 location 的页面身份，它只是 `LeetCodePage` 的 `category = "hot200"` 本地筛选项。

### 6.2 共享列表基础组件

本次先完成页面级收敛，避免继续保留 `Hot200View` 的第三套列表；后续如需继续抽公共列表壳，可按以下拆分：

- `ProblemListShell`：页面顶部 zone、工具栏 + 列表容器布局
- `ProblemListToolbar`：搜索 + 可选筛选槽
- `ProblemPager`：上一页 / 页码 / 下一页 / 跳页
- `ProblemListState`：loading / error / empty / 重试
- `ProblemRow`：统一行结构与操作区

两个题源 provider 只负责“取数 + 过滤 + 分页 + 行附加信息”，Hot 200 则由 LeetCode 页面本地筛选：

- `leetcodeProvider`：GraphQL 分页、每日一题、平台概览、打卡
- `nowcoderProvider`：题单目录、树形题单、远端状态
- `hot200` 本地筛选：读取 `hot200Problems`，在当前页做关键词 / 难度 / 平台完成状态 / 排序与分页，不发远端列表请求

### 6.3 共享工作区基础

新增 hooks / 组件：

- `useEditorPreferences()`：一套字号（`editor.fontSize`）、缩放快捷键、边界 clamp
- `useProblemDraft(problemId, language)`：规范草稿存储与迁移旧 key
- `useRunShortcut()`：`⌘J`、`⌘Enter` 等统一规则
- `EditorChrome`、`RunConsole`、`EditorActionBar`、`TestCasePanel`

保留并复用 `JavaEditor`（它本身已经只有一份），把外壳和状态管理从三个 workspace 中抽出来。完成后 `LeetCodeWorkspace` / `NowCoderWorkspace` 不再导出页面组件，只保留 `judge/leetcode.ts`、`judge/nowcoder.ts` 适配器与少量专属面板（LeetCode 题面 HTML、牛客语言选择 / 样例 / 历史）。

### 6.4 数据源去重

- `problemBank.generated.json` 作为 200 题的唯一元数据来源（slug、题号、标题、难度、标签、stage、paidOnly、pattern 等）。
- `hot200.ts` 只保留策展字段（rank / stage 顺序 / 来源说明 / 同步时间）；`Hot200Problem` 由 `topics` 投影生成，或生成脚本直接产出，不再手写 catalog。CI 增加校验：Hot 200 的 200 个 slug 全部存在于 bank，且映射唯一（目前实测 200/200 映射，4 个字段差异为 0）。
- `legacyTopics.ts` 中仍有价值的题面 / followUps 字段合入生成数据或一次性迁移，之后删除运行时依赖。
- 清理 `bookmarks` / `toggleBookmark`、`saveNote`、`markReviewed` 等无消费者接口（先确认测试与 Agent 工具没有依赖），以及 `hot200Progress` 的读写路径。

## 7. 迁移与实施顺序

原则：先统一事实源，再抽组件，最后改信息架构。每一步都可独立发版与回滚。

### 阶段 0：规范身份与进度统一（P0，先修数据正确性）

1. 建立 `canonicalProblemId` 与 `topicId ↔ slug ↔ nowcoder uuid ↔ canonicalId` 映射；所有写入改为规范 id。
2. `recordSubmission` / `completeTraining` / 平台提交改为写 `AttemptEvent` + 投影 `ProblemProgress`；远端不再写 `remote:` / `nowcoder:` 到 `progress`。
3. 删除 `hot200Progress` 双写，历史数据迁移；`solvedIds` / `failedReviewIds` / `streakDays` / `totalFocusSeconds` 改为派生选择器。
4. 统一统计出口：`getProblemProgress`、`getCollectionStats`、`getReadiness` 都读同一份投影；为迁移写测试：
   - 同一题在本地精练通过 + LeetCode 通过 → 只有一条 progress、attempts 累加、平台 solved 保留、本地 mastery 不被平台覆盖；
   - 牛客提交不污染 200 题进度；
   - 旧 `hot200Progress` / `remote:` / `nowcoder:` / `solvedIds` 数据迁移后统计一致。

完成标准：首页、状态栏、侧边栏、Hot 200、LeetCode 页对“已通过 / 掌握 / 平台已过”的口径有明确定义且互相一致。

### 阶段 1：抽取共享编辑器与工作区底座（P0，行为不变）

1. 抽 `CodeWorkbench` / `RunConsole` / `useEditorPreferences` / `useProblemDraft` / `useRunShortcut`。
2. 三个 workspace 改为使用共享底座，先保持各自页面与路由不变，视觉与行为不变。
3. 字号键统一为 `editor.fontSize`（读取时兼容旧三键迁移）；快捷键只保留一份实现；草稿迁移到 `drafts[canonicalId][language]`，旧 key 首次读取后迁移。
4. 抽 `ProblemPane` 与统一 `NormalizedProblem`；`ProblemStatement`、LeetCode HTML、牛客 HTML 只保留渲染差异。

完成标准：三处编辑器行为一致，`⌘J` / `⌘±` / `⌘0` / `⌘Enter` 在所有模式下表现一致；删除重复的 clamp 常量与事件监听。

### 阶段 2：合并列表为“题库”与统一工作区入口（P1）

1. 新建 `ProblemsView`：顶部按 **LeetCode / 牛客** 切题源；Hot 200 收进 `LeetCodePage` 的题单筛选，不再出现在独立 collection 或页面中。
2. 移除 `hot200 / leetcode / nowcoder` 三个顶级导航项与旧 `Hot200View`；保留 LeetCode / 牛客数据查询逻辑。
3. 题目行收敛为单一主操作，默认 mode 由题源决定（LeetCode 含 Hot 200 为平台模式，牛客为牛客模式）；进入工作区后可在同一个题目标签内切到精练 / 平台模式。
4. 标签模型改为 `problem:<canonicalId>`；重复打开同题不再产生第二标签；`app-tabs`、`WindowTabs`、`RecentPagesModal` 使用同一 `ViewMeta` 注册表。
5. 移除“限时手撕”导航项：今日页主 CTA、计划项、题库行、继续上次练习承接原本的入口。

完成标准：侧边栏共 5 个目的地（今日 / 题库 / 速查 / 模拟 / Agent）；从 Hot 200 和 LeetCode 打开同一题只有一个标签；同一题切换模式不丢 Java 草稿。

### 阶段 3：资料、视频、笔记与账号收敛（P1→P2）

1. `MaterialsDrawer` 四页签：讲解 / 图文 / 视频 / 笔记；迁移 `VisualTutorialModal`、`VideoLessonModal`、`SolutionNotesModal` 内容；列表现有 `SolutionNotesModal` 仅作为快捷预览保留。
2. 删除 `PlatformView`（讲解工坊）、`VideoLessonModal` 及 `page:library`；视频渲染收敛为 `VideoMaterialPanel`；分镜进入视频页签；缓存管理进设置。
3. 笔记统一为 `notes[problemId]`；迁移 `snapshot.notes` 与 `archivedNotes`；题解列表、工作区、`⌘K` 从同一份读。
4. `AccountMenu` + `AccountGate`：侧边栏显示双账号；删除牛客列表 / 工作区的重复账号卡片；LeetCode 平台概览只出现在 LeetCode 集合头部。
5. Agent 工作区上下文扩展到 LeetCode / 牛客题目；归档写统一笔记。

完成标准：一道题的讲解、图文、视频、笔记都在一个入口；系统里只有一处视频生成实现、一处账号管理入口、一套笔记存储。

### 阶段 4：清理与防回归（P2）

1. `hot200.ts` 元数据去重，接入 CI 校验；移除 `legacyTopics` 运行时依赖。
2. 删除死代码：`bookmarks` / `toggleBookmark`、无消费者的 `saveNote` / `markReviewed`、旧 hot200Progress 读取路径、旧草稿 / 字号键迁移代码（保留一个版本周期）。
3. 更新 `README.md` 与 `docs/` 描述，保持“已实现能力”与新 IA 一致。
4. 可选的后续项：收藏 / 错题跨平台别名映射；题库虚拟滚动；将“模拟面试”进一步并成题库的一个模式（当前保留独立入口以减少改动面）。

## 8. 明确不做 / 保留的冗余

- 不删除侧边栏 / 顶部标签 / `⌘K` / 最近页面中的多入口导航：它们是同一目的地的效率入口，不是重复功能。
- 不合并 LeetCode 平台统计与本地学习统计成一个数字：两者是不同事实，但要分别命名、分别展示，并共享规范题目身份。
- 不强行把牛客题目自动匹配到 LeetCode：从 `nowcoder:<uuid>` 独立身份开始，后续可人工 / 高置信度建立 alias，避免错误合并。
- 不把图文、视频、结构化题解压成一种内容：它们是互补媒介，统一的是入口与底层题目关联，而不是内容本身。
- 不保留“本地手撕 / LeetCode 刷题”并列主按钮：如果产品需要保留平台跳转，把它降级为行内次级链接或工作区模式切换，而不是第二个主 CTA。

## 9. 关键验收清单

- [x] 题库通过 **LeetCode / 牛客** 切题源；Hot 200 只作为 LeetCode 内的题单筛选，不再有独立页面、导航项或并列 collection。
- [x] 同一道题在本地精练与 LeetCode 平台共享规范身份：一条题目进度、一份草稿、一条笔记列表，平台状态继续按平台事实展示。
- [x] 删除“本地手撕 / LeetCode 刷题”双主按钮后，用户仍能到达两种模式；默认模式符合题源，且模式切换可见、可逆。
- [x] 主导航只剩 5 个目的地；`限时手撕` 与 `讲解工坊` 不再占顶级位置。
- [x] 编辑器缩放、`⌘J`、`⌘Enter`、重置、最大化在三种模式一致；字号只存一份设置。
- [x] 讲解 / 图文 / 视频 / 笔记从工作区一个入口可达；视频生成只有一套实现；`PlatformView` 不再渲染。
- [ ] 首页、状态栏、侧边栏、题库集合头部所有“已通过 / 准备度”数字有唯一口径，且能解释平台状态与本地掌握的区别。
- [ ] `hot200Problems` 与题库数据一致性由测试保证；修改一道题元数据只需改一处。
- [x] 旧数据迁移后（`hot200Progress`、`remote:` / `nowcoder:` progress、三套草稿、三套字号、两套笔记）无数据丢失，重复迁移幂等。

## 10. AI 题解入口与 Markdown 文档（实施补充）

在资料抽屉之外增加一个独立的 **AI 题解** 入口，避免 AI 生成的长题解、图示和复盘笔记混在一起：

- **入口**：三个题目工作区顶部提供“AI 题解”按钮并显示篇数；题库列表的 AI 题解标记复用同一个 `SolutionNotesModal`；`MaterialsDrawer → 笔记` 只保留复盘编辑器，并提供跳转到 AI 题解的卡片。
- **数据模型**：沿用统一 `notes[problemId]` 列表，`kind: "ai" | "solution"` 的条目作为 AI 题解，`kind: "reflection"` 仍为复盘。`ArchivedSolutionNote` 增加 `assets: ArchivedSolutionAsset[]`，保存 `data:image/png;base64,...` 资源；旧笔记没有 `assets` 时自动兼容。
- **Markdown 文档**：题解正文是标准 Markdown，图示通过 `![标题](assets/diagram-01-01.png)` 嵌入；Draw.io XML 仍保留为可编辑源，正文中的自动图示区使用 `<!-- focuscode:diagrams:... -->` 标记，重复转换时只替换该区，不覆盖用户正文。
- **Draw.io → PNG**：新归档在保存前调用本地打包的 Draw.io 嵌入协议，按 `pageId` 逐页导出 PNG，再写入资源与 Markdown；转换失败不阻塞正文保存，阅读器会提示待转换页数并支持重试。
- **阅读与导出**：阅读器用受控资源映射渲染 PNG，只解析当前题解保存的 `assets/*.png`，不允许任意本地路径；可导出为把相对图片路径替换成 PNG data URL 的单文件 `.md`。

## 11. 模型选择与速查题解联动（实施补充）

- **模型目录单一来源**：保存 API Key 后由 Node 本机代理或 Tauri 原生层调用 Provider 的 `GET /models`，API Key 始终留在后端 / 系统凭据中；返回的模型列表、上下文窗口、输出上限、输入 / 输出模态、思考档位与工具能力会规范化后持久化，前端只接收公开元数据。
- **官方能力同步**：DeepSeek 以官方 `/models` 字段为准，内置的 `deepseek-flash` / `deepseek-v4-pro` 清单仅作为请求失败或旧配置的兜底；官方新增模型会全部进入模型选择器，已有模型名称、上下文与图片输入能力变化时也会随同步更新。未知模型名在配置读取和迁移时原样保留，不再回退到默认模型。
- **模型选择入口**：Agent 输入框右下角的模型标签改为模型选择器，选项内展示官方名称与能力摘要；切换后写入当前默认模型并同步活动会话。模型设置继续负责 API Key、Provider、接口地址与“刷新模型列表”，未配置时输入框仍保留“配置模型”引导。
- **速查题解联动**：速查页按 `PatternGuide.topicIds → topic → canonicalProblemId` 聚合 `snapshot.notes` 中的 AI 题解，复用 `SolutionNotesModal` 作为唯一阅读入口；侧栏显示题型题解数量，详情页展示关联题目与最新题解摘要，并保留“开始同类题”作为无题解时的下一步。
