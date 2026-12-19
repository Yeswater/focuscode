# FocusCode

面向算法笔试与面试手撕的本机优先训练工作台。核心流程是：

> 今日推荐 → 读题澄清 → 口述思路 → 限时编码 → Java 本地判题 → 逐题图文 / 视频 → 复盘评分 → 间隔复习

## 已实现能力

- **完整 Hot 200 题单与本地题库**：200 道题都可在 App 内手撕；Hot 200 作为 LeetCode 题库中的题单筛选项，不再单独占用页面或导航入口。
  - 每题都有独立重写的中文题面摘要、Java 起始模板、Java 参考实现、本地测试用例与判题配置。
  - 生成题库时，脚本会实际编译并运行 200 份 Java 参考解，以真实输出校验用例：`200/200 validated, 0 failures`。
  - 4 道 LeetCode 会员题（#269、#323、#1135、#261）在题单和训练页醒目标记“LeetCode 会员题 · 本地自建题面与用例”，同样支持完整本地手撕。
- **本地 Java 判题**：训练页使用 Java 21，支持普通方法、设计题、Codec、LCA、链表环/相交链表，以及浮点误差、无序集合、拓扑序等比较规则。
  - Web 版通过只监听 `127.0.0.1:8787` 的本机代理调用系统 JDK。
  - 桌面版由 Rust 直接调用随包 JRE；编译与运行均有超时、内存、源码体积和输出大小限制。
- **逐题图文教程**：200 道题全部内置四章图文讲解，按题型区分模型、推演、Java 实现与边界章节；章节包含样例输入/输出、状态卡片、易错点、复杂度与完整 Java 代码。
  - 每题可导出标准 `.drawio`；`npm run diagrams` 会生成 200 个文件、共 800 页，位于 `exports/diagrams/`。
  - 图文教程与 AI 生成图示都可以在应用内的本地 draw.io 画布中打开、拖拽编辑；draw.io 官方发行包（v32.0.2）已随项目内置在 `public/drawio/`，随前端构建直接打包进应用，不依赖外部在线视图服务或联网下载。
- **讲解视频 + B 站优先策略**：
  - 在 `src/data/bilibiliVideos.ts` 回填 BV 号后，题目页优先用 B 站 iframe 播放。
  - 没有 BV 号、离线或用户切换时，使用本机缓存 MP4；不存在时可在弹窗内一键生成并缓存。
  - 本机视频为 1920×1080 / 30fps、H.264 High + AAC、六阶段教学分镜、逐句 TTS、同步字幕。桌面端采用双栏讲解卡：左侧逐句精讲，右侧按分镜显示状态推演、三个抓手、Java 片段或易错点清单；智能换行避免公式与标点断裂。
  - 桌面端生成命令在异步任务中执行，不会阻塞窗口；产物缓存于应用数据目录的 `videos/`，Web 端缓存于 `exports/videos/`。
