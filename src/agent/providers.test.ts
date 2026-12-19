import assert from "node:assert/strict";
import test from "node:test";
import {
  DEEPSEEK_DEFAULT_MODEL,
  DEEPSEEK_FLASH_MODEL,
  DEEPSEEK_MODELS,
  DEEPSEEK_PRO_MODEL,
  normalizeDeepSeekModel,
} from "./providers";

test("DeepSeek presets use Flash by default and expose Pro", () => {
  assert.equal(DEEPSEEK_FLASH_MODEL, "deepseek-flash");
  assert.equal(DEEPSEEK_PRO_MODEL, "deepseek-v4-pro");
  assert.equal(DEEPSEEK_DEFAULT_MODEL, DEEPSEEK_FLASH_MODEL);
  assert.deepEqual(
    DEEPSEEK_MODELS.map((model) => model.id),
    [DEEPSEEK_FLASH_MODEL, DEEPSEEK_PRO_MODEL],
  );
});

test("normalizeDeepSeekModel migrates legacy aliases", () => {
  for (const flash of [
    undefined,
    "",
    "deepseek-chat",
    "deepseek-v4-flash",
    DEEPSEEK_FLASH_MODEL,
  ]) {
    assert.equal(normalizeDeepSeekModel(flash), DEEPSEEK_FLASH_MODEL);
  }
  for (const pro of [
    "deepseek-reasoner",
    "deepseek-pro",
    DEEPSEEK_PRO_MODEL,
  ]) {
    assert.equal(normalizeDeepSeekModel(pro), DEEPSEEK_PRO_MODEL);
  }
  assert.equal(normalizeDeepSeekModel("unknown-model"), DEEPSEEK_FLASH_MODEL);
});
