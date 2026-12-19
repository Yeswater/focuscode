# LeetCode CN 集成调研与题单 400 故障复盘

> 调研时间：2026-12-19。所有结论均来自 `leetcode.cn` 线上实测（桌面端真实登录态，普通非 VIP 账号）与站点当前前端脚本中的 GraphQL 文档；接口未公开，字段可能随站点升级变化。

## 1. 截图中的问题

**现象**：外部题库 → 「LeetCode 同步与提交」显示已连接账号，但题单为空（`显示 0 题 · 公开列表 0 题`），并出现：

```text
LeetCode HTTP 400: {"errors":[{"message":"Cannot query field \"translatedName\" on type \"CommonTagNode\"."}]}
```

**根因**：`src/lib/leetcode-client.ts` 的 `fetchProblems` 查询写成了：

```graphql
topicTags { name nameTranslated translatedName }
```

LeetCode CN 的 `problemsetQuestionList.questions.topicTags` 返回类型是 `CommonTagNode`，只有 `name`、`slug`、`nameTranslated`、`id`，没有 `translatedName`。GraphQL 在进入业务逻辑前会校验整条查询，一个字段不存在就整条打回 HTTP 400，所以列表一条都拿不到。这不是账号登录失效，也不是某一道题的数据问题，桌面端和浏览器预览共用这条查询，因此两端同时受影响。

`translatedName` 在 CN 上属于其它节点（例如 `question(titleSlug).topicTags` 的标签节点，以及 `questionOfTodayV2` 里通过别名 `nameTranslated: translatedName` 访问的字段），属于混用 schema / 旧文档字段。

**修复**：

- 删除 `translatedName`，查询改为 `topicTags { name nameTranslated }`，类型与映射只使用 `nameTranslated || name`。
- 新增 `src/lib/leetcode-client.test.ts` 回归测试：锁定题单查询不得出现 `translatedName`，同时校验筛选变量与列表字段映射（标题、标签、付费标记、进度）。
- 用真实会话执行同一条查询：HTTP 200，`total = 4531`，`hasMore = true`，首题「两数之和」标签返回 `["数组", "哈希表"]`。

**教训**：GraphQL 字段在不同节点类型上不通用；跨站（leetcode.com / leetcode.cn）或跨页面复制查询最容易踩坑。后续每接一个查询都应带字段级回归测试，并在真实账号上做一次只读冒烟。

## 1.1 本次实施结果（2026-12-19）

首期已落地的刷题闭环：

- **入口收敛**：LeetCode 与牛客统一收进「题库」并按题源切换；原独立 Hot 200 与「讲解工坊」页面已移除，视频能力进入题目工作区的「资料 · 笔记」抽屉。
- **全量题库**：`problemsetQuestionList` 分页 `limit=50, skip`，可连续浏览 4531 题至末页（末页 31 题）；支持服务端关键词搜索、7 个分类（全部/算法/数据库/Shell/多线程/JavaScript/Pandas）、难度、登录后状态筛选与四种排序；筛选条件与页码会记住。
- **接口选型修正**：线上复测发现 `problemsetQuestionListV2` 当前会忽略 `categorySlug`，且匿名带 `searchKeyword` 会返回「请先注册/登录」；CN 的 V1 `problemsetQuestionList` 则准确支持分类（全部 4531 / 算法 4004 / 数据库 323 / Shell 4 / 多线程 9 / JavaScript 67 / Pandas 338）、匿名搜索、难度、排序与完整分页，并直接返回 `acRate`、`isFavor`、`paidOnly`、`status`。因此首期列表统一使用 V1，`acRate` 从 0–1 归一为百分比展示。
- **每日一题与真实进度**：`questionOfTodayV2` 每日一题卡片；登录后展示已解总数、Easy/Medium/Hard、连胜、`totalActiveDays`；`dailyCheckin` 支持每日打卡；`userProgressQuestionList` 同步已通过/尝试过的全部 slug，列表行与 Hot 200 共用这一状态集合。
- **Hot 200 联动**：Hot 200 现在是 LeetCode 题库中的「Hot 200 题单」筛选项；支持关键词、难度、平台完成状态、排序与本地分页，行内保留 `Hot 200 #rank` 标记，点击后进入按规范题目身份复用的 LeetCode 工作区。
- **工作区**：富文本题面（HTML 消毒后渲染，保留代码块、表格、图片、提示）、自动截取第一组样例输入、Java 语法高亮与补全、字号调节与 `⌘±` / `⌘0`、编辑区放大、草稿按 slug 持久化、`⌘↵` 运行、30 次 / 800ms 判题轮询、`⌘J` 折叠控制台（默认收起）、收藏/取消收藏到 LeetCode 默认收藏夹、题解/原题外链；`paidOnly` 题目只显示会员标记，不读取付费内容。
- **匿名可用**：桌面端无会话时通过原生层匿名请求公开题单与公开题面；浏览器代理的 `/api/leetcode/graphql` 同样允许匿名公开查询；提交、打卡、收藏仍要求登录。

