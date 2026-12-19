# 牛客网页登录态与刷题能力接入调研

> 调研时间：2026-12-19。结论来自牛客网当前页面、匿名会话实测以及线上前端 bundle 还原；未读取本机浏览器 Cookie，也未执行任何真实账号写操作。

## 1. 结论

**技术上可以做到与 LeetCode 体验接近，但需要先把“公开”定义准确。**

牛客面向个人刷题的题库、模板、判题、提交记录等能力，没有独立的正式公开 OpenAPI。FocusCode 接入的是**用户正常登录牛客网页后，官网页面前端自己调用的同源业务接口**，并且只覆盖普通个人练习场景。

核心链路已经确认：

- 匿名可以读取题库目录、完整题目列表、题面、Java 起始模板、样例和运行限制。
- 登录后可以读取做题状态、提交记录、最近代码、个人统计和收藏状态。
- 登录后可以获取判题用短期 access token，再调用牛客当前网页版判题服务完成自测、正式提交和结果轮询；牛客前端还提供收藏、取消收藏、笔记等写入链路。

当前唯一未做的验证是：**带真实会话执行一次低风险的运行/提交和其它写操作**。传输结构已经还原，但牛客仍可能存在服务端风控、验证码、频率限制或灰度差异，所以不应在未冒烟前直接承诺“提交 100% 可用”。

建议策略：

1. 首期直接上线：官方 WebView 登录、全量题库、题面、Java 模板、做题状态、提交历史、最近代码。
2. 在同账号受控冒烟通过后开启：平台自测、平台提交、收藏/取消收藏；全部由用户显式点击触发。
3. 不做：批量镜像题面、自动刷提交、绕过会员锁、自动操作笔试/考试/竞赛。
4. 信息架构最终收敛为「题库」内切换 LeetCode / 牛客题源；视频与图文资料收进题目工作区，不再保留独立的“牛客”与“讲解工坊”左侧入口。

## 2. 认证边界与接入原则

个人练习能力使用用户在牛客网页登录后的消费者会话，和开放平台凭据是两套独立的认证体系：

- 网页 Cookie 由官方登录窗口产生并保存在系统凭据库，不能交给开放平台接口使用。
- 只接入题库、题面、Java 模板、自测、正式提交、提交记录和收藏等普通练习能力。
- 不接笔试、考试、竞赛、招聘或批量自动化业务，不绕过会员内容权限。

## 3. 已验证的能力矩阵

标记说明：

- **匿名实测**：本次使用全新临时 Cookie jar 实际请求成功。
- **代码链路确认**：从当前线上 bundle 还原了真实请求；未登录调用返回 `code: 999` 或未授权。
- **待受控实测**：请求结构和前置条件已确认，需要用户真实登录后执行一次无破坏操作。

### 3.1 题库与分类

| 能力 | 接口 | 验证结果 | 建议 |
| --- | --- | --- | --- |
| 题库目录 | `GET https://www.nowcoder.com/api/questiontraining/coding/getQuestionTopic` | **匿名实测**。返回 8 个分组、41 个题单；默认定位 `topic=295`。 | P0，作为牛客页的题库导航。 |
| 知识树/分专题题目 | `GET https://gw-c.nowcoder.com/api/sparta/coding/getKnowledgeQuestionList?pid={pid}` | **匿名实测**。`pid=520`（面试 TOP101）返回 12 个分组节点、11 个知识章节和全部 101 题；每题带 `accept` 字段。 | P0。登录后 `accept` 用于“已过 / 未过 / 未提交”状态。 |
| 扁平题单与筛选分页 | `GET https://www.nowcoder.com/api/questiontraining/coding/getTopicQuestion` | **匿名实测**。支持 `topicId`、`page`、`pageSize=50`、`difficulty`、`judgeStatus`、`title`、`tags`、`job`、`company`、`order`、`asc`。TOP101 共 101 题、3 页，第 3 页 1 题；组合筛选与标题搜索生效。 | P0。用于通用题单、搜索和筛选，不设 50 题上限。 |
| 题单下个人计数 | `GET /api/questiontraining/coding/getQuestionCount?topicId={id}` | **代码链路确认**。匿名返回 `code: 999`。 | P1，用于题单完成度。 |

题单模型并不是完全统一的：

