import type { Topic } from "../types";

type JavaParam = {
  type: string;
  name: string;
};

export type ParsedJavaSignature = {
  name: string;
  returnType: string | null;
  params: JavaParam[];
  text: string;
};

export type ProblemStatementExample = {
  label: string;
  input: string;
  output: string;
};

export type ProblemStatementModel = {
  prompt: string;
  input: string;
  output: string;
  signatures: string[];
  examples: ProblemStatementExample[];
};

function stringifyValue(value: unknown) {
  if (value === undefined) return "undefined";
  return JSON.stringify(value) ?? String(value);
}

function parseParams(raw: string): JavaParam[] {
  if (!raw.trim()) return [];
  return raw.split(",").map((part) => {
    const tokens = part.trim().split(/\s+/);
    const name = tokens.pop() ?? "arg";
    return { type: tokens.join(" "), name };
  });
}

export function parseJavaSignatures(
  starterCode: string,
): ParsedJavaSignature[] {
  const code = starterCode
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/.*$/gm, "");
  const signatures: ParsedJavaSignature[] = [];
  for (const rawLine of code.split("\n")) {
    const line = rawLine
      .trim()
      .replace(/\s*\{\s*$/, "")
      .replace(/\s+/g, " ");
    if (!line.startsWith("public ") || line.startsWith("public class ")) {
      continue;
    }
    const open = line.indexOf("(");
    const close = line.lastIndexOf(")");
    if (open < 0 || close <= open) continue;
    const prefix = line.slice("public ".length, open).trim();
    if (!prefix) continue;
    const parts = prefix.split(" ");
    const name = parts.pop() ?? "";
    const returnType = parts.length ? parts.join(" ") : null;
    const params = parseParams(line.slice(open + 1, close));
    signatures.push({
      name,
      returnType,
      params,
      text: `public ${returnType ? `${returnType} ` : ""}${name}(${params
        .map((param) => `${param.type} ${param.name}`)
        .join(", ")})`,
    });
  }
  return signatures;
}

function exampleInput(
  topic: Topic,
  input: unknown[],
  primary?: ParsedJavaSignature,
) {
  if (topic.judge?.kind === "design" && input.length === 2) {
    return [
      `operations = ${stringifyValue(input[0])}`,
      `args = ${stringifyValue(input[1])}`,
    ].join("\n");
  }
  if (topic.judge?.kind === "linkedCycle" && input.length === 2) {
    return `head = ${stringifyValue(input[0])}，pos = ${stringifyValue(input[1])}`;
  }
  if (topic.judge?.kind === "intersection" && input.length === 5) {
    return [
      `intersectVal = ${stringifyValue(input[0])}`,
      `listA = ${stringifyValue(input[1])}`,
      `listB = ${stringifyValue(input[2])}`,
      `skipA = ${stringifyValue(input[3])}`,
      `skipB = ${stringifyValue(input[4])}`,
    ].join("，");
  }
  if (primary && primary.params.length === input.length) {
    return primary.params
      .map((param, index) => `${param.name} = ${stringifyValue(input[index])}`)
      .join("，");
  }
  if (input.length === 1) return stringifyValue(input[0]);
  return `input = ${stringifyValue(input)}`;
}

function inputSummary(topic: Topic, primary?: ParsedJavaSignature) {
  if (topic.judge?.kind === "design") {
    return "operations：操作方法数组 · args：每次调用的参数";
  }
  if (primary?.params.length) {
    return primary.params
      .map((param) => `${param.name}: ${param.type}`)
      .join(" · ");
  }
  if (topic.judge?.paramTypes?.length) {
    return topic.judge.paramTypes
      .map((type, index) => `arg${index + 1}: ${type}`)
      .join(" · ");
  }
  return "按题意输入";
}

function outputSummary(topic: Topic, primary?: ParsedJavaSignature) {
  if (topic.judge?.kind === "design") {
    return "按操作顺序返回的结果数组";
  }
  if (topic.judge?.kind === "codec") {
    return "String（serialize） / TreeNode（deserialize）";
  }
  return primary?.returnType ?? topic.judge?.returnType ?? "按题意返回";
}

export function buildProblemStatement(topic: Topic): ProblemStatementModel {
  const signatures = parseJavaSignatures(topic.starterCode);
  const primary =
    signatures.find((item) => item.name === topic.judge?.methodName) ??
    signatures.find((item) => item.name !== topic.judge?.className) ??
    signatures[0];
  const examples = (topic.tests ?? []).slice(0, 3).map((test) => ({
    label: test.label,
    input: exampleInput(topic, test.input, primary),
    output: stringifyValue(test.expected),
  }));

  return {
    prompt: topic.prompt,
    input: inputSummary(topic, primary),
    output: outputSummary(topic, primary),
    signatures: signatures.map((signature) => signature.text),
    examples,
  };
}
