import assert from "node:assert/strict";
import test from "node:test";

import { hasStableSigningIdentity } from "./signature-policy.mjs";

test("带 Authority 与 TeamIdentifier 的证书签名被视为稳定签名", () => {
  const details = [
    "Identifier=com.focuscode.desktop",
    "Authority=Developer ID Application: Example (ABCDE12345)",
    "TeamIdentifier=ABCDE12345",
  ].join("\n");

  assert.equal(hasStableSigningIdentity(details), true);
});

test("ad-hoc 或缺少 TeamIdentifier 的签名不会被误判为稳定签名", () => {
  const adHocDetails = [
    "Identifier=com.focuscode.desktop",
    "Authority=Local",
    "Signature=adhoc",
    "TeamIdentifier=not set",
  ].join("\n");
  const missingTeam = [
    "Identifier=com.focuscode.desktop",
    "Authority=Developer ID Application: Example",
  ].join("\n");
  const missingAuthority = [
    "Identifier=com.focuscode.desktop",
    "TeamIdentifier=ABCDE12345",
  ].join("\n");

  assert.equal(hasStableSigningIdentity(adHocDetails), false);
  assert.equal(hasStableSigningIdentity(missingTeam), false);
  assert.equal(hasStableSigningIdentity(missingAuthority), false);
});
