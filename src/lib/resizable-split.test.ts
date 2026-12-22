import assert from "node:assert/strict";
import test from "node:test";
import {
  clampSplitPercent,
  normalizeSplitPercent,
  splitPercentBounds,
  splitPercentFromClientX,
  stepSplitPercent,
} from "./resizable-split";

test("split percent normalizes invalid and extreme values", () => {
  assert.equal(normalizeSplitPercent(Number.NaN), 50);
  assert.equal(normalizeSplitPercent(5), 20);
  assert.equal(normalizeSplitPercent(95), 80);
  assert.equal(normalizeSplitPercent(45.26), 45.3);
  assert.equal(clampSplitPercent(62, 30, 58), 58);
});

test("split percent bounds respect minimum pane widths", () => {
  const bounds = splitPercentBounds({
    containerWidth: 1000,
    dividerWidth: 9,
    minLeftPx: 300,
    minRightPx: 400,
  });
  assert.equal(bounds.min, 30);
  assert.equal(bounds.max, 59.1);
});

test("pointer position converts to a clamped split percent", () => {
  const base = {
    containerLeft: 100,
    containerWidth: 1000,
    dividerWidth: 9,
    minLeftPx: 300,
    minRightPx: 400,
  };
  assert.equal(splitPercentFromClientX({ ...base, clientX: 500 }), 40);
  assert.equal(splitPercentFromClientX({ ...base, clientX: 120 }), 30);
  assert.equal(splitPercentFromClientX({ ...base, clientX: 1090 }), 59.1);
});

test("keyboard steps stay inside the available split range", () => {
  const base = {
    containerWidth: 1000,
    dividerWidth: 9,
    minLeftPx: 300,
    minRightPx: 400,
  };
  assert.equal(stepSplitPercent({ ...base, current: 40, delta: 2 }), 42);
  assert.equal(stepSplitPercent({ ...base, current: 58, delta: 5 }), 59.1);
  assert.equal(stepSplitPercent({ ...base, current: 31, delta: -5 }), 30);
});
