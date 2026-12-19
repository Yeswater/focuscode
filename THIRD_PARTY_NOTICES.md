# Third-party notices

FocusCode 的本地 Hot 200 参考解与教学材料参考了以下开源项目。各项目版权归原作者所有。

## walkccc/LeetCode

- URL: https://github.com/walkccc/LeetCode
- License: MIT
- Usage: 198 道题目的 Java 参考实现基础，经本地适配与修正后用于本地判题与教学展示。

## neetcode-gh/leetcode

- URL: https://github.com/neetcode-gh/leetcode
- License: MIT
- Usage: 第 994 题 Java 参考实现基础。

第 480 题的 Java 参考实现为 FocusCode 本地手写。

## 桌面运行时资源（由 `npm run desktop:runtime` 准备）

- **Eclipse Temurin / OpenJDK**：精简运行时由本机 JDK 经 `jlink` 生成，遵循其 GPLv2 with Classpath Exception 等许可。
- **ffmpeg / ffprobe**：来自 `ffmpeg-static` / `ffprobe-static` 的静态构建，遵循 FFmpeg 对应的 LGPL/GPL 许可；分发时请随包保留其许可证文件。
- **Noto Sans CJK SC**：来自 Google Noto CJK，遵循 SIL Open Font License 1.1。

## DayuanJiang/next-ai-draw-io

- URL: https://github.com/DayuanJiang/next-ai-draw-io
- License: Apache-2.0
- Usage: 借鉴其“AI 通过工具生成 draw.io XML + 本地 draw.io 画布渲染”的交互方案；`src/lib/drawio-compact.ts` 的紧凑 mxCell 解析与展开逻辑改编自其 `packages/mcp-server/src/xml-attributes.ts` 与 `compact-cells.ts`，`scripts/fetch-drawio.mjs` 的本地 draw.io 下载与解包逻辑改编自其 `scripts/fetch-drawio.mjs` 与 `scripts/drawio-zip.mjs`。

## draw.io

- URL: https://github.com/jgraph/drawio
- License: Apache-2.0
- Usage: 官方 draw.io 发行包（v32.0.2 的 `draw.war`，经 SHA-256 校验后解压）已内置在 `public/drawio/` 并随应用打包，用于在应用内本地渲染和编辑 AI 生成的图示；`npm run drawio:fetch` 可在缺失时重新拉取。
