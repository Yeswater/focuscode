#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tauriConfigPath = path.join(projectRoot, "src-tauri", "tauri.conf.json");
const tauriConfig = JSON.parse(readFileSync(tauriConfigPath, "utf8"));
const productName = tauriConfig.productName ?? "FocusCode";
const bundleIdentifier = tauriConfig.identifier ?? "com.focuscode.desktop";
const appVersion = tauriConfig.version ?? "0.0.0";
const appPath = path.join(
  projectRoot,
  "src-tauri",
  "target",
  "release",
  "bundle",
  "macos",
  `${productName}.app`,
);
const dmgDirectory = path.join(
  projectRoot,
  "src-tauri",
  "target",
  "release",
  "bundle",
  "dmg",
);

function run(command, args) {
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    encoding: "utf8",
  });
  if (result.error) {
    throw result.error;
  }
  if (result.status !== 0) {
    const details = [result.stdout, result.stderr].filter(Boolean).join("\n").trim();
    throw new Error(`${command} ${args.join(" ")} 失败${details ? `\n${details}` : ""}`);
  }
  return `${result.stdout ?? ""}${result.stderr ?? ""}`;
}

function tryRun(command, args) {
  const result = spawnSync(command, args, {
    cwd: projectRoot,
    encoding: "utf8",
  });
  if (result.error || result.status !== 0) {
    return null;
  }
  return `${result.stdout ?? ""}${result.stderr ?? ""}`;
}

function verifySignedApp(targetPath, expectedIdentifier) {
  run("codesign", ["--verify", "--deep", "--strict", "--verbose=2", targetPath]);
  const details = run("codesign", ["-dvvv", targetPath]);
  const requirements = run("codesign", ["-d", "-r-", targetPath]);
  const expectedRequirement = `designated => identifier "${expectedIdentifier}"`;
  if (!details.includes(`Identifier=${expectedIdentifier}`)) {
    throw new Error(`签名 Identifier 不符合预期：\n${details}`);
  }
  if (!requirements.includes(expectedRequirement)) {
    throw new Error(`Designated Requirement 不符合预期：\n${requirements}`);
  }
}

function resolveDmgPath() {
  const prefix = `${productName}_${appVersion}_`;
  if (existsSync(dmgDirectory)) {
    const matches = readdirSync(dmgDirectory)
      .filter((fileName) => fileName.endsWith(".dmg") && fileName.startsWith(prefix))
      .map((fileName) => path.join(dmgDirectory, fileName))
      .sort((left, right) => statSync(right).mtimeMs - statSync(left).mtimeMs);
    if (matches.length > 0) {
      return matches[0];
    }
  }
  const architecture =
    process.arch === "arm64" ? "aarch64" : process.arch === "x64" ? "x64" : process.arch;
  return path.join(dmgDirectory, `${productName}_${appVersion}_${architecture}.dmg`);
}

function rebuildDmg(targetAppPath) {
  mkdirSync(dmgDirectory, { recursive: true });
  const dmgPath = resolveDmgPath();
  const stagingDirectory = realpathSync(
    mkdtempSync(path.join(os.tmpdir(), "focuscode-dmg-")),
  );
  try {
    const stagedAppPath = path.join(stagingDirectory, `${productName}.app`);
    run("ditto", [targetAppPath, stagedAppPath]);
    symlinkSync("/Applications", path.join(stagingDirectory, "Applications"));
    run("hdiutil", [
      "create",
      "-volname",
      productName,
      "-srcfolder",
      stagingDirectory,
      "-ov",
      "-format",
      "UDZO",
      dmgPath,
    ]);
  } finally {
    rmSync(stagingDirectory, { recursive: true, force: true });
  }
  return dmgPath;
}

function verifyDmg(dmgPath, expectedIdentifier) {
  const mountDirectory = realpathSync(
    mkdtempSync(path.join(os.tmpdir(), "focuscode-dmg-mount-")),
  );
  let attached = false;
  try {
    run("hdiutil", [
      "attach",
      "-nobrowse",
      "-readonly",
      "-mountpoint",
      mountDirectory,
      dmgPath,
    ]);
    attached = true;
    const mountedAppPath = path.join(mountDirectory, `${productName}.app`);
    if (!existsSync(mountedAppPath)) {
      throw new Error(`DMG 中未找到 ${productName}.app。`);
    }
    verifySignedApp(mountedAppPath, expectedIdentifier);
  } finally {
    if (attached) {
      const detachResult = spawnSync("hdiutil", ["detach", mountDirectory, "-quiet"], {
        cwd: projectRoot,
        encoding: "utf8",
      });
      if (detachResult.status !== 0) {
        spawnSync("hdiutil", ["detach", mountDirectory, "-force", "-quiet"], {
          cwd: projectRoot,
          encoding: "utf8",
        });
      }
    }
    rmSync(mountDirectory, { recursive: true, force: true });
  }
}

if (process.platform !== "darwin") {
  console.log("当前平台不是 macOS，跳过本机签名。");
  process.exit(0);
}

if (!existsSync(appPath)) {
  console.error(
    `未找到 ${path.relative(projectRoot, appPath)}。请先执行 npm run desktop:build 或 npx tauri build。`,
  );
  process.exit(1);
}

const configuredIdentity =
  process.env.APPLE_SIGNING_IDENTITY ?? tauriConfig.bundle?.macOS?.signingIdentity;
if (configuredIdentity && configuredIdentity !== "-") {
  console.log(`检测到签名身份“${configuredIdentity}”，保留现有签名，跳过本机重签。`);
  process.exit(0);
}

const existingSignature = tryRun("codesign", ["-dvvv", appPath]) ?? "";
if (!existingSignature.includes("Signature=adhoc") && existingSignature.includes("Authority=")) {
  console.log("检测到应用已使用证书签名，保留现有签名，跳过本机重签。");
  process.exit(0);
}

const escapedIdentifier = bundleIdentifier.replaceAll('"', '\\"');
const explicitRequirement = `=designated => identifier "${escapedIdentifier}"`;

console.log(`正在为 ${productName}.app 固定本机签名身份：${bundleIdentifier}`);
run("xattr", ["-cr", appPath]);
run("codesign", [
  "--force",
  "--deep",
  "--sign",
  "-",
  "--identifier",
  bundleIdentifier,
  "--requirements",
  explicitRequirement,
  appPath,
]);
verifySignedApp(appPath, bundleIdentifier);
console.log(`Designated Requirement 已固定为：designated => identifier "${bundleIdentifier}"`);
console.log("以后重新编译仍可沿用钥匙串授权；首次使用新身份时请点一次“始终允许”。");

const dmgPath = rebuildDmg(appPath);
verifyDmg(dmgPath, bundleIdentifier);
console.log(`安装包已更新并校验：${path.relative(projectRoot, dmgPath)}`);