首期未接入（后续优先级见第 6 节）：官方学习计划（热题 100）、历史提交记录回填与百分位、相关题推荐、收藏夹导入、随机一题、公司题库（受会员限制）、竞赛数据、代码云端同步与批量写操作。

## 2. 当前接入层

| 层 | 位置 | 能力 |
| --- | --- | --- |
| 桌面凭据 | `src-tauri/src/leetcode.rs` + 系统 Keychain | 官方 WebView 登录，读取 `LEETCODE_SESSION`、`csrftoken`，写入系统凭据库 |
| GraphQL 代理 | `leetcode_graphql(query, variables, endpoint)` | 主网关 `/graphql/` 与第二网关 `/graphql/noj-go/`；仅允许这两个固定地址，有会话时自动携带 Cookie 与 `x-csrftoken`，无会话时匿名请求 |
| REST 代理 | `leetcode_rest(pathname, method, body)` | 仅允许 `https://leetcode.cn` 的提交/运行与判题轮询白名单路径及 GET / POST |
| 共享认证服务 | `src-tauri/src/auth.rs` | 独占系统凭据库，桌面命令与 Web 本机代理统一委托；内部入口使用安装级随机令牌与 Host/Origin 校验 |
| 浏览器预览 | `server/platform.ts` | 仅接受明确本地 Origin，并要求安装令牌引导的内存会话与 CSRF Header；经认证服务执行 GraphQL/固定 REST，桌面端未启动时仅保留匿名只读查询 |
| 已接功能 | `src/lib/leetcode-client.ts` | 登录态、全量分页题单、每日一题、进度统计与日历、打卡、题面详情与 Java 模板、运行/提交/判题轮询、默认收藏夹增删 |

**接入新接口的关键前提**：CN 还有第二个 GraphQL 网关 `https://leetcode.cn/graphql/noj-go/`。个人统计类查询（日历、语言分布、竞赛）只在 `noj-go` 可用；当前 Rust 命令只会打主网关，接入时需要给 `leetcode_graphql` 增加受限的 `endpoint` 参数（只允许这两个固定地址，不能接受任意 URL）。

## 3. 只读能力矩阵（已线上验证）

### 3.1 题库浏览