- **IDE 式单屏工作区**：以 1440×900 为设计基准，最低适配 1280×800；应用壳固定为 `100vh`，题库列表、训练面板、教程与视频区域各自在固定网格内滚动。左侧默认是 52px 常驻图标栏，`⌘/Ctrl+B` 可展开文字导航；Agent 同样作为顶部标签页打开，`⌃⌘B` / `Ctrl+Alt+B` 可打开或返回 Agent 页；底部保留 26px 状态栏。窗口标题与页面顶部聚焦训练内容，不展示应用名；所有下拉均使用 Codex 风格浮层菜单。设置按“模型与 Agent / 学习目标 / 账号与同步 / 快捷键与界面 / 数据与存储”分类，内置绿色（默认）、暗色、白色、DeepSeek 蓝与 Claude 橙五套主题，可即时切换并记住选择；应用与安装包使用新的黑白几何 `F` 标识。
- **顶部页面标签栏**：左侧主导航收敛为今日、题库、速查、模拟面试与 Agent；题库内切换 LeetCode / 牛客题源，同一道题在精练、LeetCode、牛客和模拟模式间复用一个题目工作区标签。可点 `+` 快速打开页面、关闭标签或使用左右箭头切换访问历史；`⌘/Ctrl+E` 打开最近页面，`⌘/Ctrl+N` 可新建独立 Agent 标签页。macOS 使用沉浸式标题栏，标签栏与红黄绿窗口控制按钮共用顶部区域。
- **专注式快捷键与账号入口**：`⌘/Ctrl+,` 打开或再次关闭设置，`⌘/Ctrl+/` 查看快捷键，`⌘/Ctrl+K` 唤起全局搜索面板（可检索 200 道题目的中英文标题、题号、标签、题型、笔记，11 类题型速查，以及页面跳转与常用操作，回车直达练习或对应页面），训练步骤折叠为 `⌃⌘T` / `Ctrl+Alt+T`，运行结果折叠为 `⌘/Ctrl+J`；设置内可管理 LeetCode 与牛客账号，侧边栏同步展示两个平台的头像、登录状态与会员信息。
- **模拟面试、题型速查、间隔复习、面试就绪度、学习记录**：沿用并接入 200 题题库。
- **内置 Agent**：以独立的“Agent”顶部标签页打开，可与今日计划、题库、模拟面试、速查手册和题目工作区互相切换，切换期间会话、生成状态与输入草稿保持不丢失。页面采用 Codex 风格的双栏布局：左侧管理 Focus 上下文工作区、自定义工作区与会话（新建、搜索、置顶、重命名、删除），右侧为居中对话区和底部浮动输入框。切换到某个 Focus 页面或题目时，会自动把关联工作区与最近会话带到前台，并沿用最近打开的非 Agent 页作为上下文：题目页读取题面、代码版本和最近判题结果，其他页面读取学习目标与进度概况；可通过受控工具重跑本地样例、查询学习历史、读取参考题解、生成代码修改提案，以及调用 `draw_diagram` 生成本地 draw.io 图示。Agent 与题解不再手动切换模式，模型根据用户意图自动决定启发式引导还是直接讲解；对话回答使用 Markdown 渲染。任何代码提案都只有在用户点击后才应用并支持安全撤销。用户可以把任意回答（连同本轮图示）一键“保存为 AI 题解”，在题目工作区的“AI 题解”入口及题库列表的 AI 题解标记中查看、导出与删除。
- **Tauri 2 + Rust 桌面版**：React 只负责 UI，不携带 Node runtime；Rust 负责学习记录存储、Java 判题、ffmpeg 视频/音频、TTS 请求与文件管理。

## 下载安装

