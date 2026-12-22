export const SPLIT_MIN_PERCENT = 20;
export const SPLIT_MAX_PERCENT = 80;
export const SPLIT_DIVIDER_WIDTH = 9;

type SplitMetrics = {
  containerWidth: number;
  dividerWidth?: number;
  minLeftPx: number;
  minRightPx: number;
};

function roundPercent(value: number) {
  return Math.round(value * 10) / 10;
}

export function normalizeSplitPercent(value: number) {
  if (!Number.isFinite(value)) return 50;
  return roundPercent(
    Math.min(SPLIT_MAX_PERCENT, Math.max(SPLIT_MIN_PERCENT, value)),
  );
}

export function clampSplitPercent(
  value: number,
  min = SPLIT_MIN_PERCENT,
  max = SPLIT_MAX_PERCENT,
) {
  if (!Number.isFinite(value)) return normalizeSplitPercent((min + max) / 2);
  const upper = Math.max(min, max);
  const lower = Math.min(min, max);
  return roundPercent(Math.min(upper, Math.max(lower, value)));
}

export function splitPercentBounds(metrics: SplitMetrics) {
  const dividerWidth = metrics.dividerWidth ?? SPLIT_DIVIDER_WIDTH;
  if (
    !Number.isFinite(metrics.containerWidth) ||
    metrics.containerWidth <= 0
  ) {
    return { min: SPLIT_MIN_PERCENT, max: SPLIT_MAX_PERCENT };
  }
  const min = Math.max(
    SPLIT_MIN_PERCENT,
    (metrics.minLeftPx / metrics.containerWidth) * 100,
  );
  const max = Math.min(
    SPLIT_MAX_PERCENT,
    ((metrics.containerWidth - dividerWidth - metrics.minRightPx) /
      metrics.containerWidth) *
      100,
  );
  if (max < min) {
    return { min: SPLIT_MIN_PERCENT, max: SPLIT_MAX_PERCENT };
  }
  return { min: roundPercent(min), max: roundPercent(max) };
}

export function splitPercentFromClientX(
  input: SplitMetrics & {
    clientX: number;
    containerLeft: number;
  },
) {
  const bounds = splitPercentBounds(input);
  if (!Number.isFinite(input.containerWidth) || input.containerWidth <= 0) {
    return roundPercent((bounds.min + bounds.max) / 2);
  }
  const raw = ((input.clientX - input.containerLeft) / input.containerWidth) * 100;
  return clampSplitPercent(raw, bounds.min, bounds.max);
}

export function stepSplitPercent(
  input: SplitMetrics & {
    current: number;
    delta: number;
  },
) {
  const bounds = splitPercentBounds(input);
  return clampSplitPercent(input.current + input.delta, bounds.min, bounds.max);
}
