export type JavaTokenType =
  | "plain"
  | "comment"
  | "string"
  | "annotation"
  | "number"
  | "keyword"
  | "type"
  | "function"
  | "operator";

export type JavaToken = {
  type: JavaTokenType;
  value: string;
};

const JAVA_KEYWORDS = new Set([
  "abstract",
  "assert",
  "boolean",
  "break",
  "byte",
  "case",
  "catch",
  "char",
  "class",
  "const",
  "continue",
  "default",
  "do",
  "double",
  "else",
  "enum",
  "extends",
  "false",
  "final",
  "finally",
  "float",
  "for",
  "goto",
  "if",
  "implements",
  "import",
  "instanceof",
  "int",
  "interface",
  "long",
  "native",
  "new",
  "null",
  "package",
  "private",
  "protected",
  "public",
  "record",
  "return",
  "short",
  "static",
  "strictfp",
  "super",
  "switch",
  "synchronized",
  "this",
  "throw",
  "throws",
  "transient",
  "true",
  "try",
  "var",
  "void",
  "volatile",
  "while",
  "yield",
]);

const TOKEN_PATTERN =
  /(\/\*[\s\S]*?(?:\*\/|$)|\/\/[^\n]*)|("(?:\\.|[^"\\\n])*"|'(?:\\.|[^'\\\n])*')|(@[A-Za-z_$][\w$]*)|(\b(?:0[xX][0-9a-fA-F]+|\d+(?:\.\d+)?[fFdDlL]?)\b)|([A-Za-z_$][\w$]*)|([{}()[\];,.<>=+\-*/%!&|?:~^]+)/g;

function identifierType(value: string, nextChar: string): JavaTokenType {
  if (JAVA_KEYWORDS.has(value)) return "keyword";
  if (/^[A-Z]/.test(value)) return "type";
  if (nextChar === "(") return "function";
  return "plain";
}

export function tokenizeJava(source: string): JavaToken[] {
  const tokens: JavaToken[] = [];
  let cursor = 0;
  TOKEN_PATTERN.lastIndex = 0;

  function pushPlain(value: string) {
    if (!value) return;
    const previous = tokens[tokens.length - 1];
    if (previous?.type === "plain") previous.value += value;
    else tokens.push({ type: "plain", value });
  }

  for (let match = TOKEN_PATTERN.exec(source); match; match = TOKEN_PATTERN.exec(source)) {
    if (match.index > cursor) {
      pushPlain(source.slice(cursor, match.index));
    }
    const value = match[0];
    let type: JavaTokenType = "plain";
    if (match[1]) type = "comment";
    else if (match[2]) type = "string";
    else if (match[3]) type = "annotation";
    else if (match[4]) type = "number";
    else if (match[5]) {
      let next = match.index + value.length;
      while (next < source.length && /\s/.test(source[next])) next += 1;
      type = identifierType(value, source[next] ?? "");
    } else if (match[6]) type = "operator";

    if (type === "plain") pushPlain(value);
    else tokens.push({ type, value });
    cursor = match.index + value.length;
  }

  if (cursor < source.length) pushPlain(source.slice(cursor));
  return tokens;
}

export function isJavaCodeContext(source: string, offset: number) {
  let state: "code" | "line-comment" | "block-comment" | "string" | "char" =
    "code";
  const limit = Math.max(0, Math.min(offset, source.length));
  for (let index = 0; index < limit; index += 1) {
    const char = source[index];
    const next = source[index + 1];
    if (state === "code") {
      if (char === "/" && next === "/") {
        state = "line-comment";
        index += 1;
      } else if (char === "/" && next === "*") {
        state = "block-comment";
        index += 1;
      } else if (char === '"') {
        state = "string";
      } else if (char === "'") {
        state = "char";
      }
      continue;
    }
    if (state === "line-comment") {
      if (char === "\n") state = "code";
      continue;
    }
    if (state === "block-comment") {
      if (char === "*" && next === "/") {
        state = "code";
        index += 1;
      }
      continue;
    }
    if (char === "\\") {
      index += 1;
      continue;
    }
    if (state === "string" && (char === '"' || char === "\n")) state = "code";
    else if (state === "char" && (char === "'" || char === "\n")) state = "code";
  }
  return state === "code";
}