- [GitHub Releases](https://github.com/Yeswater/focuscode/releases) 提供 macOS（Apple Silicon）DMG 与 Windows（x64）EXE / MSI 安装包。
- macOS：打开 `.dmg`，将 FocusCode 拖入 Applications。发布包要求使用带 Team ID 的稳定 Apple 签名；首次启动若被 Gatekeeper 拦截，请右键应用选择“打开”。
- Windows：运行 `*-setup.exe`（推荐）或 `.msi` 安装包。

## 快速开始

```bash
npm install
npm run dev
```

`npm run dev` 会先启动只监听 `127.0.0.1:8787` 的本机代理，再启动 Vite（`http://localhost:5173`）。桌面端运行时，Web 会自动复用桌面端内置的共享认证服务（`127.0.0.1:8788`）与本机凭据文件，因此账号连接状态与桌面 UI 一致。

`npm run preview` 或独立运行代理时，可另开终端：

```bash
npm run proxy
```

代理只监听 `127.0.0.1:8787`，所有 `/api` 请求都会校验明确的本地 Origin、安装级令牌引导的短时会话与 CSRF Header。

## Agent

在设置中的“模型与 Agent”选择 Provider。默认是 **DeepSeek**：只需填写 API Key，接口固定为 `https://api.deepseek.com`；保存后应用会自动请求官方 `/models`，把所有可用模型加入模型选择器，并同步官方上下文窗口、输出上限、输入模态（图片 / 文本）、思考模式与工具调用能力。默认模型为 `deepseek-flash`，`deepseek-v4-pro` 也可直接选择；旧配置中的 `deepseek-chat` / `deepseek-reasoner` 会自动迁移，未知的新模型名会原样保留。若模型列表暂时获取失败，会保留内置的官方模型清单，并可在设置中点击“刷新模型列表”重试。可以在 [DeepSeek 控制台](https://platform.deepseek.com/api_keys) 创建 Key。需要其他服务时切换到“OpenAI 兼容”，再填写接口地址与 API Key，保存后同样自动读取 `/models`，也可手动填写接口未列出的模型。Agent 输入框右下角的模型标签现在是模型选择器，点击即可切换当前模型；未配置模型或需要修改密钥 / 接口时再进入设置。

Agent 以顶部标签页的形式打开，可通过左侧导航、顶部 `+`、全局搜索或 `⌃⌘B` / `Ctrl+Alt+B` 打开；再次按下快捷键会返回之前的页面。`⌘/Ctrl+N` 会创建一个独立的 Agent 标签页并默认进入空白新会话，原有 Agent 标签及其工作区/会话保持打开：

- 工作区分为自动生成的 Focus 上下文工作区和手动创建的自定义工作区；工作区支持新建、重命名与删除，会话支持新建、搜索、置顶、重命名与删除。
- 多个 Agent 标签共享同一份本机工作区与会话存储，并在其他标签保存或删除后自动刷新侧栏。
- 切换题目或页面不会中断正在进行的生成；再次打开 Agent 或切换 Focus 上下文时，会自动把关联工作区与其中最近使用/置顶的会话显示在前台，其余工作区仍保留在左侧列表中随时切换。
- Agent 页面头部保留当前工作区、会话标题、当前 Focus 上下文、快捷键与设置入口；题目训练页内按 `⌃⌘T` / `Ctrl+Alt+T` 可折叠训练步骤面板。
- 对话区采用 Codex 风格布局：左侧为工作区与会话侧栏，中间为最大宽度受控的消息流，底部为浮动输入框、当前上下文标签、模型选择器与发送/停止按钮；模型菜单会展示官方名称、上下文窗口、图片识别、思考模式与工具调用等能力。
- 题目训练页提供当前题面、Java 代码版本、最近判题结果、本地样例运行与学习历史；其他页面提供学习目标、练习进度、到期复习与训练概况，不开放运行代码或编辑代码能力。
- Agent 和题解合并为自动模式：默认用启发式引导推进，当用户明确要求题解、完整代码或图文题解时，模型自动调用参考内容工具给出完整思路与实现，无需手动切换模式。
- 输入框支持 Enter 发送、Shift+Enter 换行；生成过程中可停止本轮。助手回答以 Markdown 渲染，支持 GFM 表格、列表、行内代码与代码块。
- **图文题解与本地 draw.io**：模型可调用 `draw_diagram` 输出紧凑写法的 draw.io XML，应用自动补全为标准 `.drawio` 并在对话内用本地打包的 draw.io（`public/drawio/`）渲染；每张图示可下载 `.drawio`，也可放大到可编辑的本地 draw.io 画布。该能力借鉴 [next-ai-draw-io](https://github.com/DayuanJiang/next-ai-draw-io) 的工具协议与紧凑 mxCell 展开逻辑。
- **AI 题解（Markdown + PNG）**：在 Agent 回答下方点击“保存为 AI 题解”，可编辑标题与 Markdown 内容并选择是否附带本轮 Draw.io 图示。保存时应用会逐页把 Draw.io 转换为 PNG，写入题解的 `assets/*.png` 资源，并在 Markdown 中通过相对路径嵌入；题解正文、图示源文件和 PNG 资源统一保存在本机学习记录的 `notes[problemId]` 中，并关联规范题目身份。训练页与其他平台工作区的“AI 题解”入口可阅读 Markdown 题解、导出内嵌 PNG 的单文件 `.md`、重试旧图示转换与删除；复盘笔记仍在“资料 · 笔记”中单独维护。
- **速查与 AI 题解联动**：题型速查侧栏会为已有 AI 题解的题型显示数量标记；详情页按题型关联题目展示 AI 题解摘要，可直接打开统一的 `SolutionNotesModal` 阅读、删除或重试图示转换，无题解时可继续进入同类题练习。
- 模型只能调用题目与判题相关工具，没有终端、任意文件访问、任意网络请求或平台提交能力。
- 代码修改先展示差异，用户点击后才会应用；应用前的代码版本发生变化时不会覆盖当前编辑器，应用后仍可安全撤销。提案会记录所属题目，切换到其他题目或页面时需返回原题后才能应用或撤销。
- 工作区注册表与会话单独保存在本机 IndexedDB 或 `focuscode-agent.json` 中；旧会话会自动归入对应上下文工作区，清理生成缓存不会删除 Agent 工作区与会话。

桌面端 API Key 保存在 `~/.focuscode/credentials/agent.json`，Web 本机代理保存在仅当前系统用户可读的本地配置文件中；Key 不会进入前端存储或模型上下文。切换 Provider 时不会复用上一个 Provider 的 Key，需要重新填写。旧版仅含 `baseUrl` / `model` 的配置会按接口域名自动迁移：DeepSeek 官方域名归为 DeepSeek，其余归为 OpenAI 兼容。开发 Web 端时可用 `FOCUSCODE_AGENT_CONFIG_FILE` 指定独立的临时配置文件。当前版本接入 DeepSeek 与 OpenAI 兼容接口，尚未接入 Codex、Claude Code 等外部执行引擎。

### 本机凭据存储

- 桌面端的 LeetCode、牛客登录态和模型 API Key 分别保存在 `~/.focuscode/credentials/leetcode.json`、`nowcoder.json` 与 `agent.json`；可用 `FOCUSCODE_HOME` 覆盖根目录。
- `~/.focuscode` 与 `credentials` 目录权限为 `0700`，凭据文件权限为 `0600`，写入采用同目录临时文件加原子替换。凭据文件是可读的本机明文 JSON，不应放入云盘、公开备份或共享同步目录。
- 读取顺序为本地文件优先；对应文件不存在时才回退读取系统凭据库（macOS 为 Keychain）。旧系统凭据首次读取成功后会自动迁入本地文件，之后正常启动不再访问 Keychain。
- 退出登录会写入 `signed_out` 占位并尽力清理旧系统凭据，避免旧钥匙串条目被重新读回。损坏文件会保留 `.corrupt-*` 备份并阻止回退，提示重新登录。

## 校验与构建

```bash
npm run typecheck
npm test
npm run build
npm run desktop:check
cargo test --manifest-path src-tauri/Cargo.toml agent::
npm run diagrams
```

`npm test` 覆盖：

- Hot 200 的 200 道题唯一性、五阶段题量、付费标记与 200 个本地映射；
- 200 道题的 Java 判题配置、非空用例与 Java 参考解抽样实跑（设计题、树、图、Codec、二分等）；
- 200 套四章图文教程与 800 页 draw.io 结构；
- AI 图示 XML 规范化（紧凑 mxCell、命名样式、多页 mxfile、拒绝脚本与超长输入）与解法笔记归档数据归一化；
- 200 道题各自的六阶段视频脚本，以及 1080p 关键帧渲染；
- 共享本机认证代理的 Origin、安装令牌、CSRF、能力白名单、并发、重启恢复与旧明文凭据迁移；
- Agent Provider 配置、DeepSeek 仅 Key 默认值、切换 Provider 清理旧 Key、旧配置按域名迁移与未知 Provider 拒绝；
- 题面 HTML 的链接处理：按原题地址补全、仅保留 http(s) 链接、统一在应用之外打开；
- 间隔复习、就绪度与今日计划逻辑。

## 桌面版（Tauri 2 + Rust）

```bash
npm run desktop:runtime   # 为当前平台准备精简 JRE、ffmpeg/ffprobe 与中文字体
npm run desktop:check     # cargo check
npm run desktop:dev       # 开发运行
npm run desktop:build     # 生成可安装包；macOS 有证书时保留稳定签名，否则生成本机 ad-hoc 包
```

`desktop:runtime` 会：

1. 用 JDK 的 `jlink` 生成精简运行时（包含 `jdk.compiler`，所以 `javac` 也可用）；
2. 从 `ffmpeg-static` / `ffprobe-static` 复制当前平台静态二进制；
3. 下载 Noto Sans CJK SC 作为默认中文字体。

运行时优先查找随包 `src-tauri/resources/`，其次读取 `FOCUSCODE_JRE`、`FOCUSCODE_FFMPEG`、`FOCUSCODE_FFPROBE`、`FOCUSCODE_FONT`，最后回退系统 PATH。

桌面窗口默认 1440×900，最小尺寸 1280×800。Tauri CSP 已允许 `https://player.bilibili.com` 的 iframe、LeetCode 头像域名、本机代理与神经语音接口。

应用里的外部链接（题解、原题、B 站、Draw.io，以及题面 HTML 里的链接）一律在应用之外打开：桌面端由 Rust 创建主窗口并注册新窗口处理器，把 `target="_blank"` 与 `window.open` 交给系统默认浏览器，WebView 本身不会因为点击外链而整页跳走；浏览器预览下同样的链接在新标签页打开。前端在点击、右键、中键时把漏写 `target` 的外链统一规范成新窗口请求；题面 HTML 里的链接会按原题地址补全成绝对地址，并只保留 http(s) 链接。

### 桌面版 LeetCode 登录

1. 按 `⌘/Ctrl+,` 打开设置，在“账号与同步”中点击 LeetCode 登录。
2. FocusCode 会打开独立的 LeetCode 官方窗口，可直接扫码或使用短信认证；应用不读取账号、密码或验证码。
3. 登录成功后窗口自动关闭，`LEETCODE_SESSION` 与 `csrftoken` 写入 `~/.focuscode/credentials/leetcode.json`；本地文件不存在时会尝试从旧系统凭据库（macOS Keychain、Windows Credential Manager、Linux Secret Service）迁移。若旧钥匙串要求重新确认权限，则显示“恢复登录”按钮，由用户主动触发一次授权，成功后后续启动直接读取本地文件。
4. 头像、用户名与会员状态会同时显示在设置和左侧栏；退出登录会写入退出占位、尽力清理旧系统凭据并清理登录 WebView 中的 LeetCode Cookie。

桌面端的题单同步、运行与提交由 Rust 命令读取本机凭据完成，Cookie 不会下发给前端页面或写入项目目录。

### 桌面版牛客练习

1. 在“题库”顶部切换到牛客题源后可浏览全部公开题单：树形题单一次展开完整章节，普通题单分页与筛选，不再截断为固定 50 题。
2. 登录后在官方牛客窗口完成扫码或短信认证；`*.nowcoder.com` 会话 Cookie 只保存在 `~/.focuscode/credentials/nowcoder.json`，由 Rust 按域名与路径组装请求，前端不接触 Cookie 或短期判题 token。
3. 做题页支持题面、结构化样例、运行限制、Java 起始模板、草稿、自测、正式提交、判题结果、提交历史、最近提交/通过代码与收藏。
4. 所有写入（自测、提交、收藏）只在用户显式点击后发生，单飞锁避免重复提交；会员题只标记属性，不绕过会员内容权限，也不做笔试/考试/竞赛自动化。
5. 牛客接口属于网页业务接口而非正式 OpenAPI，字段或路径变化时需做兼容更新；浏览器预览会实时复用桌面端已建立的会话，并可使用个人进度、提交历史、自测/判题与收藏；Web 端发起登录时仍需通过桌面端官方窗口完成。

#### macOS 钥匙串兼容与授权提示

- FocusCode 在启动、窗口重新聚焦、后台轮询和 Web 共享状态读取时优先读取 `~/.focuscode/credentials`；仅当对应文件不存在时才回退读取旧 Keychain 条目，并**禁止 Keychain 弹出系统窗口**。旧凭据需要确认访问权限时，账号状态会提示“恢复登录”，不会阻塞应用启动，也不会循环重试弹窗。
- 点击“恢复登录”后才会触发一次系统钥匙串对话框。需要长期保留授权时选择“始终允许”，之后同一签名身份的启动会静默恢复登录；选择“允许”只对当前进程生效。授权成功后旧凭据会迁入 `~/.focuscode`，后续启动直接读取本地文件，不再依赖 Keychain。
- macOS 的 Keychain 分区按代码签名身份工作：Apple 签发的 Developer ID / Apple Development 证书提供稳定的 `teamid` 分区，而 ad-hoc 签名只能使用随二进制变化的 `cdhash`。因此仅固定 `identifier` 不能跨重建复用授权。
- `npm run desktop:build` 在检测到 `APPLE_SIGNING_IDENTITY`、`bundle.macOS.signingIdentity` 或已有稳定证书签名时保留并校验该签名；没有证书时仅生成供本地开发验证的 ad-hoc 包，并明确提示重新编译后可能再次要求授权。`npm run desktop:resign` 执行同一套校验与重签逻辑。
- 正式 `v*` 发布必须配置仓库 Secrets `APPLE_CERTIFICATE`、`APPLE_CERTIFICATE_PASSWORD` 与 `APPLE_SIGNING_IDENTITY`（可选 `APPLE_KEYCHAIN_PASSWORD`）；未配置稳定证书时 macOS 发布构建会直接失败，避免再次产出每次重建都重复授权的安装包。对外分发仍建议使用 Developer ID Application 签名并完成 Apple 公证。
- 从旧的 ad-hoc 条目升级到稳定证书签名后，旧 Keychain 条目仍保留原登录态。首次点击“恢复登录”并选择“始终允许”时，macOS 会把新的稳定签名身份追加到该条目的访问控制中，无需删除条目或重新登录；迁移到 `~/.focuscode` 后不再依赖这次授权。

GitHub Actions 工作流 `.github/workflows/desktop.yml` 提供 macOS 与 Windows 打包矩阵。推送 `v*` 标签时会自动构建安装包、生成 `SHA256SUMS.txt` 并创建 GitHub Release；也可手动触发工作流仅构建并下载产物。Windows 分支通过配置与 CI 脚本准备对应 `.exe` 运行时。

## B 站视频接入

编辑 `src/data/bilibiliVideos.ts`：

```ts
export const bilibiliVideos: Record<string, BilibiliVideo> = {
  "two-sum": { bvid: "BV1xxxxxxxxx", title: "两数之和 · Java 手撕" },
};
```

- 有 BV 号且在线：默认嵌入 `player.bilibili.com`，固定 16:9，不自动播放。
- 无 BV 号或无网络：直接走本机缓存视频。
- 嵌入失败：弹窗提供“嵌入失败？切到本机视频”，并可一键生成缓存。
- 只嵌入 B 站官方播放器或跳转链接，不抓取、不直链 B 站视频流。

## 视频与 TTS

Web 端支持与桌面端一致的 TTS 优先级：

1. Azure：`AZURE_SPEECH_KEY` + `AZURE_SPEECH_REGION`，默认 `zh-CN-XiaoxiaoNeural`；
2. OpenAI 兼容：`OPENAI_API_KEY`（或 `FOCUSCODE_TTS_API_KEY`），默认 `gpt-4o-mini-tts`；
3. 本机：macOS `say`、Windows `System.Speech`、Linux `espeak-ng/espeak`。

未配置云端密钥时会明确标记为本机语音或静音回退，不会把静音伪装成神经语音。相关可选变量：`FOCUSCODE_TTS_PROVIDER=azure|openai|system`、`FOCUSCODE_TTS_VOICE`、`FOCUSCODE_TTS_MODEL`、`FOCUSCODE_TTS_RATE`。

桌面端渲染由 Rust 调用随包 ffmpeg 完成：每句旁白合成独立音轨并探测真实时长，再生成对应 PNG 画面、拼接音轨并编码为 MP4。中文字体缺失时依次回退到随包 Noto Sans SC、系统字体与 ffmpeg 默认字体。

## draw.io 导出

```bash
npm run diagrams
```

生成 `exports/diagrams/<topicId>-visual-tutorial.drawio` 与 `index.json`。标准 `mxfile` 可在 [diagrams.net](https://app.diagrams.net/) 打开，也可在 FocusCode 的图文教程弹窗中点击“在本地 draw.io 中编辑”直接拖拽修改。

应用内的 AI 图文题解和本地 draw.io 画布依赖 `public/drawio/`，该目录已随仓库内置（draw.io v32.0.2，约 111 MB）。`npm run dev` 与 `npm run build` 仍会执行 `predev` / `prebuild` 检查版本戳，内置版本匹配时直接跳过，断网也能正常开发与构建。

如需重新拉取或升级：

```bash
npm run drawio:fetch   # 校验版本戳；缺失时重新下载并校验 SHA-256 官方 draw.war
```

## 题库生成

缓存与脚本位于：

- `.cache/problem-bank/`：公开元数据与 Java 参考解缓存；
- `src/data/briefs/`：200 道题逐题撰写的讲解摘要；
- `scripts/build-problem-bank.ts`：聚合 brief、推导 Java 判题配置、编译运行参考解并生成 `src/data/problemBank.generated.json`。

重新生成：

```bash
npx tsx scripts/build-problem-bank.ts
```

## 平台能力

- **LeetCode（桌面端与 Web 共享）**：桌面端通过官方登录窗口完成扫码或短信认证；会话保存在 `~/.focuscode/credentials/leetcode.json`，由桌面端内置的唯一认证服务持有。桌面 Rust 命令与 Web 本机代理都委托该服务，按固定 GraphQL 网关和白名单 REST 能力发请求；Web 端粘贴 Cookie 导入也会先校验再写入同一本机凭据文件，反向同步到桌面端。平台题仍走 LeetCode 自身编译环境。
- **牛客（桌面端与 Web 共享）**：官方网页登录与本机凭据文件持久化；支持完整题单、题面、Java 模板、进度、最近代码、提交历史、自测、提交与收藏。Web 端复用桌面端已建立的牛客会话并实时同步登录/退出状态；按固定域名和固定能力代理，不开放任意 URL、方法或请求头，不绕过会员锁。
- **Web 本机安全边界**：`127.0.0.1:8787` 仅允许明确配置的本地 Origin，`/api/auth/bootstrap` 签发的短时会话与 CSRF Token 只保存在页面内存，请求必须同时携带；内部认证服务使用 `0600` 权限的安装级随机令牌。第三方 Cookie、CSRF Token 与判题 Token 只存在于 Rust 进程与本机凭据文件，不进入前端响应、日志、`localStorage` 或 IndexedDB。
- **旧凭据迁移**：旧版 `.focuscode.local.json` 只作为一次性迁移来源；成功导入本机凭据文件后立即删除，校验或写入失败时保留原文件用于回滚。新链路不再创建该明文文件。
- **题目资料、AI 题解与视频**：结构化讲解、图文教程、B 站 / 本机缓存视频、分镜脚本与复盘笔记统一收进题目工作区的“资料 · 笔记”抽屉；AI 生成的题解通过独立的“AI 题解”入口阅读与导出，正文保存为 Markdown，Draw.io 图示转为 PNG 嵌入；本机视频按需生成 1080p MP4。
- **MCP Server**：`npm run mcp` 启动，保留题目、讲义、分镜、视频、提交与学习包工具。

## 数据与合规边界

- 本地 200 题的题面为独立重写摘要，测试用例由本地参考解校验；会员题明确标记并在本地提供自建题面与用例。
- 参考解整理自 MIT 许可的 [walkccc/LeetCode](https://github.com/walkccc/LeetCode) 与 [neetcode-gh/leetcode](https://github.com/neetcode-gh/leetcode)，以及本地手写实现；详见 `THIRD_PARTY_NOTICES.md`。
- 学习进度、笔记、收藏、偏好和代码草稿属于持久数据：Web 端保存在独立的 IndexedDB 学习库，桌面端由 Rust 事务写入应用数据目录的 `focuscode-learning.db`，并维护最近一次可用的 JSON 备份。旧版 `focuscode.snapshot.v1` 与 `focuscode-snapshot.json` 会在首次启动时自动拆分迁移，原数据不会被删除。
- 自动生成的讲义和视频索引属于可删除缓存：Web 端使用单独的 IndexedDB 缓存库，桌面端使用 `focuscode-cache.json` 与应用数据目录下的生成视频目录。设置中的“清理缓存”不会触碰学习记录。
- 本地学习数据库损坏时会先隔离原文件并尝试从备份恢复；没有可用备份时停止自动写入并提示用户重试或显式重置，不会用空数据直接覆盖。
- 未配置云端 TTS 时，旁白文本不会发送给语音服务。
- 本机 Java 执行已限制时间和输出，但仍是个人学习工具；不要提交恶意代码。