| 能力 | 查询 | 实测结论 | 价值 |
| --- | --- | --- | --- |
| 全量题库 V2 | `problemsetQuestionListV2(filters, limit, searchKeyword, skip, sortBy, categorySlug)` | HTTP 200。`totalLength = 4531`、`finishedLength = 74`、`hasMore = true`；每题目含 `frontendQuestionId`、`titleSlug`、`translatedTitle`、`difficulty`、`paidOnly`、`status`（`TO_DO` / `ATTEMPTED` / `SOLVED`）、`isInMyFavorites`、`acRate`、`frequency`、`topicTags { name slug nameTranslated }` | **P0**：这是站点题库页当前真正在用的查询，比旧查询多了完成总数、收藏状态、频度和服务端搜索/筛选/排序 |
| 服务端搜索 | `searchKeyword` 变量 | `searchKeyword = "两数之和"` 首条命中 1 号题 | **P0**：不再只能拉 50 题在本地过滤 |
| 筛选 | `filters: QuestionFilterInput` | 可用结构：`{ filterCombineType: "ALL", difficultyFilter: { difficulties: ["EASY"] }, statusFilter: { questionStatuses: ["TO_DO"\|"ATTEMPTED"\|"SOLVED"] }, topicFilter: { topicSlugs: ["array"] } }`；EASY 共 1100 题；未做 4456 题；已做 74 题；array 标签 2450 题；EASY + 未做 + array 组合 483 题；`ATTEMPTED` 命中 1 题 | **P0**：难度、状态、标签任意组合，且带真实总数 |
| 排序 | `sortBy: { sortField, sortOrder }` | `sortField` 可用：`FRONTEND_ID`、`AC_RATE`、`DIFFICULTY`、`FREQUENCY`、`CONTEST_POINT`、`LAST_SUBMITTED_TIME`、`SEARCH_SCORE`、`CUSTOM`；`sortOrder` 为 `ASCENDING` / `DESCENDING`；实测 `AC_RATE` 升序、题号降序均生效 | **P1**：按通过率/热度/题号排序 |
| 分页 | `skip` + `limit` | `skip = 3` 正常返回第 4 题起的数据 | **P0** |
| 题库分类 | `problemsetCategoriesV2 { title titleSlug info { titleCn } }` | 返回 `algorithms`（算法）、`database`（数据库）、`shell`、`concurrency`（多线程）、`javascript`、`pandas` | **P1**：分类 Tab，不必只刷算法题 |
| 旧分类题量 | `problemsetQuestionList(categorySlug)` | 全部 4531 / 算法 4004 / 数据库 323 / Shell 4 / 多线程 9 / JavaScript 67 / pandas 338 | **P1** |
| 标签字典 | `questionAllTopicTags { edges { node { name slug translatedName } } }` | 返回 201 个标签（含中文名，部分翻译为 null） | **P1**：标签筛选面板 |
| 随机一题 | `randomQuestionV2(categorySlug, filtersV2, searchKeyword, favoriteSlug)` | 返回 `{ titleSlug }` | **P2**：随机手撕 / 限时挑战抽题 |
| 公司列表 | `questionCompanyTagsV2(limit, offset, keyword, excludeEmpty)` | 返回公司名、slug、题量（字节跳动 1096、亚马逊 681、苹果 57 等） | **P2** |
| 公司筛题 | `companyFilter: { companySlugs: ["bytedance"] }` | 当前非 VIP 账号返回 0 题（无报错，疑似会员限制） | 有 VIP 账号再评估 |

> 实施补充：V2 的字段与筛选能力仍可用于登录态下的高级筛选，但 2026-12-19 匿名复测发现其 `categorySlug` 不生效、`searchKeyword` 要求登录；V1 同时覆盖分类、匿名搜索、排序、`acRate`、`isFavor`、`status` 与全量分页，因此首期列表采用 V1。V1 的状态枚举为 `AC / TRIED / NOT_STARTED`，排序枚举为 `FRONTEND_ID / AC_RATE / DIFFICULTY / FREQUENCY`，客户端在 `fetchLeetCodeProblems` 内完成与界面状态的映射。

### 3.2 题目内容

现有 `question(titleSlug)` 查询之外，实测可额外拿到：

- `similarQuestions`（相关题目 JSON 字符串，两数之和约 4.5KB）
- `topicTags { name slug translatedName }`（注意这里的节点与题单不同，用 `translatedName`）
- `solution { id canSeeDetail }`（是否有题解权限）
- `status`、`likes`、`dislikes`、`hints`、`exampleTestcases`、`enableRunCode`、`enableTestMode`、`judgeType`、`judgerAvailable`、`note`

