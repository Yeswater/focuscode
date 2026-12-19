import type { AgentDiffLine } from "./types";

const MAX_LCS_LINES = 500;

function splitLines(value: string) {
  return value.replace(/\r\n?/g, "\n").split("\n");
}

function prefixSuffixDiff(before: string[], after: string[]): AgentDiffLine[] {
  let prefix = 0;
  while (
    prefix < before.length &&
    prefix < after.length &&
    before[prefix] === after[prefix]
  ) {
    prefix += 1;
  }
  let suffix = 0;
  while (
    suffix < before.length - prefix &&
    suffix < after.length - prefix &&
    before[before.length - 1 - suffix] === after[after.length - 1 - suffix]
  ) {
    suffix += 1;
  }
  return [
    ...before.slice(0, prefix).map((text) => ({ kind: "same" as const, text })),
    ...before
      .slice(prefix, before.length - suffix)
      .map((text) => ({ kind: "remove" as const, text })),
    ...after
      .slice(prefix, after.length - suffix)
      .map((text) => ({ kind: "add" as const, text })),
    ...before
      .slice(before.length - suffix)
      .map((text) => ({ kind: "same" as const, text })),
  ];
}

export function buildAgentDiff(beforeText: string, afterText: string) {
  const before = splitLines(beforeText);
  const after = splitLines(afterText);
  if (before.length > MAX_LCS_LINES || after.length > MAX_LCS_LINES) {
    return prefixSuffixDiff(before, after);
  }
  const rows = before.length + 1;
  const columns = after.length + 1;
  const table = new Uint16Array(rows * columns);
  for (let left = before.length - 1; left >= 0; left -= 1) {
    for (let right = after.length - 1; right >= 0; right -= 1) {
      const index = left * columns + right;
      table[index] =
        before[left] === after[right]
          ? table[(left + 1) * columns + right + 1] + 1
          : Math.max(
              table[(left + 1) * columns + right],
              table[left * columns + right + 1],
            );
    }
  }
  const diff: AgentDiffLine[] = [];
  let left = 0;
  let right = 0;
  while (left < before.length && right < after.length) {
    if (before[left] === after[right]) {
      diff.push({ kind: "same", text: before[left] });
      left += 1;
      right += 1;
    } else if (
      table[(left + 1) * columns + right] >=
      table[left * columns + right + 1]
    ) {
      diff.push({ kind: "remove", text: before[left] });
      left += 1;
    } else {
      diff.push({ kind: "add", text: after[right] });
      right += 1;
    }
  }
  while (left < before.length) {
    diff.push({ kind: "remove", text: before[left] });
    left += 1;
  }
  while (right < after.length) {
    diff.push({ kind: "add", text: after[right] });
    right += 1;
  }
  return diff;
}

export function diffStats(diff: AgentDiffLine[]) {
  return diff.reduce(
    (stats, line) => {
      if (line.kind === "add") stats.added += 1;
      if (line.kind === "remove") stats.removed += 1;
      return stats;
    },
    { added: 0, removed: 0 },
  );
}
