#!/usr/bin/env node
import fs from "node:fs/promises";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { topics } from "../src/data/topics";
import { createStudy } from "../src/lib/study";
import { readStore, writeStore } from "./store";
import { LocalAuthServiceClient } from "./auth-service";
import { renderStudyVideo } from "./video-renderer";

const auth = new LocalAuthServiceClient();

const server = new McpServer({
  name: "focuscode",
  version: "0.6.0",
});

server.registerTool(
  "list_topics",
  {
    title: "列出题目",
    description: "列出 FocusCode 当前收录的示例题库。",
    inputSchema: {
      platform: z.enum(["LeetCode", "牛客网"]).optional(),
      difficulty: z.enum(["Easy", "Medium", "Hard"]).optional(),
    },
  },
  async ({ platform, difficulty }) => ({
    content: [
      {
        type: "text",
        text: JSON.stringify(
          topics
            .filter((topic) => !platform || topic.platform === platform)
            .filter((topic) => !difficulty || topic.difficulty === difficulty)
            .map(({ id, title, difficulty, platform, tags, externalUrl }) => ({
              id,
              title,
              difficulty,
              platform,
              tags,
              externalUrl,
            })),
          null,
          2,
        ),
      },
    ],
  }),
);

server.registerTool(
  "get_topic",
  {
    title: "获取题目",
    description: "读取题面、标签、提示、外部链接和现有讲解。",
    inputSchema: { topicId: z.string() },
  },
  async ({ topicId }) => {
    const topic = topics.find((item) => item.id === topicId);
    if (!topic) return { content: [{ type: "text", text: "题目不存在" }] };
    const store = await readStore();
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              ...topic,
              savedExplanation: store.explanations[topic.id] ?? null,
              savedStudy: store.studies[topic.id] ?? null,
              savedVideo: store.videos[topic.id] ?? null,
              userNote: store.notes[topic.id] ?? null,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.registerTool(
  "sync_platform_problems",
  {
    title: "同步平台题库",
    description: "读取 LeetCode 用户已授权题库列表，缓存免费题标识、状态和回源链接，不抓取付费或私有内容。",
    inputSchema: {
      limit: z.number().int().min(1).max(100).default(30),
      skip: z.number().int().nonnegative().default(0),
      difficulty: z.enum(["Easy", "Medium", "Hard"]).optional(),
      problems: z.array(z.record(z.any())).optional(),
    },
  },
  async ({ problems }) => {
    const store = await readStore();
    const mapped = (problems ?? []).map((item) => ({
      remoteId: String(item.remoteId ?? item.titleSlug ?? ""),
      title: String(item.title ?? ""),
      difficulty: (item.difficulty ?? "Easy") as "Easy" | "Medium" | "Hard",
      platform: "LeetCode" as const,
      tags: Array.isArray(item.tags) ? item.tags.map(String).slice(0, 8) : [],
      externalUrl: String(item.externalUrl ?? `https://leetcode.cn/problems/${item.remoteId ?? item.titleSlug}/`),
      paidOnly: Boolean(item.paidOnly),
      progress: String(item.progress ?? "new"),
      syncedAt: Date.now(),
    })).filter((item) => item.remoteId && item.title && !item.paidOnly);
    if (mapped.length) {
      store.platformProblems = [...mapped, ...store.platformProblems.filter((item) => !mapped.some((next) => next.remoteId === item.remoteId))].slice(0, 500);
      await writeStore(store);
      return { content: [{ type: "text", text: JSON.stringify({ saved: mapped.length, problems: mapped }, null, 2) }] };
    }
    return { content: [{ type: "text", text: "MCP 不再读取浏览器 Cookie。请先在 FocusCode App 登录；平台提交会通过共享本机认证服务读取系统凭据库。" }] };
  },
);

server.registerTool(
  "get_cached_platform_problem",
  {
    title: "读取平台题",
    description: "读取已同步的 LeetCode 免费题元数据和回源链接。",
    inputSchema: { remoteId: z.string() },
  },
  async ({ remoteId }) => {
    const store = await readStore();
    const problem = store.platformProblems.find((item) => item.remoteId === remoteId);
    return { content: [{ type: "text", text: problem ? JSON.stringify(problem, null, 2) : "平台题未同步或不存在。" }] };
  },
);

server.registerTool(
  "generate_explanation",
  {
    title: "生成讲义",
    description: "用固定教学模板生成通俗讲义，包含一句话思路、步骤、面试表达、复杂度与易错点。",
    inputSchema: { topicId: z.string() },
  },
  async ({ topicId }) => {
    const topic = topics.find((item) => item.id === topicId);
    if (!topic) return { content: [{ type: "text", text: "内置题不存在；平台题因版权边界不自动生成题面复述。" }] };
    const generated = createStudy(topic);
    const store = await readStore();
    store.studies[topicId] = { explanation: generated.explanation, videoScript: generated.videoScript, generatedAt: generated.generatedAt };
    await writeStore(store);
    return { content: [{ type: "text", text: generated.explanation }] };
  },
);

server.registerTool(
  "generate_video_script",
  {
    title: "生成视频脚本",
    description: "生成分镜、画面、旁白和录制建议，让讲义可以直接变成短视频。",
    inputSchema: { topicId: z.string() },
  },
  async ({ topicId }) => {
    const topic = topics.find((item) => item.id === topicId);
    if (!topic) return { content: [{ type: "text", text: "内置题不存在。" }] };
    const generated = createStudy(topic);
    const store = await readStore();
    store.studies[topicId] = { explanation: generated.explanation, videoScript: generated.videoScript, generatedAt: generated.generatedAt };
    await writeStore(store);
    return { content: [{ type: "text", text: generated.videoScript }] };
  },
);

server.registerTool(
  "save_explanation",
  {
    title: "保存讲解",
    description:
      "保存人人都能理解的结构化 Markdown 讲解，建议包含一句话思路、步骤、图解、代码、易错点和复杂度。",
    inputSchema: {
      topicId: z.string(),
      explanation: z.string().min(30),
    },
  },
  async ({ topicId, explanation }) => {
    if (!topics.some((topic) => topic.id === topicId)) {
      return { content: [{ type: "text", text: "题目不存在" }] };
    }
    const store = await readStore();
    store.explanations[topicId] = explanation;
    await writeStore(store);
    return { content: [{ type: "text", text: `已保存 ${topicId} 的讲解。` }] };
  },
);

server.registerTool(
  "save_submission",
  {
    title: "保存答案",
    description: "保存 Agent 或用户生成的答案，并标记是否通过。",
    inputSchema: {
      topicId: z.string(),
      code: z.string().min(10),
      passed: z.boolean().default(false),
      durationMs: z.number().nonnegative().default(0),
    },
  },
  async ({ topicId, code, passed, durationMs }) => {
    if (!topics.some((topic) => topic.id === topicId)) {
      return { content: [{ type: "text", text: "题目不存在" }] };
    }
    const store = await readStore();
    store.submissions.unshift({
      topicId,
      code,
      passed,
      durationMs,
      createdAt: Date.now(),
    });
    store.submissions = store.submissions.slice(0, 100);
    await writeStore(store);
    return { content: [{ type: "text", text: "答案已保存。" }] };
  },
);

server.registerTool(
  "submit_to_leetcode",
  {
    title: "提交到 LeetCode",
    description: "使用本机已保存的授权凭据，把用户答案提交到 LeetCode 并轮询平台真实判题。",
    inputSchema: {
      slug: z.string(),
      questionId: z.string(),
      code: z.string().min(10),
      langSlug: z.string().default("javascript"),
    },
  },
  async ({ slug, questionId, code, langSlug }) => {
    try {
      if (
        !/^[a-z0-9-]{1,120}$/.test(slug) ||
        !/^\d{1,20}$/.test(questionId)
      ) {
        throw new Error("无效的 LeetCode 题目标识。");
      }
      const ticket = await auth.call<{ interpret_id?: string; submission_id?: string }>(
        "leetcode_rest",
        {
          pathname: `/problems/${slug}/submit/`,
          method: "POST",
          body: {
            lang: langSlug,
            question_id: questionId,
            typed_code: code,
            judge_type: "large",
            test_mode: false,
          },
        },
      );
      const submissionId = ticket.interpret_id ?? ticket.submission_id;
      if (!submissionId || !/^[A-Za-z0-9_-]{1,80}$/.test(submissionId)) {
        throw new Error("平台没有返回判题 ID。");
      }
      for (let attempt = 0; attempt < 12; attempt++) {
        const result = await auth.call<{
          state?: string;
          status_msg?: string;
          total_correct?: number;
          total_testcases?: number;
          runtime_display?: string;
          memory_display?: string;
          compile_error?: string;
          runtime_error?: string;
          code_output?: string;
          expected_output?: string;
          std_output?: string;
        }>("leetcode_rest", {
          pathname: `/submissions/detail/${submissionId}/check/`,
          method: "GET",
        });
        if (result.state !== "STARTED" && result.state !== "PENDING") {
          const output = [
            result.status_msg ?? result.state ?? "UNKNOWN",
            result.runtime_display ? `耗时 ${result.runtime_display}` : "",
            result.memory_display ? `内存 ${result.memory_display}` : "",
            result.total_correct != null
              ? `通过 ${result.total_correct}/${result.total_testcases}`
              : "",
            result.compile_error ? `编译错误：${result.compile_error}` : "",
            result.runtime_error ? `运行错误：${result.runtime_error}` : "",
            result.code_output ? `实际输出：${result.code_output}` : "",
            result.expected_output ? `期望输出：${result.expected_output}` : "",
            result.std_output ? `标准输出：${result.std_output}` : "",
          ]
            .filter(Boolean)
            .join("\n");
          const detail = {
            id: submissionId,
            statusDisplay: result.status_msg ?? result.state ?? "UNKNOWN",
            passedCount: result.total_correct,
            totalCount: result.total_testcases,
            runtimeDisplay: result.runtime_display,
            memoryDisplay: result.memory_display,
            output,
          };
          const store = await readStore();
          store.submissions.unshift({
            topicId: `remote:${slug}`,
            code,
            passed: /accepted/i.test(detail.statusDisplay),
            durationMs: 0,
            createdAt: Date.now(),
          });
          store.submissions = store.submissions.slice(0, 100);
          await writeStore(store);
          return { content: [{ type: "text", text: JSON.stringify(detail, null, 2) }] };
        }
        await new Promise((resolve) => setTimeout(resolve, 1000));
      }
      return { content: [{ type: "text", text: `提交已创建 ${submissionId}，平台判题仍在进行。` }] };
    } catch (error) {
      return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
    }
  },
);

server.registerTool(
  "get_progress",
  {
    title: "查询进度",
    description: "查询已保存答案数量、通过数量和最近提交。",
    inputSchema: {},
  },
  async () => {
    const store = await readStore();
    const solvedIds = Array.from(
      new Set(store.submissions.filter((item) => item.passed).map((item) => item.topicId)),
    );
    const failedIds = Array.from(new Set(store.submissions.filter((item) => !item.passed).map((item) => item.topicId)));
    return {
      content: [
        {
          type: "text",
          text: JSON.stringify(
            {
              totalTopics: topics.length,
              attemptedTopics: new Set(store.submissions.map((item) => item.topicId)).size,
              solvedTopics: solvedIds.length,
              solvedIds,
              recentSubmissions: store.submissions.slice(0, 10),
              reviewQueue: failedIds,
              cachedPlatformProblems: store.platformProblems.length,
              renderedVideos: Object.keys(store.videos).length,
            },
            null,
            2,
          ),
        },
      ],
    };
  },
);

server.registerTool(
  "export_video",
  {
    title: "导出讲解视频",
    description: "把内置题渲染为带算法动画、同步字幕、代码高亮与中文旁白的 1080p MP4；优先使用已配置的神经语音，并用 ffprobe 验证视频流、音频流与时长。",
    inputSchema: { topicId: z.string() },
  },
  async ({ topicId }) => {
    const topic = topics.find((item) => item.id === topicId);
    if (!topic) return { content: [{ type: "text", text: "当前只有内置题支持 MCP 一键渲染；平台题保持版权回源边界。" }] };
    try {
      const generated = createStudy(topic);
      const video = await renderStudyVideo(topic, generated.videoScript);
      const store = await readStore();
      store.videos[topicId] = video;
      store.studies[topicId] = {
        explanation: generated.explanation,
        videoScript: generated.videoScript,
        generatedAt: generated.generatedAt,
      };
      await writeStore(store);
      return { content: [{ type: "text", text: JSON.stringify(video, null, 2) }] };
    } catch (error) {
      return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }] };
    }
  },
);