- `type=tree` 且带 `pid` 的题单走 `getKnowledgeQuestionList`，天然带分组。
- 普通列表题单走 `getTopicQuestion` 的分页/筛选。
- `ai-coding`、`ai-question` 等新题型是独立页面，不应在首期混入普通手撕题库。
- `getKnowledgeQuestionList` 的树结构里已经包含全量题目，不需要为了拿列表再逐题拼数据。

### 3.2 题面、模板和样例

| 能力 | 接口 | 验证结果 | 建议 |
| --- | --- | --- | --- |
| 题目页基础信息 | `GET https://www.nowcoder.com/practice/{uuid}?tpId={tpId}&tqId={tqId}` | **匿名实测**。SSR HTML 内含 `window.pageInfo`、题面、输入输出、示例、约束和 Java 起始模板。 | P0，作为题面正文的可靠来源；解析后做白名单清洗和样式归一化。 |
| 结构化题目与模板 | `GET https://questionbank.nowcoder.com/api/qmp/question/detail/by-uuid?uuid={uuid}` | **匿名实测**。返回 `codingInfo`：时间/内存限制、样例、支持语言、Java/C++ 等完整起始模板、`favorite`、`status`。当前匿名响应的 `title/content` 为 `null`。 | P0，作为样例和 Java 模板的标准来源；题面仍从题目页 SSR 读取。 |
| 模板刷接口 | `GET /api/questiontraining/coding/getTemplate?questionUUID={uuid}` | **匿名实测**。返回 `templateBrushData`。部分题会把讲解型完整代码放在 `</nt-code>` 之后。 | **不要直接展示整个返回值**。只提取 `<nt-code>...</nt-code>` 中的起始框架，完整讲解代码不属于可照搬内容。 |
| 运行限制与语言 ID | `codingInfo.timeLimit`、`memoryLimit`、`supportLanguages[].langId`、`template` | **匿名实测**。示例题 `langId=4` 对应 Java。 | P0。接入真实判题时直接复用官方语言 ID。 |

URL 兼容注意：

- 旧 `/questionTerminal/{...}` 已出现“试题不存在”。
- 新入口统一是 `/practice/{uuid}?tpId=...&tqId=...`。
- 项目里 `src/data/legacyTopics.ts` 仍保留旧牛客外链，接入牛客题库后应一并升级或移除。

### 3.3 登录态、进度与历史

| 能力 | 接口 | 验证结果 | 建议 |
| --- | --- | --- | --- |
| 登录状态校验 | `GET https://www.nowcoder.com/profile/user-info-v2` | **代码链路确认**。当前客户端用它读取用户资料；匿名实测返回 `code: 999`。 | P0，登录完成探测和资料刷新。 |
| 按题获取状态 | `getKnowledgeQuestionList` 的 `accept`、题目详情里的 `favorite` / `status` | **代码链路确认**；匿名响应的 `accept` 为 `null`。 | P0，完整列表直接显示已过/未过/未做。 |
| 刷题日历 | `GET /api/questiontraining/coding/getUserPracticeCalendar?date=YYYY-MM-01` | **代码链路确认**。匿名返回 `code: 999`。 | P2，用于个人中心或首页统计。 |
| 个人排名 | `GET /api/questiontraining/coding/getUserRank?type=1|2` | **代码链路确认**。匿名只返回空数组，不能验证个人数据。 | P2。 |
| 单题提交历史 | `GET https://www.nowcoder.com/problem/coding/submission/history?problemId={pageInfo.problemId}` | **代码链路确认**。匿名返回 `code: 999`；前端用 `problemId`，不是列表里的 `questionId`。 | P1，与做题记录联动。 |
| 单次提交详情 | `GET /problem/coding/submission/detail?id={submissionId}` | **代码链路确认**。返回提交代码、判题文案、耗时、内存等。 | P1。 |
| 最近一次代码 | `GET /practice/latestSubmission?questionId={questionId}` | **代码链路确认**。匿名返回 `code: 999`。 | P1，做题页“恢复上次代码”。 |
| 最近一次通过代码 | `GET /practice/latestAcceptSubmission?questionId={questionId}` | **代码链路确认**。匿名返回 `code: 999`。 | P1，做题页“查看通过代码”。 |

状态颜色映射可从线上页面确认：`accept === null` 表示未提交，`true` 表示已通过，`false` 表示未通过。登录后列表一次返回全部题和状态，不需要为每道题单独发请求。

### 3.4 运行、提交和轮询

这是新增接入中风险最高的部分，但前端协议已经还原得比较完整。