其中 **`exampleTestcases` 可以直接用来填充「运行样例」输入**（两数之和返回 `[2,7,11,15]\n9\n[3,2,4]\n6\n[3,3]\n6`），比现在写死 `[2,7,11,15]\n9` 通用得多；`similarQuestions` 可以做「相关题推荐 / 变式训练」。

### 3.3 每日一题与打卡

| 能力 | 接口 | 实测 |
| --- | --- | --- |
| 每日一题 | `questionOfTodayV2 { todayRecord { date userStatus question { questionId questionFrontendId titleSlug title translatedTitle difficulty paidOnly topicTags { name slug nameTranslated: translatedName } status isInMyFavorites: isFavor acRate frequency: freqBar } } }` | 成功，当天为 1961「检查字符串是否为数组前缀」，`userStatus = "NOT_START"` |
| 打卡状态 | `userStatus { isSignedIn checkedInToday ... }` | 已登录账号 `checkedInToday = true` |

### 3.4 个人进度与画像

| 能力 | 接口 | 实测 |
| --- | --- | --- |
| 刷题统计 | `userProfileUserQuestionProgressV2(userSlug)` | 成功：已解决 25 简单 / 45 中等 / 4 困难（共 74）；未通过 1 题；各难度击败百分比；总击败 72.6% |
| 做题列表 | `userProgressQuestionList(filters: { skip, limit, questionStatus: "SOLVED"\|"ATTEMPTED", difficulty? })` | 成功：`totalNum = 74`，已尝试 1 题；含 `lastSubmittedAt`、`numSubmitted`、`lastResult`、`questionStatus`、标签 |
| 打卡日历 | `userCalendar(userSlug, year)`（**`noj-go`**） | 成功：`streak = 1`、`totalActiveDays = 1`、`activeYears = [2026, 2025, 2024]`、`submissionCalendar` 为日期到提交数的 JSON 字符串 |
| 语言分布 | `userLanguageProblemCount(userSlug)`（**`noj-go`**） | 成功：Java 71 / MySQL 3 / Python3 1 |
| 最近通过 | `recentACSubmissions(userSlug)`（**`noj-go`**） | 成功：提交 ID、时间戳、题目编号/标题/slug |
| 竞赛数据 | `userContestRanking(userSlug)` + `userContestRankingHistory(userSlug)`（**`noj-go`**） | 查询成功；当前账号未参加过竞赛，两项均为 `null`，接入前需用参赛账号再验证展示 |
| 公开主页 | `userProfilePublicProfile(userSlug)`、`userProfile` 系列 | 成功，含头像、排名、技能标签、语言等级、领域得分等，可按需取用 |

### 3.5 学习计划（重点：热题 100）

`studyPlanV2ProgressDetail(planSlug, id)` 实测对 `top-100-liked` 返回完整数据：

- 计划进行中（`status = "ON_GOING"`），`finishedQuestionNum = 3`，`studyPlanDetail.questionNum = 100`
- `planSubGroups` 按分组给出 100 道题的 `titleSlug` 与状态（`TO_DO` / `PAST_SOLVED`）
- `GetMyStudyPlan`（`studyPlanV2UserProgresses(progressType: "ON_GOING", offset, limit)`）返回当前进行中的计划：`top-100-liked`「LeetCode 热题 100」

其它 slug（`top-interview-150`、`coding-interviews`、`programming-skills`、`sql-free`）当前返回 `null`——该字段只对**已加入**的计划有值，不能据此判断 slug 是否存在。接入时可用 `GetMyStudyPlan` 发现用户已加入的计划，再逐个读取进度。

**价值**：站内 Hot 200 可以展示「LeetCode 官方热题 100 的真实完成度（3/100）」并同步每道题状态；后续还可通过写接口同步完成标记（见第 4 节）。

### 3.6 提交记录与判题详情

