import { execFileSync } from "node:child_process";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import ffmpegPath from "ffmpeg-static";
import ffprobeStatic from "ffprobe-static";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const resources = path.join(root, "src-tauri", "resources");
const exe = process.platform === "win32" ? ".exe" : "";

async function exists(file) {
  try {
    await fs.access(file);
    return true;
  } catch {
    return false;
  }
}

function findJdkHome() {
  const fromEnv = process.env.JAVA_HOME;
  if (fromEnv && process.env.FOCUSCODE_SKIP_JAVA_HOME !== "1") return fromEnv;
  if (process.platform === "darwin") {
    try {
      return execFileSync("/usr/libexec/java_home", [], { encoding: "utf8" }).trim();
    } catch {
      // Fall through to PATH lookup.
    }
  }
  try {
    const javac = execFileSync(
      process.platform === "win32" ? "where" : "which",
      ["javac"],
      { encoding: "utf8" },
    )
      .split(/\r?\n/)[0]
      .trim();
    const real = execFileSync(
      process.platform === "win32" ? "powershell" : "readlink",
      process.platform === "win32" ? ["-NoProfile", "-Command", `(Get-Item '${javac}').Target`] : ["-f", javac],
      { encoding: "utf8" },
    ).trim();
    return path.resolve(path.dirname(real), "..");
  } catch {
    return null;
  }
}

async function prepareJre() {
  const target = path.join(resources, "jre");
  const javaBin = path.join(target, "bin", `java${exe}`);
  const javacBin = path.join(target, "bin", `javac${exe}`);
  if ((await exists(javaBin)) && (await exists(javacBin))) {
    console.log("JRE: already prepared");
    return;
  }
  const jdk = findJdkHome();
  if (!jdk) {
    console.warn("JRE: JAVA_HOME/javac not found; desktop build will fall back to system Java.");
    return;
  }
  const jlink = path.join(jdk, "bin", `jlink${exe}`);
  if (!(await exists(jlink))) {
    console.warn(`JRE: jlink not found at ${jlink}`);
    return;
  }
  await fs.rm(target, { recursive: true, force: true });
  execFileSync(
    jlink,
    [
      "--add-modules",
      "java.base,java.logging,java.xml,jdk.compiler,jdk.zipfs",
      "--strip-debug",
      "--no-man-pages",
      "--no-header-files",
      "--compress=zip-6",
      "--output",
      target,
    ],
    { stdio: "inherit" },
  );
  console.log(`JRE: created compact runtime at ${path.relative(root, target)}`);
}

async function prepareFfmpeg() {
  const target = path.join(resources, "ffmpeg", "bin");
  await fs.mkdir(target, { recursive: true });
  const tools = [
    ["ffmpeg", ffmpegPath],
    ["ffprobe", ffprobeStatic?.path],
  ];
  for (const [name, source] of tools) {
    const destination = path.join(target, `${name}${exe}`);
    if (await exists(destination)) {
      console.log(`${name}: already prepared`);
      continue;
    }
    if (!source || !(await exists(source))) {
      console.warn(`${name}: static binary unavailable; will fall back to PATH.`);
      continue;
    }
    await fs.copyFile(source, destination);
    if (process.platform !== "win32") await fs.chmod(destination, 0o755);
    console.log(`${name}: copied from ${path.relative(root, source)}`);
  }
}

async function prepareFont() {
  const target = path.join(resources, "fonts", "NotoSansSC-Regular.otf");
  if (await exists(target)) {
    console.log("Font: already prepared");
    return;
  }
  await fs.mkdir(path.dirname(target), { recursive: true });
  const urls = [
    "https://raw.githubusercontent.com/googlefonts/noto-cjk/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf",
    "https://github.com/googlefonts/noto-cjk/raw/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf",
  ];
  for (const url of urls) {
    try {
      const response = await fetch(url, { redirect: "follow" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const buffer = Buffer.from(await response.arrayBuffer());
      if (buffer.length < 1_000_000) throw new Error("font download too small");
      await fs.writeFile(target, buffer);
      console.log(`Font: downloaded Noto Sans CJK SC (${(buffer.length / 1024 / 1024).toFixed(1)} MB)`);
      return;
    } catch (error) {
      console.warn(`Font download failed (${url}): ${error.message}`);
    }
  }
  console.warn("Font: download unavailable; desktop app will use system CJK fallback.");
}

await fs.mkdir(resources, { recursive: true });
await prepareJre();
await prepareFfmpeg();
await prepareFont();
console.log("Desktop runtime resources are ready under src-tauri/resources.");
