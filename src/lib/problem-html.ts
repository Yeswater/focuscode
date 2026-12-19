const BLOCKED_TAGS =
  "script|style|iframe|object|embed|link|meta|form|input|button|textarea|select|noscript|template";

export function sanitizeProblemHtml(raw: string | null | undefined): string {
  if (!raw) return "";
  return raw
    .replace(
      new RegExp(`<(${BLOCKED_TAGS})\\b[^>]*>[\\s\\S]*?<\\/\\1\\s*>`, "gi"),
      "",
    )
    .replace(new RegExp(`<\\/?(?:${BLOCKED_TAGS})\\b[^>]*>`, "gi"), "")
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, "")
    .replace(
      /\s(href|src|xlink:href|action|formaction|srcdoc)\s*=\s*(?:"\s*(?:javascript|data)\s*:[^"]*"|'\s*(?:javascript|data)\s*:[^']*'|(?:javascript|data)\s*:[^\s>]+)/gi,
      "",
    );
}
