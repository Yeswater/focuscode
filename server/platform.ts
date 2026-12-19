import express from "express";
import fs from "node:fs/promises";
import path from "node:path";
import cors from "cors";
import {
  getQuickJudgeUrl,
  type NowCoderCredential,
} from "../src/lib/nowcoder-client";
import { readNowCoderCredential, removeNowCoderCredential, writeNowCoderCredential } from "./local-credential";
import { readStore, writeStore } from "./store";
import { renderStudyVideo } from "./video-renderer";
import { runJavaFiles } from "./java-runner";
import { topics } from "../src/data/topics";
import { createStudy } from "../src/lib/study";
import {
  fetchProblemDetail,
  fetchProblems,
  getSubmissionResult,
  parseLeetCodeCookie,
  requestGraphQLRaw,
  requestRestRaw,
  runOnPlatform,
  whoami,
  type LeetCodeCredential,
} from "../src/lib/leetcode-client";

type StoredCredential = { platform: "leetcode"; credential: LeetCodeCredential; username: string };

const credentialFile = path.join(process.cwd(), ".focuscode.local.json");
const app = express();
app.use(cors({ origin: [/^http:\/\/(localhost|127\.0\.0\.1):\d+$/] }));
app.use(express.json({ limit: "1mb" }));

let cachedCredential: StoredCredential | null = null;

async function saveCredential(next: StoredCredential) {
  await fs.writeFile(credentialFile, JSON.stringify(next, null, 2), { mode: 0o600 });
  cachedCredential = next;
}

async function loadCredential() {
  if (cachedCredential) return cachedCredential;
  try {
    cachedCredential = JSON.parse(await fs.readFile(credentialFile, "utf8")) as StoredCredential;
    return cachedCredential;
  } catch {
    return null;
  }
}

async function requireCredential() {
  const stored = await loadCredential();
  if (!stored) throw new Error("尚未登录 LeetCode。请先粘贴 Cookie。");
  return stored;
}

function toErrorResponse(error: unknown) {
  return {
    ok: false,
    error: error instanceof Error ? error.message : String(error),
  };
}

app.get("/api/health", async (_request, response) => {
  const stored = await loadCredential();
  let nowCoderConnected = false;
  try {
    await readNowCoderCredential();
    nowCoderConnected = true;
  } catch {
    nowCoderConnected = false;
  }
  response.json({
    ok: true,
    connected: Boolean(stored),
    username: stored?.username ?? null,
    nowCoderConnected,
  });
});

app.post("/api/leetcode/login", async (request, response) => {
  try {
    const credential = parseLeetCodeCookie(String(request.body?.cookie ?? ""));
    const user = await whoami(credential);
    await saveCredential({ platform: "leetcode", credential, username: user.username });
    response.json({ ok: true, username: user.username });
  } catch (error) {
    response.status(400).json(toErrorResponse(error));
  }
});

app.post("/api/logout", async (_request, response) => {
  cachedCredential = null;
  try {
    await fs.unlink(credentialFile);
  } catch {
    // File may not exist after an earlier logout.
  }
  response.json({ ok: true });
});

app.get("/api/leetcode/problems", async (request, response) => {
  try {
    const stored = await requireCredential();
    const result = await fetchProblems(stored.credential, {
      limit: Math.min(Number(request.query.limit ?? 30), 100),
      skip: Math.max(Number(request.query.skip ?? 0), 0),
      difficulty: request.query.difficulty as "Easy" | "Medium" | "Hard" | undefined,
    });
    response.json({ ok: true, ...result });
  } catch (error) {
    response.status(400).json(toErrorResponse(error));
  }
});

app.get("/api/leetcode/problems/:slug", async (request, response) => {
  try {
    const stored = await requireCredential();
    const detail = await fetchProblemDetail(stored.credential, request.params.slug);
    response.json({ ok: true, detail });
  } catch (error) {
    response.status(400).json(toErrorResponse(error));
  }
});

app.post("/api/leetcode/graphql", async (request, response) => {
  try {
    const stored = await loadCredential();
    const credential = stored?.credential ?? { session: "", csrf: "" };
    const endpoint = request.body?.endpoint === "noj-go" ? "noj-go" : "main";
    const payload = await requestGraphQLRaw(
      credential,
      String(request.body?.query ?? ""),
      (request.body?.variables ?? {}) as Record<string, unknown>,
      endpoint,
    );
    response.json(payload);
  } catch (error) {
    response.status(400).json(toErrorResponse(error));
  }
});

