import { spawn } from "node:child_process";

const child = spawn("node_modules/.bin/tsx", ["server/mcp.ts"], {
  stdio: ["pipe", "pipe", "pipe"],
});

let nextId = 0;
const pending = new Map();

child.stdout.setEncoding("utf8");
let stdoutBuffer = "";

child.stdout.on("data", (chunk) => {
  stdoutBuffer += chunk;
  let index = stdoutBuffer.indexOf("\n");
  while (index >= 0) {
    const line = stdoutBuffer.slice(0, index).trim();
    stdoutBuffer = stdoutBuffer.slice(index + 1);
    index = stdoutBuffer.indexOf("\n");
    if (!line) continue;
    try {
      const message = JSON.parse(line);
      const pendingItem = pending.get(message.id);
      if (pendingItem) {
        pending.delete(message.id);
        clearTimeout(pendingItem.timeout);
        if (message.error) pendingItem.reject(new Error(message.error.message));
        else pendingItem.resolve(message.result);
      }
    } catch {
      // Ignore notifications and non-JSON output.
    }
  }
});

child.stderr.on("data", (chunk) => process.stderr.write(chunk));

function request(method, params = {}) {
  const id = ++nextId;
  return new Promise((resolve, reject) => {
    const timeout = setTimeout(() => {
      pending.delete(id);
      reject(new Error(`MCP timeout waiting for ${method}`));
    }, 180000);
    pending.set(id, { resolve, reject, timeout });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
  });
}

try {
  const initialized = await request("initialize", {
    protocolVersion: "2025-03-26",
    capabilities: {},
    clientInfo: { name: "focuscode-smoke", version: "0.1.0" },
  });
  child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
  const tools = await request("tools/list");
  const topics = await request("tools/call", { name: "list_topics", arguments: {} });
  const topicPayload = JSON.parse(topics.content[0].text);
  const explanation = await request("tools/call", { name: "generate_explanation", arguments: { topicId: "two-sum" } });
  const script = await request("tools/call", { name: "generate_video_script", arguments: { topicId: "two-sum" } });
  const review = await request("tools/call", { name: "get_review_queue", arguments: {} });
  const video = await request("tools/call", { name: "export_video", arguments: { topicId: "two-sum" } });
  const videoPayload = JSON.parse(video.content[0].text);
  if (videoPayload.hasAudio !== true) {
    throw new Error("导出的视频没有音频流");
  }
  if (
    videoPayload.renderVersion !== 2 ||
    videoPayload.width !== 1920 ||
    videoPayload.height !== 1080
  ) {
    throw new Error("导出的视频不是新版 1080p 视觉讲解");
  }
  console.log("MCP server:", initialized.serverInfo.name, initialized.serverInfo.version);
  console.log("MCP tools:", tools.tools.map((tool) => tool.name).join(", "));
  console.log("MCP topics:", topicPayload.length);
  console.log("MCP explanation:", explanation.content[0].text.split("\n").length, "lines");
  console.log("MCP video script:", script.content[0].text.includes("00:00-00:20") ? "storyboard ready" : "missing storyboard");
  console.log(
    "MCP rendered video:",
    videoPayload.filename,
    `${videoPayload.durationSeconds}s`,
    `${Math.round(videoPayload.sizeBytes / 1024)}KB`,
    `${videoPayload.width}x${videoPayload.height}`,
    `voice=${videoPayload.narrationVoice}`,
    `provider=${videoPayload.audioProvider}`,
    `render=v${videoPayload.renderVersion}`,
    "audio=yes",
  );
  console.log("MCP review queue:", JSON.parse(review.content[0].text).total);
  console.log("MCP smoke passed");
} finally {
  child.kill();
}