| 能力 | 接口 | 实测 |
| --- | --- | --- |
| 单题提交列表 | `submissionList(offset, limit, lastKey, questionSlug, lang, status)` | 成功：返回 `id`、`statusDisplay`、`lang`、`runtime`、`memory`、`timestamp`、`isPending`、`frontendId` 等 |
| 单次提交详情 | `submissionDetail(submissionId: ID!)` | 成功：`code`、`statusDisplay`、`runtimeDisplay`、`memoryDisplay`、`runtimePercentile`、`memoryPercentile`、`passedTestCaseCnt`、`totalTestCaseCnt`、`outputDetail { codeOutput expectedOutput input compileError runtimeError lastTestcase }` |
| REST 判题轮询 | `GET /submissions/detail/{id}/check/`（现有） | 可用，继续用于运行/提交后的轮询 |
| REST v2 轮询 | `GET /submissions/detail/{id}/v2/check/` | 对旧提交返回 HTTP 200 但 body 为 `null`，暂不建议替换 v1 |

**价值**：把提交结果（用时/内存百分位、通过用例数、失败用例）写回 FocusCode 训练记录，比现在只有一行文本更有学习价值；`submissionList` 还能在重装/换机后恢复历史。

### 3.7 收藏夹与题单

| 能力 | 接口 | 实测 |
| --- | --- | --- |
| 我的收藏夹 | `myFavoriteList { myCreatedFavoriteList { favorites { name slug favoriteType isDefaultList ... } } myCollectedFavoriteList { ... } }` | 成功：默认收藏夹「我的收藏」`LKc9cMRa`（1 题），暂无收藏的他人题单 |
| 收藏夹详情 | `favoriteDetailV2(favoriteSlug)` | 成功：名称、描述、题量、是否默认/公开 |
| 收藏夹题目 | `favoriteQuestionList(favoriteSlug, limit, skip, searchKeyword, filtersV2, sortBy)` | 成功：返回题目列表、`totalLength`、`hasMore` |

**价值**：用户可以把自己在 LeetCode 建好的题单/收藏夹导入 FocusCode 作为学习计划；也可以把 FocusCode 里收藏的题一键收藏到 LeetCode（写接口见下）。

### 3.8 题解

- `questionSolutionArticles` / `questionTopicsList`：两数之和 `totalNum = 30947`，首条为 LeetCode 官方题解（`liang-shu-zhi-he-by-leetcode-solution`，赞 4453，评论 4004，带视频标记），其后是编辑精选/高赞题解；字段包含标题、slug、摘要、作者、赞数、标签、`hasVideo`、`byLeetcode`、`isEditorsPick`。
- `questionSolutionOfficialArticle(questionSlug)` 返回 `{ solutionSlug, solutionTopicId }`，可直接定位官方题解。
- 题解**正文**查询 `ugcArticleSolutionArticle` 在当前主网关和 `noj-go` 都报 `Cannot query field`，未能验证正文抓取；建议首期只展示摘要/标题/作者/赞数，并跳转 leetcode.cn 原题解页。

## 4. 写接口（Mutations）

从站点当前前端脚本中提取到 90 个 mutation，下面是与刷题最相关的；Rust 的 `leetcode_graphql` 已携带 Cookie 与 `x-csrftoken`，传输层可直接支持这些请求。

**验证边界**：调研中只实际调用了 `dailyCheckin`（该账号当天已打卡，调用幂等、无副作用）返回 `{ checkedIn: true, ok: true, error: null }`。其余写接口均未在真实账号上执行，参数来自站点前端文档并已确认真实存在；接入时应当由用户显式点击触发。

