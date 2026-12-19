import assert from "node:assert/strict";
import test from "node:test";
import {
  DEFAULT_THEME,
  THEMES,
  normalizeTheme,
  type ThemeId,
} from "./theme";

test("theme presets expose the five supported themes with green as default", () => {
  const ids = THEMES.map((theme) => theme.id);
  assert.deepEqual(ids, ["green", "dark", "white", "deepseek", "claude"]);
  assert.equal(DEFAULT_THEME, "green");
  assert.equal(THEMES[0]?.label, "绿色");
  for (const theme of THEMES) {
    assert.equal(theme.swatches.length, 4);
    assert.match(theme.metaColor, /^#[0-9a-f]{6}$/i);
  }
});

test("normalizeTheme accepts known ids and falls back to green", () => {
  for (const theme of THEMES) {
    assert.equal(normalizeTheme(theme.id), theme.id as ThemeId);
  }
  for (const invalid of [undefined, null, "", "solarized", 42, {}]) {
    assert.equal(normalizeTheme(invalid), "green");
  }
});