server.registerTool(
  "get_review_queue",
  {
    title: "查询错题本",
    description: "返回失败提交、最近代码和 7 分钟复习步骤。",
    inputSchema: {},
  },
  async () => {
    const store = await readStore();
    const failed = store.submissions.filter((item) => !item.passed).slice(0, 10).map((item) => ({
      ...item,
      reviewMethod: "3 分钟讲思路，2 分钟默写骨架，2 分钟对比失败答案。",
    }));
    return { content: [{ type: "text", text: JSON.stringify({ total: failed.length, items: failed }, null, 2) }] };
  },
);

server.registerTool(
  "export_study_pack",
  {
    title: "导出学习包",
    description: "把题目、标准答案、AI 讲解和用户笔记导出成 Markdown。",
    inputSchema: { topicId: z.string() },
  },
  async ({ topicId }) => {
    const topic = topics.find((item) => item.id === topicId);
    if (!topic) return { content: [{ type: "text", text: "题目不存在" }] };
    const store = await readStore();
    const markdown = [
      `# ${topic.title}`,
      "",
      `- 难度：${topic.difficulty}`,
      `- 平台：${topic.platform}`,
      `- 标签：${topic.tags.join("、")}`,
      `- 原题：${topic.externalUrl}`,
      "",
      "## 题目",
      topic.prompt,
      "",
      "## 标准答案",
      "```javascript",
      topic.canonicalSolution,
      "```",
      "",
      "## 讲解",
      store.explanations[topicId] ?? topic.explanation,
      "",
      "## 视频",
      store.videos[topicId]
        ? `exports/videos/${store.videos[topicId].filename}（${store.videos[topicId].durationSeconds}s）`
        : "_尚未渲染_",
      "",
      "## 我的笔记",
      store.notes[topicId] ?? "_暂无_",
      "",
    ].join("\n");
    const filePath = `${process.cwd()}/exports/${topicId}.md`;
    await fs.mkdir(`${process.cwd()}/exports`, { recursive: true });
    await fs.writeFile(filePath, markdown, "utf8");
    return { content: [{ type: "text", text: `学习包已生成：${filePath}` }] };
  },
);

async function main() {
  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
