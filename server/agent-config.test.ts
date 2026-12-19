import assert from "node:assert/strict";
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { test } from "node:test";
import {
  publicAgentConfig,
  readAgentProviderConfig,
  saveAgentProviderConfig,
  updateAgentModelCatalog,
} from "./agent-config";
import {
  DEEPSEEK_BASE_URL,
  DEEPSEEK_DEFAULT_MODEL,
  DEEPSEEK_PRO_MODEL,
} from "../src/agent/providers";

test("agent config keeps the API key out of public views", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "focuscode-agent-"));
  const file = path.join(directory, "agent.json");
  try {
    const saved = saveAgentProviderConfig(
      {
        provider: "custom",
        baseUrl: "https://api.example.com/v1/",
        model: "coach-model",
        apiKey: "secret-value",
      },
      file,
    );
    assert.equal(saved.configured, true);
    assert.equal(saved.provider, "custom");
    assert.equal(saved.baseUrl, "https://api.example.com/v1");
    assert.equal("apiKey" in saved, false);
    assert.equal(JSON.stringify(publicAgentConfig(readAgentProviderConfig(file))).includes("secret-value"), false);

    saveAgentProviderConfig(
      {
        provider: "custom",
        baseUrl: "https://api.example.com/v1",
        model: "next-model",
      },
      file,
    );
    assert.equal(readAgentProviderConfig(file)?.apiKey, "secret-value");
    assert.equal(readAgentProviderConfig(file)?.model, "next-model");

    saveAgentProviderConfig(
      {
        provider: "custom",
        baseUrl: "https://api.example.com/v1",
        model: "next-model",
        clearApiKey: true,
      },
      file,
    );
    const cleared = readAgentProviderConfig(file);
    assert.equal(cleared?.apiKey, "");
    assert.equal(cleared?.provider, "custom");
    assert.equal(cleared?.model, "next-model");
    assert.equal(publicAgentConfig(cleared).configured, false);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("agent config rejects credential-bearing or non-http endpoints", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "focuscode-agent-"));
  const file = path.join(directory, "agent.json");
  try {
    assert.throws(() =>
      saveAgentProviderConfig(
        {
          provider: "custom",
          baseUrl: "file:///tmp/model",
          model: "coach",
          apiKey: "x",
        },
        file,
      ),
    );
    assert.throws(() =>
      saveAgentProviderConfig(
        {
          provider: "custom",
          baseUrl: "https://user:pass@example.com/v1",
          model: "coach",
          apiKey: "x",
        },
        file,
      ),
    );
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("deepseek provider defaults to the official endpoint and tool-capable model", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "focuscode-agent-"));
  const file = path.join(directory, "agent.json");
  try {
    const saved = saveAgentProviderConfig(
      { provider: "deepseek", apiKey: "deepseek-secret" },
      file,
    );
    assert.equal(saved.provider, "deepseek");
    assert.equal(saved.baseUrl, DEEPSEEK_BASE_URL);
    assert.equal(saved.model, DEEPSEEK_DEFAULT_MODEL);
    assert.equal(saved.configured, true);
    assert.equal(saved.hasApiKey, true);
    assert.equal("apiKey" in saved, false);

    const switched = saveAgentProviderConfig(
      {
        provider: "custom",
        baseUrl: "https://api.example.com/v1",
        model: "coach-model",
      },
      file,
    );
    assert.equal(switched.provider, "custom");
    assert.equal(switched.hasApiKey, false);
    assert.equal(switched.configured, false);
    assert.equal(readAgentProviderConfig(file)?.apiKey, "");

    assert.throws(
      () => saveAgentProviderConfig({ provider: "unknown" }, file),
      /不支持的模型 Provider/,
    );
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("legacy agent config migrates provider from its endpoint", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "focuscode-agent-"));
  const legacyFile = path.join(directory, "legacy.json");
  const deepseekFile = path.join(directory, "deepseek.json");
  try {
    await fs.writeFile(
      legacyFile,
      JSON.stringify({
        version: 1,
        baseUrl: "https://api.example.com/v1",
        model: "coach-model",
        apiKey: "legacy-secret",
      }),
      "utf8",
    );
    const legacy = readAgentProviderConfig(legacyFile);
    assert.equal(legacy?.provider, "custom");
    assert.equal(legacy?.baseUrl, "https://api.example.com/v1");
    assert.equal(legacy?.apiKey, "legacy-secret");

    await fs.writeFile(
      deepseekFile,
      JSON.stringify({
        version: 1,
        baseUrl: "https://api.deepseek.com/v1",
        model: "deepseek-chat",
        apiKey: "deepseek-secret",
      }),
      "utf8",
    );
    const migrated = readAgentProviderConfig(deepseekFile);
    assert.equal(migrated?.provider, "deepseek");
    assert.equal(migrated?.baseUrl, DEEPSEEK_BASE_URL);
    assert.equal(migrated?.model, DEEPSEEK_DEFAULT_MODEL);
    assert.equal(migrated?.apiKey, "deepseek-secret");

    await fs.writeFile(
      deepseekFile,
      JSON.stringify({
        version: 1,
        baseUrl: "https://api.deepseek.com/v1",
        model: "deepseek-reasoner",
        apiKey: "deepseek-secret",
      }),
      "utf8",
    );
    assert.equal(
      readAgentProviderConfig(deepseekFile)?.model,
      DEEPSEEK_PRO_MODEL,
    );
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});

test("agent config persists discovered models and sync timestamp", async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), "focuscode-agent-"));
  const file = path.join(directory, "agent.json");
  try {
    const initial = saveAgentProviderConfig(
      { provider: "deepseek", apiKey: "deepseek-secret" },
      file,
    );
    assert.equal(initial.models.length, 2);
    assert.equal(initial.models[0].contextWindow, 1_048_576);

    updateAgentModelCatalog(
      [
        {
          id: "deepseek-flash",
          name: "DeepSeek-V4.1-Flash",
          contextWindow: 1_048_576,
          maxOutputTokens: 393_216,
          inputModalities: ["text", "image"],
          supportsVision: true,
          supportsTools: true,
          effortLevels: ["low", "high", "max"],
          source: "official",
        },
        {
          id: "deepseek-v5-preview",
          name: "DeepSeek-V5-Preview",
          contextWindow: 2_000_000,
          inputModalities: ["text"],
          supportsVision: false,
          source: "discovered",
        },
      ],
      1_780_000_000_000,
      file,
    );
    const read = readAgentProviderConfig(file);
    assert.equal(read?.modelsSyncedAt, 1_780_000_000_000);
    assert.deepEqual(
      publicAgentConfig(read).models.map((model) => model.id),
      ["deepseek-flash", "deepseek-v5-preview"],
    );
    assert.equal(read?.apiKey, "deepseek-secret");
    assert.equal(read?.model, DEEPSEEK_DEFAULT_MODEL);
  } finally {
    await fs.rm(directory, { recursive: true, force: true });
  }
});