#### 前置：短期判题 token

```http
GET https://gw-c.nowcoder.com/api/sparta/base-oauth/access-token?sceneType=1
```

匿名实测：

```json
{"success":false,"code":1,"msg":"用户未登录，未授权","data":null}
```

登录后取 `data.accessToken`。该 token 是判题接口的短期授权，不等同于登录 Cookie。

#### 提交入口

```http
POST https://victorinox.nowcoder.com/api/service/judge/submit
Content-Type: application/json
```

从题目页前端还原的请求体：

```json
{
  "tagId": 0,
  "appId": 5,
  "userId": 1234567,
  "submitType": 1,
  "remark": "",
  "token": "<accessToken>",
  "content": "<用户代码>",
  "questionId": 1073463,
  "language": 4
}
```

说明：

- `submitType=1` 是正式提交，`submitType=2` 是自测运行。
- 普通用户 `appId=5`，会员 `appId=9`；普通练习 `tagId=0`。
- `userId` 来自页面登录态 `getUid()`，不是昵称。
- `questionId` 来自 `window.pageInfo.questionId`。
- Java 的 `language` 是 `4`。
- 自测还会附带 `selfInputData`、`selfOutputData`。
- 成功响应给出 `submissionId`；判题 token 失效时代码会尝试刷新一次，失败不能循环重提。

#### 轮询结果

```http
GET https://victorinox.nowcoder.com/api/service/judge/submit-status
  ?userId=...
  &appId=...
  &tagId=0
  &id=<submissionId>
  &submitType=1
  &token=<accessToken>
```

牛客前端的普通账号轮询间隔约 500ms、最长 32 秒；会员约 100ms。FocusCode 不应照抄高频率，建议单飞、800–1000ms 一次、32 秒超时，且只在用户主动发起后轮询。

结果对象包含 `status`、`desc`、`memo`、`rightCaseNum`、`allCaseNum`、`timeConsumption`、`memoryConsumption`、`submissionId`、`isSelfTest` 等字段，并且 `status >= 3` 视为结束。错误详情可进一步调用 `/api/service/judge/submission-diff`。

**验证边界**：目前没有用真实账号调用 `access-token` 之后的两步写接口，因此必须在实施阶段做一次受控冒烟：

1. 在 FocusCode 的官方 WebView 中由用户本人登录。
2. 先只读校验资料、题单状态和提交历史。
3. 用一道简单题做一次自测。
4. 再做一次正式提交。
5. 对每次写操作记录是否遇到验证码、频控、CSRF 或环境校验。

### 3.5 收藏、标签和笔记等写操作

从当前前端代码确认存在：

| 能力 | 接口 | 说明 |
| --- | --- | --- |
| 判断是否收藏 | `GET /sns/is-follow?entityId={id}&entityType={type}` | 入门读能力。 |
| 收藏 | `POST /sns/follow`，body `{ id, type }` | 写操作；题目类型值需在受控登录下复核。 |
| 取消收藏 | `POST /sns/unfollow`，body `{ id, type }` | 收藏的可逆配对操作。 |
| 收藏标签 | `/sns/followdata`、`/sns/followtags/create`、`/sns/followtags/edit` | 首期不需要做复杂标签体系。 |
| 题面笔记 | `/note/new`、`/note/edit/{noteId}`、`/note/del/{noteId}` | 与题目笔记对应，具体 body 需登录态冒烟。 |

这些能力适合 P1/P2。收藏和取消收藏必须成对实现；笔记同步不能静默覆盖服务端内容。

## 4. 登录与本地凭据方案

建议直接复用 LeetCode 已证明可行的桌面模式，但 Cookie 处理方式比 LeetCode 更通用。

### 4.1 登录流程

1. 点击“登录牛客”，打开独立 Tauri WebView，加载 `https://www.nowcoder.com/login`。
2. 用户在官方页面内完成扫码、短信或密码登录。FocusCode 不读取密码、不代收验证码、不嵌入第三方登录。
3. 轮询 WebView Cookie 与页面状态；以 `www.nowcoder.com/profile/user-info-v2` 返回 `code === 0` 作为最终成功条件。
4. 保存该账号在 `.nowcoder.com` 下的 Cookie 快照和基础资料到系统 Keychain，例如 service `com.focuscode.desktop.nowcoder`。
5. 关闭登录窗口并刷新牛客页。

### 4.2 为什么不能只保存两个固定 Cookie

