# FocusCode

面向算法笔试与面试手撕的本机优先训练工作台，内置 Hot 200 本地题库、Java 21 判题、逐题图文与视频讲解，以及能结合题目上下文的 AI Agent。

> 今日推荐 → 读题澄清 → 口述思路 → 限时编码 → 本地判题 → 图文 / 视频 → 复盘 → 间隔复习

## 功能特性

- **本地题库与判题**：Hot 200 全量内置，200 份 Java 参考解经真实编译运行校验；支持普通方法、设计题、链表 / 树 / 图、浮点误差与无序比较等规则。4 道 LeetCode 会员题提供自建题面与用例。
- **图文教程与视频**：200 道题内置四章图文讲解，可导出 `.drawio` 并在应用内本地 draw.io 画布编辑；视频优先嵌入 B 站，无 BV 号或离线时使用按需生成的 1080p 本机缓存。
- **训练工作区**：顶部页面标签栏、可折叠侧栏、全局搜索（`⌘/Ctrl+K`）、最近页面（`⌘/Ctrl+E`）、独立 Agent 标签（`⌘/Ctrl+N`）、模拟面试、题型速查与间隔复习。
- **内置 Agent**：默认 DeepSeek，兼容 OpenAI 接口，保存 Key 后自动读取 `/models`。可读取当前题面与代码、运行样例、生成 draw.io 图示；代码修改先展示差异，确认后应用并支持撤销；回答可保存为 Markdown + PNG 的 AI 题解。
- **平台账号**：桌面端与 Web 共享 LeetCode、牛客登录态，支持题单、提交、历史与进度同步；登录通过官方窗口完成。
- **桌面端**：Tauri 2 + Rust 外壳，内置精简 Java 21 运行时、ffmpeg 与中文字体；学习数据由 Rust 事务写入本机数据库。MCP Server 可通过 `npm run mcp` 启动。

## 下载安装

- [GitHub Releases](https://github.com/Yeswater/focuscode/releases) 提供 macOS（Apple Silicon）DMG 与 Windows（x64）EXE / MSI。
- macOS 首次启动若被 Gatekeeper 拦截，请右键应用选择“打开”；Windows 运行 `*-setup.exe` 或 `.msi`。

## 快速开始

```bash
npm install
npm run dev  # 本机代理 127.0.0.1:8787 + Vite http://localhost:5173
```

本地判题需要 Java 21。使用 `npm run preview` 单独预览时，可另开终端运行 `npm run proxy` 启动本机代理。

## 桌面端

```bash
npm run desktop:runtime  # 准备精简 JRE、ffmpeg/ffprobe 与中文字体
npm run desktop:dev      # 开发运行
npm run desktop:check    # cargo check
npm run desktop:build    # 生成安装包
```

`.github/workflows/desktop.yml` 在推送 `v*` 标签时自动构建 macOS / Windows 安装包、生成 `SHA256SUMS.txt` 并创建 GitHub Release。正式 macOS 发布需配置 `APPLE_CERTIFICATE`、`APPLE_CERTIFICATE_PASSWORD` 与 `APPLE_SIGNING_IDENTITY` 等 Secrets。

## Agent 配置

在「设置 → 模型与 Agent」中选择 Provider：默认 DeepSeek（仅需 API Key，接口固定为 `https://api.deepseek.com`），也可填写 OpenAI 兼容接口与模型。API Key 与平台凭据保存在 `~/.focuscode/credentials/*.json`（目录权限 `0700`、文件 `0600`，可用 `FOCUSCODE_HOME` 覆盖），不会进入前端存储或模型上下文；本地文件缺失时才会回退读取系统钥匙串。

## 数据与合规

- 学习记录、笔记、收藏与草稿持久保存在本机：Web 端为 IndexedDB，桌面端为应用数据目录中的 SQLite 数据库与 JSON 备份；“清理缓存”不会删除学习记录。
- 题库题面为独立重写摘要，参考解来源与许可证见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 本机 Java 判题已限制时间、内存与输出，但仍是个人学习工具，请勿提交恶意代码。未配置云端 TTS 时，旁白文本不会离开本机。

## 开发校验

```bash
npm run typecheck
npm test
npm run build
cargo test --manifest-path src-tauri/Cargo.toml
```

## 更多文档

- [功能整合与 Agent 设计](docs/feature-consolidation-design.md)
- [LeetCode 接入](docs/leetcode-cn-integration.md)
- [牛客接入](docs/nowcoder-integration.md)
