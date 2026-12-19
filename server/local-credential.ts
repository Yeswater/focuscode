import fs from "node:fs/promises";
import path from "node:path";
import type { LeetCodeCredential } from "../src/lib/leetcode-client";

const credentialFile = path.join(process.cwd(), ".focuscode.local.json");

export async function readLocalCredential(): Promise<LeetCodeCredential> {
  const raw = JSON.parse(await fs.readFile(credentialFile, "utf8")) as {
    credential?: LeetCodeCredential;
  };
  if (!raw.credential?.session || !raw.credential.csrf) {
    throw new Error("没有本机 LeetCode 授权凭据。请先在 FocusCode App 登录。");
  }
  return raw.credential;
}