LeetCode 可以固定保存 `LEETCODE_SESSION` 和 `csrftoken`；牛客页面会使用 `www.nowcoder.com`、`gw-c.nowcoder.com`、`victorinox.nowcoder.com`、`questionbank.nowcoder.com` 四个域，并且访问页面时会重新下发 `NOWCODERUID`、`NOWCODERCLINETID` 等 Cookie。匿名和登录态还使用同一批名字。

因此实现应：

- 读取并保存允许域下的**全部 Cookie**，而不是猜测哪个名字是会话。
- 记录 name、value、domain、path、secure、httpOnly、expires 等属性。
- 发请求时严格按目标域名和路径组装 Cookie。
- 用 `reqwest` 的 Cookie store 接收响应里的 `Set-Cookie`，把轮换后的 Cookie 写回 Keychain。
- 登出时同时清空 Keychain 与专用 WebView 数据目录。

### 4.3 请求层

当前网页业务客户端的关键特征：

- `withCredentials: true`
- `X-Requested-With: XMLHttpRequest`
- `Origin: https://www.nowcoder.com`
- 对应来源的 `Referer`
- 不要求业务代码手写某个固定 CSRF Header；旧请求层会附带 `csrf_token` 查询参数，新请求层依赖 Cookie。

桌面版应由 Rust 原生层发请求，并只放行固定域名和固定能力：

- `www.nowcoder.com`
- `gw-c.nowcoder.com`
- `victorinox.nowcoder.com`
- `questionbank.nowcoder.com`

不接受任意 URL、任意路径、任意方法，也不把 Cookie 或 access token 暴露给网页前端。桌面端与 Web 共用 `src-tauri/src/auth.rs` 的单一认证服务：Web 端复用桌面端已建立的会话，并可调用相同的只读、自测/提交与收藏白名单能力；完整牛客登录仍需在桌面端官方窗口完成。

## 5. 与 FocusCode 现有架构的对应关系

### 5.1 新增模块

- `src-tauri/src/nowcoder.rs`
  - WebView 登录、Cookie 采集、Keychain 持久化、资料校验。
  - 领域白名单 HTTP 代理。
  - 自测/提交/轮询，写命令全部单独命名，便于审计。
- `src/lib/nowcoder-client.ts`
  - 类型化封装目录、题单、题目详情、进度、历史、收藏和判题。
- `server/platform-app.ts` 与 `server/platform.ts`
  - 校验本地 Origin、短时会话与 CSRF 后，将白名单能力转发给桌面端共享认证服务；桌面端未启动时只保留匿名公开题库代理。
- 新的牛客一级页面
  - 题库列表与手撕工作区共用同一套数据模型，进入题目后不与“工坊”混排。

### 5.2 旧凭据与旧入口清理

接入真实网页登录后已移除：

- 旧的开放平台凭据模型和对应前端连接表单。
- 旧的连接、断开、判题链接生成路由及 MCP 工具。
- 已移除 `server/local-credential.ts` 的本地明文凭据读取；`.focuscode.local.json` 仅保留一次性迁移逻辑。
- `src/components/PlatformView.tsx` 中除视频工坊外的全部平台连接内容。
- README、界面和导航中的旧平台说明。

桌面端启动时会删除用户本机遗留的 `.focuscode-nowcoder.local.json`，避免继续保留明文凭据。

### 5.3 当前信息架构

当前实现：

- 主导航为：今日 / 题库 / 速查 / 模拟面试 / Agent。
- `题库`：顶部切换 LeetCode / 牛客题源；牛客保留题单目录、筛选、分页与做题闭环。
- `Hot 200`：LeetCode 题源内的题单筛选项，不是独立入口。
- `资料 · 笔记`：题目的讲解、图文、视频与笔记统一入口，不再有独立“讲解工坊”页面。
- 旧平台连接、旧判题入口与相关文案全部删除。

牛客列表页应保持单屏、稳定：

- 顶部只保留题库选择、搜索、难度、状态、刷新。
- 题单完整加载/分页，不再出现“只能看固定数量”的截断。
- 行内显示题号、标题、难度、VIP/会员标记、已过/未过/未做状态。
- 点击进入三栏手撕工作区：题面、编辑器、结果。沿用 FocusCode 的收起控制台、右侧步骤可收起、Java 补全和字体缩放。
- 付费/会员题只标记 `memberLevel` / `isMember`；未登录、非会员无法查看的正文不抓取、不绕过、不缓存。

