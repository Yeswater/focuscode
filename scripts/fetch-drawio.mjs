#!/usr/bin/env node
/**
 * Downloads the draw.io web app into public/drawio so the app can render and
 * edit AI-generated diagrams with a local copy (no external viewer service).
 *
 * Adapted from DayuanJiang/next-ai-draw-io (Apache-2.0):
 * scripts/fetch-drawio.mjs and scripts/drawio-zip.mjs.
 *
 * The pinned release (v32.0.2) is vendored in public/drawio/ with a
 * version.txt stamp, so a normal checkout builds offline and this script
 * exits immediately. It only downloads when the bundle is missing or out of
 * date. The release asset (draw.war) is a zip file; it is unpacked with
 * node:zlib so no extra dependency is needed, and its SHA-256 is checked
 * before anything is written. When the download fails, an existing copy is
 * kept and the app still builds.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import zlib from "node:zlib";

// Pinned because the embed protocol relies on draw.io internals; bump deliberately.
const DRAWIO_VERSION = "v32.0.2";
const DRAWIO_SHA256 =
  "3cb8abec8e9bfc7504760c9cdc9194ecf7e8de178aa2a1d668801c32ecf1a1a7";
const DOWNLOAD_URL = `https://github.com/jgraph/drawio/releases/download/${DRAWIO_VERSION}/draw.war`;

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DEST = path.join(root, "public", "drawio");
const STAMP = path.join(DEST, "version.txt");
const STRICT = process.env.FOCUSCODE_DRAWIO_STRICT === "1";

function log(message) {
  console.log(`[fetch-drawio] ${message}`);
}

function readStamp() {
  try {
    return fs.readFileSync(STAMP, "utf8").trim();
  } catch {
    return null;
  }
}

function sha256(buf) {
  return crypto.createHash("sha256").update(buf).digest("hex");
}

// Minimal zip reader: finds the central directory and inflates each entry
function* readZipEntries(buf) {
  const EOCD_SIG = 0x06054b50;
  let eocd = -1;
  for (let i = buf.length - 22; i >= Math.max(0, buf.length - 65557); i--) {
    if (buf.readUInt32LE(i) === EOCD_SIG) {
      eocd = i;
      break;
    }
  }
  if (eocd < 0) throw new Error("Not a zip file (end record not found)");

  const count = buf.readUInt16LE(eocd + 10);
  let offset = buf.readUInt32LE(eocd + 16);

  for (let n = 0; n < count; n++) {
    if (buf.readUInt32LE(offset) !== 0x02014b50) {
      throw new Error("Corrupt zip central directory");
    }
    const method = buf.readUInt16LE(offset + 10);
    const compressedSize = buf.readUInt32LE(offset + 20);
    const nameLength = buf.readUInt16LE(offset + 28);
    const extraLength = buf.readUInt16LE(offset + 30);
    const commentLength = buf.readUInt16LE(offset + 32);
    const localOffset = buf.readUInt32LE(offset + 42);
    const name = buf.toString("utf8", offset + 46, offset + 46 + nameLength);
    offset += 46 + nameLength + extraLength + commentLength;

    const localNameLength = buf.readUInt16LE(localOffset + 26);
    const localExtraLength = buf.readUInt16LE(localOffset + 28);
    const start = localOffset + 30 + localNameLength + localExtraLength;
    const raw = buf.subarray(start, start + compressedSize);

    if (name.endsWith("/")) continue;
    if (method !== 0 && method !== 8) {
      throw new Error(`Unsupported zip compression ${method} (${name})`);
    }
    yield {
      name,
      data: method === 8 ? zlib.inflateRawSync(raw) : raw,
    };
  }
}

async function main() {
  if (readStamp() === DRAWIO_VERSION) return;

  log(`Downloading draw.io ${DRAWIO_VERSION} ...`);
  let buf;
  try {
    const response = await fetch(DOWNLOAD_URL, {
      redirect: "follow",
      signal: AbortSignal.timeout(120_000),
    });
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} for ${DOWNLOAD_URL}`);
    }
    buf = Buffer.from(await response.arrayBuffer());
    const actual = sha256(buf);
    if (actual !== DRAWIO_SHA256) {
      throw new Error(`draw.war checksum mismatch (got ${actual})`);
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (fs.existsSync(path.join(DEST, "index.html"))) {
      log(`Download failed (${message}); keeping the existing copy`);
      return;
    }
    log(
      `Download failed (${message}). Local draw.io is not installed; ` +
        "diagram cards will show setup instructions until you rerun " +
        "`npm run drawio:fetch` with network access.",
    );
    if (STRICT) process.exitCode = 1;
    return;
  }

  // Unpack next to the target, then swap it in
  const tmp = `${DEST}.tmp-${process.pid}`;
  fs.rmSync(tmp, { recursive: true, force: true });
  let files = 0;
  for (const { name, data } of readZipEntries(buf)) {
    if (name.startsWith("WEB-INF/") || name.startsWith("META-INF/")) continue;
    const target = path.join(tmp, name);
    if (!target.startsWith(tmp + path.sep)) {
      throw new Error(`Unsafe path in archive: ${name}`);
    }
    fs.mkdirSync(path.dirname(target), { recursive: true });
    fs.writeFileSync(target, data);
    files += 1;
  }
  if (!fs.existsSync(path.join(tmp, "index.html"))) {
    fs.rmSync(tmp, { recursive: true, force: true });
    throw new Error("draw.war did not contain index.html");
  }
  fs.writeFileSync(path.join(tmp, "version.txt"), `${DRAWIO_VERSION}\n`);

  fs.rmSync(DEST, { recursive: true, force: true });
  fs.renameSync(tmp, DEST);
  log(`Installed ${files} files into public/drawio`);
}

main().catch((error) => {
  console.error(`[fetch-drawio] ${error?.stack || error}`);
  if (STRICT) process.exit(1);
});
