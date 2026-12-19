import { spawn } from "node:child_process";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";

export type JavaSourceFile = {
  name: string;
  content: string;
};

export type JavaRunOptions = {
  files: JavaSourceFile[];
  mainClass: string;
  stdin?: string;
  compileTimeoutMs?: number;
  runTimeoutMs?: number;
};

export type JavaRunResult = {
  ok: boolean;
  stage: "compile" | "run";
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
  durationMs: number;
};

const MAX_FILES = 8;
const MAX_TOTAL_SOURCE_BYTES = 400_000;
const MAX_STDOUT_BYTES = 200_000;
const MAX_STDERR_BYTES = 100_000;

function safeSourceName(name: string) {
  return /^[A-Za-z_$][\w$]*\.java$/.test(name);
}

function validate(options: JavaRunOptions) {
  if (!Array.isArray(options.files) || options.files.length === 0) {
    throw new Error("没有可编译的 Java 源码。");
  }
  if (options.files.length > MAX_FILES) {
    throw new Error("源码文件数量超过限制。");
  }
  if (!/^[A-Za-z_$][\w$]*$/.test(options.mainClass)) {
    throw new Error("主类名不合法。");
  }
  let total = 0;
  for (const file of options.files) {
    if (!safeSourceName(file.name)) {
      throw new Error(`文件名不合法：${file.name}`);
    }
    total += Buffer.byteLength(file.content, "utf8");
  }
  if (total > MAX_TOTAL_SOURCE_BYTES) {
    throw new Error("源码体积超过限制。");
  }
  if (Buffer.byteLength(options.stdin ?? "", "utf8") > 2_000_000) {
    throw new Error("测试数据体积超过限制。");
  }
}

type ProcessResult = {
  stdout: string;
  stderr: string;
  exitCode: number | null;
  timedOut: boolean;
};

function runProcess(
  command: string,
  args: string[],
  options: { cwd: string; stdin?: string; timeoutMs: number },
): Promise<ProcessResult> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      cwd: options.cwd,
      stdio: ["pipe", "pipe", "pipe"],
      env: {
        ...process.env,
        LANG: "C.UTF-8",
        LC_ALL: "C.UTF-8",
      },
    });
    let stdout = "";
    let stderr = "";
    let timedOut = false;
    const timer = setTimeout(() => {
      timedOut = true;
      child.kill("SIGKILL");
    }, options.timeoutMs);

    child.stdout.setEncoding("utf8");
    child.stderr.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      if (Buffer.byteLength(stdout, "utf8") < MAX_STDOUT_BYTES) stdout += chunk;
    });
    child.stderr.on("data", (chunk: string) => {
      if (Buffer.byteLength(stderr, "utf8") < MAX_STDERR_BYTES) stderr += chunk;
    });
    child.once("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.once("close", (code) => {
      clearTimeout(timer);
      resolve({ stdout, stderr, exitCode: code, timedOut });
    });
    if (options.stdin !== undefined) child.stdin.end(options.stdin);
    else child.stdin.end();
  });
}

export async function runJavaFiles(options: JavaRunOptions): Promise<JavaRunResult> {
  validate(options);
  const startedAt = Date.now();
  const workdir = await fs.mkdtemp(path.join(os.tmpdir(), "focuscode-java-"));
  const classesDir = path.join(workdir, "classes");
  await fs.mkdir(classesDir, { recursive: true });
  try {
    const sourcePaths: string[] = [];
    for (const file of options.files) {
      const target = path.join(workdir, file.name);
      await fs.writeFile(target, file.content, "utf8");
      sourcePaths.push(target);
    }
    const compile = await runProcess(
      "javac",
      ["-encoding", "UTF-8", "-d", classesDir, ...sourcePaths],
      {
        cwd: workdir,
        timeoutMs: options.compileTimeoutMs ?? 15_000,
      },
    );
    if (compile.timedOut || compile.exitCode !== 0) {
      return {
        ok: false,
        stage: "compile",
        stdout: compile.stdout,
        stderr: compile.timedOut
          ? "Java 编译超时。"
          : compile.stderr || compile.stdout || "Java 编译失败。",
        exitCode: compile.exitCode,
        timedOut: compile.timedOut,
        durationMs: Date.now() - startedAt,
      };
    }
    const run = await runProcess(
      "java",
      [
        "-Xmx256m",
        "-XX:+UseSerialGC",
        "-Dfile.encoding=UTF-8",
        "-cp",
        classesDir,
        options.mainClass,
      ],
      {
        cwd: workdir,
        stdin: options.stdin ?? "",
        timeoutMs: options.runTimeoutMs ?? 6_000,
      },
    );
    return {
      ok: !run.timedOut && run.exitCode === 0,
      stage: "run",
      stdout: run.stdout,
      stderr: run.timedOut
        ? "运行超时：代码可能在循环中无法结束，或递归过深。"
        : run.stderr,
      exitCode: run.exitCode,
      timedOut: run.timedOut,
      durationMs: Date.now() - startedAt,
    };
  } finally {
    await fs.rm(workdir, { recursive: true, force: true }).catch(() => undefined);
  }
}