## 6. 稳定性、合规与风险

1. **不是正式 OpenAPI**：字段和路径可能随牛客前端发版变化，必须做字段级容错和回归测试。任何接口失效时只能降级为“打开原题”，不能静默展示空列表。
2. **登录态安全**：Cookie 等同于账号会话，必须只存系统 Keychain，不进 localStorage、项目文件、日志或崩溃上报。
3. **写入边界**：运行、提交、收藏、笔记只允许用户显式操作；不做后台自动提交、不做批量写、不做无限重试。
4. **考试边界**：只接普通练习。笔试、考试、竞赛、面试房间等场景即使出现在 bundle 中，也不自动化。
5. **内容边界**：展示当前会话本就可读的题面用于个人练习，不批量镜像题库、不做全文搜索索引、不转发完整解释。模板只取起始骨架。
6. **频率控制**：目录和列表缓存 5–10 分钟；判题轮询单飞、低频率；写后只刷新相关数据，不整页轰炸请求。
7. **用户可见性**：登录前只显示公开题；登录后按真实会话显示状态。会员锁定题不读取、不通过隐藏接口绕过。

## 7. 分阶段落地清单

### P0：真实登录与只读闭环（已落地）

1. 实现 `nowcoder.rs` 登录窗口、全量 Cookie Keychain 存储、资料校验和退出登录。
2. 接入牛客题源与工作区，清理旧路由、旧文案与遗留明文本地凭据；当前入口已进一步收敛到「题库」。
3. 接入 41 个题单目录、完整题单树、通用题单分页/筛选和搜索。
4. 接入题面、Java 模板、样例、限制、难度、VIP 标记。
5. 登录后显示每题状态；单题显示提交历史与最近代码。
6. 只读能力已在匿名与桌面环境下验证；写入能力由桌面端用户显式点击触发。

验收标准：

- 重启 App 后仍保持登录，能显示昵称和头像。
- 任意普通题单可浏览到最后一题，没有固定 50 题限制。
- 题目详情中 Java 模板和样例正确，VIP 题只显示会员标记。
- 旧凭据页面、路由、文件和文案全部消失。
- 匿名模式和未登录模式不崩溃，不请求个人数据。

### P1：平台自测、提交和收藏（代码已接入）

1. 用真实账号进行一次受控登录与低风险提交测试，确认 Cookie、token、Origin/Referer、轮询均正常。
2. 加入自测、正式提交、结果轮询、提交详情。
3. 默认不自动同步代码；自测/提交必须点击，提交前展示“将提交到牛客账号”。
4. 轮询单飞，800–1000ms 一次，最长 32 秒；网络错误不自动重提。
5. 接入收藏/取消收藏，状态从服务端返回结果刷新。

验收标准：

- 自测成功、编译错误、答案错误、超时、通过五类结果都能显示。
- 提交后能在牛客原站提交历史中看到同一条记录。
- 刷新页面后状态与牛客一致。
- 任意失败都不会触发重复提交。

### P2：个人统计、笔记和更多题型

1. 刷题日历、题单计数、个人排名。
2. 题面笔记读取与显式保存，不自动覆盖。
3. AI 题型、前端手撕、SQL 等专项页面按各自数据模型独立接入。
4. 与站内学习计划和复习队列联动时，只做本地映射，不自动替用户在牛客创建计划或批量收藏。

## 8. 本次验证记录

- 使用全新匿名 Cookie jar 请求，不读取任何现有浏览器或系统 Keychain 会话。
- 已匿名实测成功：
  - `/api/questiontraining/coding/getQuestionTopic`
  - `/api/sparta/coding/getKnowledgeQuestionList?pid=520`
  - `/api/questiontraining/coding/getTopicQuestion`（分页、难度、状态、标题组合）
  - `/practice/{uuid}` 页面及 `window.pageInfo`
  - `/api/qmp/question/detail/by-uuid`
  - `/api/questiontraining/coding/getTemplate`
- 已确认未登录边界：
  - `/profile/user-info-v2` → `code: 999`
  - `/problem/coding/submission/history` → `code: 999`
  - `/practice/latestSubmission`、`/latestAcceptSubmission` → `code: 999`
  - `/api/sparta/base-oauth/access-token?sceneType=1` → 未登录未授权
- 本次未调用任何写接口，也未读取或使用真实牛客账号 Cookie。