app.post("/api/leetcode/rest", async (request, response) => {
  try {
    const stored = await requireCredential();
    const method = request.body?.method === "POST" ? "POST" : "GET";
    const payload = await requestRestRaw(
      stored.credential,
      String(request.body?.pathname ?? ""),
      method,
      request.body?.body ?? undefined,
    );
    response.json(payload);
  } catch (error) {
    response.status(400).json(toErrorResponse(error));
  }
});

app.post("/api/leetcode/run", async (request, response) => {
  try {
    const stored = await requireCredential();
    response.json({ ok: true, ...(await runOnPlatform(stored.credential, request.body)) });
  } catch (error) {
    response.status(400).json(toErrorResponse(error));
  }
});

app.get("/api/leetcode/submissions/:submissionId", async (request, response) => {
  try {
    const stored = await requireCredential();
    response.json({
      ok: true,
      ...(await getSubmissionResult(stored.credential, request.params.submissionId)),
    });
  } catch (error) {
    response.status(400).json(toErrorResponse(error));
  }
});

app.post("/api/nowcoder/connect", async (request, response) => {
  try {
    const credential: NowCoderCredential = {
      apiKey: String(request.body?.apiKey ?? "").trim(),
      token: String(request.body?.token ?? "").trim(),
    };
    await writeNowCoderCredential(credential);
    response.json({ ok: true, connected: true, scope: "enterprise-judge-url" });
  } catch (error) {
    response.status(400).json(toErrorResponse(error));
  }
});

app.post("/api/nowcoder/disconnect", async (_request, response) => {
  try {
    await removeNowCoderCredential();
    response.json({ ok: true });
  } catch {
    response.json({ ok: true });
  }
});

app.post("/api/nowcoder/judge-url", async (request, response) => {
  try {
    const credential = await readNowCoderCredential();
    const result = await getQuickJudgeUrl(credential, {
      paperId: String(request.body?.paperId ?? ""),
      userKey: String(request.body?.userKey ?? ""),
    });
    const store = await readStore();
    store.nowCoderJudgeRequests.unshift({
      paperId: String(request.body?.paperId ?? ""),
      userKey: String(request.body?.userKey ?? ""),
      url: result.url,
      createdAt: Date.now(),
    });
    store.nowCoderJudgeRequests = store.nowCoderJudgeRequests.slice(0, 20);
    await writeStore(store);
    response.json({ ok: true, ...result });
  } catch (error) {
    response.status(400).json(toErrorResponse(error));
  }
});

app.post("/api/videos/render", async (request, response) => {
  try {
    const topicId = String(request.body?.topicId ?? "");
    const topic = topics.find((item) => item.id === topicId);
    if (!topic) throw new Error("只有内置题支持当前本机视频渲染；平台题先保存通用学习模板后回源学习。");
    const videoScript = String(request.body?.videoScript ?? createStudy(topic).videoScript);
    const video = await renderStudyVideo(topic, videoScript);
    const store = await readStore();
    store.videos[topicId] = video;
    await writeStore(store);
    response.json({ ok: true, video });
  } catch (error) {
    response.status(400).json(toErrorResponse(error));
  }
});

app.post("/api/judge/java", async (request, response) => {
  try {
    const files = Array.isArray(request.body?.files) ? request.body.files : [];
    const mainClass = String(request.body?.mainClass ?? "");
    const stdin = String(request.body?.stdin ?? "");
    const result = await runJavaFiles({
      files: files.map((file: { name?: unknown; content?: unknown }) => ({
        name: String(file?.name ?? ""),
        content: String(file?.content ?? ""),
      })),
      mainClass,
      stdin,
    });
    response.json(result);
  } catch (error) {
    response.status(400).json(toErrorResponse(error));
  }
});

app.get("/api/videos/:topicId", async (request, response) => {
  try {
    const store = await readStore();
    const video = store.videos[request.params.topicId];
    if (!video) throw new Error("该题还没有已渲染视频。");
    response.json({ ok: true, video });
  } catch (error) {
    response.status(400).json(toErrorResponse(error));
  }
});

app.use("/media/videos", express.static(path.join(process.cwd(), "exports", "videos")));

const port = Number(process.env.FOCUSCODE_PROXY_PORT ?? 8787);
app.listen(port, "127.0.0.1", () => {
  console.log(`FocusCode platform proxy listening on http://127.0.0.1:${port}`);
});
