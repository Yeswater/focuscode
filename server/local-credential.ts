import fs from "node:fs/promises";
import path from "node:path";
import type { NowCoderCredential } from "../src/lib/nowcoder-client";
import type { LeetCodeCredential } from "../src/lib/leetcode-client";

const credentialFile = path.join(process.cwd(), ".focuscode.local.json");
const nowCoderCredentialFile = path.join(process.cwd(), ".focuscode-nowcoder.local.json");

export async function readLocalCredential(): Promise<LeetCodeCredential> {
  const raw = JSON.parse(await fs.readFile(credentialFile, "utf8")) as {
    credential?: LeetCodeCredential;
  };
  if (!raw.credential?.session || !raw.credential.csrf) {
    throw new Error("没有本机 LeetCode 授权凭据。请先在 FocusCode App 登录。");
  }
  return raw.credential;
}

export async function writeNowCoderCredential(credential: NowCoderCredential) {
  await fs.writeFile(nowCoderCredentialFile, JSON.stringify(credential, null, 2), { mode: 0o600 });
}

export async function readNowCoderCredential(): Promise<NowCoderCredential> {
  const credential = JSON.parse(await fs.readFile(nowCoderCredentialFile, "utf8")) as NowCoderCredential;
  if (!credential.apiKey || !credential.token) {
    throw new Error("没有本机牛客企业 API 授权凭据。请先在 FocusCode App 配置。");
  }
  return credential;
}

export async function removeNowCoderCredential() {
  await fs.unlink(nowCoderCredentialFile);
}