| Mutation | 参数 | 用途 | 风险与建议 |
| --- | --- | --- | --- |
| `dailyCheckin { checkin { checkedIn ok error } }` | 无 | 每日打卡 | 幂等，已打卡再调无副作用；可做首页「打卡」按钮 |
| `markSolvedQuestion(titleSlug, planSlug)` | 题目 slug、学习计划 slug | 把学习计划里的题目标记为完成 | 只在用户明确绑定计划并点击时调用；返回最新 `finishedQuestionNum` |
| `joinStudyPlan(planSlug, weeklyTaskSchedule: [Int!])` | 计划 slug、每周任务量 | 加入 LeetCode 学习计划 | 会创建计划进度，需要二次确认 |
| `addQuestionToDefaultFavoriteV2(questionSlug)` | 题目 slug | 收藏到默认收藏夹 | 可撤销；配合 `isInMyFavorites` 状态显示 |
| `addQuestionToFavoriteV2(favoriteSlug, questionSlug)` / `removeQuestionFromFavoriteV2(favoriteSlug, questionSlug)` | 收藏夹 slug、题目 slug | 指定收藏夹添加 / 移除 | 可撤销；适合做「收藏到我的题单」弹层 |
| `createEmptyFavorite(description, favoriteType, isPublicFavorite = true, name)` | 名称等 | 新建题单，返回 `favoriteSlug` | 建议显式传 `isPublicFavorite: false`，默认私密更安全 |
| `addFilteredQuestionsToFavorite` / `batchAddQuestionsToFavorite` | 筛选条件或题目列表 | 批量导入题单 | 影响面大，必须预览数量并二次确认 |
| `problemsetUpdateUserCode` | 同步代码输入 | 把代码同步到 LeetCode 云端 | **会覆盖云端保存的代码**，不建议自动调用，最多做手动「同步到 LeetCode」开关 |
| `remarkDailyQuestion(submissionId, date, isWeekly)` | 提交 ID、日期 | 每日一题备注/打卡记录 | 低优先级；需与当前提交绑定 |

站点还有评论、题解点赞、关注、投票、删除题单等 mutation。首期不建议接入与刷题无关的社区写操作，避免风控与误操作。

**写接口设计原则**：

1. 所有写操作只由用户显式点击触发，默认不自动执行（尤其不能自动提交、自动覆盖代码、自动批量收藏）。
2. 操作前显示将影响的对象（哪道题、哪个计划），成功后用服务端返回状态刷新 UI，失败原样显示 `error`。
3. 可撤销的操作（收藏/取消收藏）成对实现；不可撤销或影响大的操作（加入计划、同步代码）加二次确认。
4. mutation 后只失效相关缓存（题单状态、学习计划、进度统计），不要整页重载。

## 5. 暂不可用或有限制的能力

| 项目 | 情况 |
| --- | --- |
| GraphQL introspection | `__schema` 被禁用，返回空错误；只能通过站点脚本 + 线上探测核对字段 |
| `noj-go` 专属查询 | `userCalendar`、`userLanguageProblemCount`、`userContestRankingInfo`、`recentACSubmissions` 在主网关报 `Cannot query field`，必须走 `/graphql/noj-go/` |
| `streakCounter` | 主网关与 `noj-go` 均无此字段，连续天数改从 `userCalendar.streak` 读取 |
| 题解正文 | `ugcArticleSolutionArticle` 字段在当前 schema 不存在，仅列表/摘要/官方题解定位可用 |
| 公司筛题 | 列表可读，但当前非 VIP 账号按公司筛选返回 0 题，疑为会员限制 |
| LeetBook | `leetbookBooks` 只存在于 `noj-go`，且需要完整入参（空 `keyWords` 返回空数组），未继续验证 |
| 付费题 | 题单返回 `paidOnly` 可用于标记；按 FocusCode 现有策略不读取付费题面 |
| 竞赛展示 | 当前账号无参赛记录（`null`），排序/展示逻辑需用有竞赛记录的账号再验证 |
| 频率/contestPoint | 普通账号的 `frequency`、`contestPoint` 为 `null`，不能当必有字段用 |

## 6. 建议实施路线

### P0：直接提升刷题效率

