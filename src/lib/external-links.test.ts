import assert from "node:assert/strict";
import test from "node:test";
import { externalLinkTarget, installExternalLinkGuard } from "./external-links";

const APP = "http://localhost:5173/";
const HOST = "localhost:5173";

test("externalLinkTarget 识别指向应用之外的 http(s) 链接", () => {
  assert.equal(
    externalLinkTarget(
      "https://leetcode.cn/problems/two-sum/solutions/",
      APP,
      HOST,
    ),
    "https://leetcode.cn/problems/two-sum/solutions/",
  );
  assert.equal(
    externalLinkTarget(
      "http://www.nowcoder.com/practice/75e8?tpId=295&tqId=40159",
      APP,
      HOST,
    ),
    "http://www.nowcoder.com/practice/75e8?tpId=295&tqId=40159",
  );
  assert.equal(
    externalLinkTarget("//www.bilibili.com/video/BV1x", APP, HOST),
    "http://www.bilibili.com/video/BV1x",
  );
});

test("externalLinkTarget 放过站内链接、下载与其它协议", () => {
  assert.equal(externalLinkTarget("/settings", APP, HOST), null);
  assert.equal(externalLinkTarget("#hint", APP, HOST), null);
  assert.equal(externalLinkTarget("http://localhost:5173/problems", APP, HOST), null);
  assert.equal(externalLinkTarget("blob:http://localhost:5173/abc", APP, HOST), null);
  assert.equal(externalLinkTarget("mailto:someone@example.com", APP, HOST), null);
  assert.equal(externalLinkTarget("javascript:alert(1)", APP, HOST), null);
  assert.equal(externalLinkTarget("", APP, HOST), null);
  assert.equal(externalLinkTarget("   ", APP, HOST), null);
  assert.equal(externalLinkTarget(null, APP, HOST), null);
});

test("externalLinkTarget 按当前页面的主机判断，端口不同即视为站外", () => {
  assert.equal(
    externalLinkTarget("http://localhost:8787/x", APP, HOST),
    "http://localhost:8787/x",
  );
  assert.equal(
    externalLinkTarget("http://localhost:8787/x", APP, "localhost:8787"),
    null,
  );
  assert.equal(
    externalLinkTarget("https://leetcode.cn/", "tauri://localhost/", "localhost"),
    "https://leetcode.cn/",
  );
});

test("installExternalLinkGuard 以捕获阶段监听点击、右键与中键", () => {
  const registered: unknown[][] = [];
  const handlers = new Set<unknown>();
  const document = {
    addEventListener(...args: unknown[]) {
      registered.push(args);
      handlers.add(args[1]);
    },
  } as unknown as Document;

  installExternalLinkGuard(document);

  assert.deepEqual(
    registered.map(([type, , capture]) => [type, capture]),
    [
      ["click", true],
      ["contextmenu", true],
      ["auxclick", true],
    ],
  );
  assert.equal(handlers.size, 1);
});
