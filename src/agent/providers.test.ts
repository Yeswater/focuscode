import assert from "node:assert/strict";
import test from "node:test";
import {
  DEEPSEEK_DEFAULT_MODEL,
  DEEPSEEK_FLASH_MODEL,
  DEEPSEEK_MODELS,
  DEEPSEEK_PRO_MODEL,
  agentModelSummary,
  buildAgentModelCatalog,
  clampAgentMaxOutputTokens,
  formatTokenCount,
  normalizeDeepSeekModel,
  parseProviderModelsPayload,
  resolveAgentMaxOutputTokens,
} from "./providers";

test("DeepSeek presets match official context, output and image capabilities", () => {
  assert.equal(DEEPSEEK_FLASH_MODEL, "deepseek-flash");
  assert.equal(DEEPSEEK_PRO_MODEL, "deepseek-v4-pro");
  assert.equal(DEEPSEEK_DEFAULT_MODEL, DEEPSEEK_FLASH_MODEL);
  assert.deepEqual(
    DEEPSEEK_MODELS.map((model) => model.id),
    [DEEPSEEK_FLASH_MODEL, DEEPSEEK_PRO_MODEL],
  );
  const flash = DEEPSEEK_MODELS[0];
  assert.equal(flash.name, "DeepSeek-V4.1-Flash");
  assert.equal(flash.contextWindow, 1_048_576);
  assert.equal(flash.maxOutputTokens, 393_216);
  assert.equal(flash.supportsVision, true);
  assert.equal(flash.supportsTools, true);
  assert.deepEqual(flash.effortLevels, ["low", "high", "max"]);
  const pro = DEEPSEEK_MODELS[1];
  assert.equal(pro.name, "DeepSeek-V4-Pro");
  assert.equal(pro.contextWindow, 1_048_576);
  assert.equal(pro.supportsVision, false);
  assert.equal(pro.supportsTools, true);
});

test("normalizeDeepSeekModel migrates legacy aliases and preserves new models", () => {
  for (const flash of [
    undefined,
    "",
    "deepseek-chat",
    "deepseek-v4-flash",
    "deepseek-v4-flash-vision-exp",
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
  assert.equal(normalizeDeepSeekModel("deepseek-v5-preview"), "deepseek-v5-preview");
});

test("provider /models payload discovers every model with official metadata", () => {
  const models = parseProviderModelsPayload(
    {
      object: "list",
      data: [
        {
          id: "deepseek-flash",
          name: "DeepSeek-V4.1-Flash",
          context_window: 1_048_576,
          max_output_tokens: 393_216,
          input_modalities: ["text", "image"],
          output_modalities: ["text"],
          effort: {
            supported_levels: ["low", "high", "max"],
            default_level: "high",
          },
        },
        {
          id: "deepseek-v4-pro",
          name: "DeepSeek-V4-Pro",
          context_window: 1_048_576,
          max_output_tokens: 393_216,
          input_modalities: ["text"],
          output_modalities: ["text"],
          effort: {
            supported_levels: ["low", "high", "max"],
            default_level: "high",
          },
        },
        {
          id: "deepseek-v5-preview",
          name: "DeepSeek-V5-Preview",
          context_window: 2_000_000,
          input_modalities: ["text"],
          effort: { supported_levels: ["high", "max"], default_level: "high" },
        },
      ],
    },
    "deepseek",
  );
  assert.deepEqual(
    models.map((model) => model.id),
    ["deepseek-flash", "deepseek-v4-pro", "deepseek-v5-preview"],
  );
  assert.equal(models[0].supportsVision, true);
  assert.equal(models[0].supportsTools, true);
  assert.equal(models[1].supportsVision, false);
  assert.equal(models[1].supportsTools, true);
  assert.equal(models[2].supportsVision, false);
  assert.equal(models[2].contextWindow, 2_000_000);
  assert.equal(models[2].source, "discovered");
  assert.deepEqual(models[2].effortLevels, ["high", "max"]);
});

test("model catalog falls back to official presets and keeps the selected model", () => {
  const fallback = buildAgentModelCatalog("deepseek", [], "deepseek-flash");
  assert.deepEqual(
    fallback.map((model) => model.id),
    [DEEPSEEK_FLASH_MODEL, DEEPSEEK_PRO_MODEL],
  );
  const withCustom = buildAgentModelCatalog(
    "custom",
    [],
    "my-private-model",
  );
  assert.equal(withCustom.length, 1);
  assert.equal(withCustom[0].id, "my-private-model");
  assert.equal(withCustom[0].source, "manual");
  assert.equal(formatTokenCount(1_048_576), "1M");
  assert.equal(formatTokenCount(393_216), "384K");
  assert.match(
    agentModelSummary(DEEPSEEK_MODELS[0]),
    /1M 上下文 · 图片识别 · 思考模式 · 工具调用/,
  );
});

test("model max output tokens drive the agent budget instead of a low fixed cap", () => {
  assert.equal(
    resolveAgentMaxOutputTokens(DEEPSEEK_MODELS[0]),
    DEEPSEEK_MODELS[0].maxOutputTokens,
  );
  assert.equal(
    resolveAgentMaxOutputTokens({ maxOutputTokens: 32_768 }),
    32_768,
  );
  assert.equal(resolveAgentMaxOutputTokens(null), 8_192);
  assert.equal(clampAgentMaxOutputTokens(10), 64);
  assert.equal(clampAgentMaxOutputTokens(9_999_999), 393_216);
});