1. **题单升级到 `problemsetQuestionListV2`**：服务端搜索、难度/状态/标签筛选、排序、分页和 `finishedLength` 总进度；保留 `paidOnly` 付费标记。新查询比旧查询字段更全，也是站点自己在用的查询，后续可直接复用同套 `filters` / `sortBy`。
2. **首页接每日一题 + 打卡**：`questionOfTodayV2` 展示今日题目，已做状态直接进入手撕；`checkedInToday` 与 `dailyCheckin` 做打卡按钮。
3. **真实学习进度**：用 `userProfileUserQuestionProgressV2`（74 已解、分难度击败率）与 `userCalendar`（连续天数）替换首页写死的进度/就绪度。
4. **热题 100 对齐**：用 `studyPlanV2ProgressDetail("top-100-liked")` 读取官方 100 题顺序与完成状态，与站内 Hot 200 / 今日计划联动。

### P1：形成学习闭环

5. **提交记录回填**：`submissionList` + `submissionDetail`，把每次运行/提交的通过用例数、runtime/memory 百分位、错误输出写入训练记录；支持从 LeetCode 历史提交恢复记录。
6. **题解入口**：每道外站题展示官方题解 + 高赞题解列表（标题、作者、赞数、摘要），点击跳转 leetcode.cn；不做整篇转载。
7. **题单/收藏夹导入与收藏**：读取 `myFavoriteList` / `favoriteQuestionList` 导入计划；单题支持收藏/取消（写接口，可撤销）。
8. **题目详情补全**：`exampleTestcases` 自动填充运行样例，`similarQuestions` 做变式题推荐，`likes` / `status` / `note` 完善题面头部信息。

### P2：增强项

9. 公司/岗位题库（需确认 VIP 权限）、随机一题、限时挑战。
10. 竞赛日程与 rating 趋势（需先验证有参赛记录的账号展示）。
11. 语言分布与能力画像、LeetBook 学习。
12. 学习计划写接口：`markSolvedQuestion`、`joinStudyPlan`，仅在用户明确绑定计划时使用。

### 接口层改造清单

- `leetcode_graphql` 增加受限 `endpoint` 参数：`main → /graphql/`、`noj-go → /graphql/noj-go/`，仍只允许 `leetcode.cn`。
- `leetcode-client.ts` 抽出类型化 API：`fetchProblemsV2`、`fetchDailyChallenge`、`fetchUserProgress`、`fetchCalendar`、`fetchStudyPlanProgress`、`fetchSubmissions`、`fetchSolutionArticles`、`fetchFavorites`、`checkIn` 等；统一 `401/403` 与 GraphQL 错误的登录过期判断。
- 统计/题单类查询加 5–10 分钟缓存；mutation 成功后只失效关联查询。
- 每个查询配字段级回归测试（参考 `src/lib/leetcode-client.test.ts`），避免再次出现 `translatedName` 这类 schema 字段错误。
- 所有写接口集中在 `leetcode-write.ts` 之类的模块，默认不暴露给自动流程，只由 UI 明确交互触发。

## 7. 本次探测方法

1. 从系统 Keychain 读取现有登录会话，用与 App 相同的请求头（Cookie、`x-csrftoken`、`origin`、`referer`、`x-requested-with`）调用 `leetcode.cn`。
2. 只读探测：`problemsetQuestionListV2`、`questionOfTodayV2`、`userProfileUserQuestionProgressV2`、`userCalendar`、`myFavoriteList`、`studyPlanV2ProgressDetail`、`submissionDetail` 等；GraphQL 400 时读取 `errors[].message` 定位具体字段或枚举。
3. 解析站点题库页、学习计划页、收藏页、题解页及其 114 个 JS chunk，提取站点当前使用的 GraphQL 文档、枚举值（`sortOrder: ASCENDING/DESCENDING`、`filterCombineType: ALL`、`questionStatuses: TO_DO/ATTEMPTED/SOLVED`）与 REST 路径。
4. 写接口只调用一次 `dailyCheckin`（当日已打卡，幂等）验证 CSRF 与写入链路；其余仅记录文档与参数，未改动账号数据。
