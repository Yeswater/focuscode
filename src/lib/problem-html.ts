const BLOCKED_TAGS =
  "script|style|iframe|object|embed|link|meta|form|input|button|textarea|select|noscript|template";

const ANCHOR_OPEN_TAG = /<a(?=[\s>])([^>]*)>/gi;
const HREF_ATTRIBUTE = /(?:^|\s)href\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/i;
const LINK_ATTRIBUTES =
  /(?:^|\s)(?:href|target|rel)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s"'>]+)/gi;
const NAMED_ENTITIES: Record<string, string> = {
  amp: "&",
  lt: "<",
  gt: ">",
  quot: '"',
  apos: "'",
  nbsp: " ",
};

function decodeAttribute(value: string): string {
  return value.replace(
    /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos|nbsp);/gi,
    (entity, code: string) => {
      if (!code.startsWith("#")) return NAMED_ENTITIES[code.toLowerCase()];
      const point =
        code[1].toLowerCase() === "x"
          ? Number.parseInt(code.slice(2), 16)
          : Number(code.slice(1));
      try {
        return String.fromCodePoint(point);
      } catch {
        return entity;
      }
    },
  );
}

function escapeAttribute(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

/** 属性值里存在未闭合的引号时，`<a ...>` 的匹配是在值中间被 `>` 截断的。 */
function hasUnclosedQuote(text: string): boolean {
  let quote: string | null = null;
  for (const char of text) {
    if (quote) {
      if (char === quote) quote = null;
    } else if (char === '"' || char === "'") {
      quote = char;
    }
  }
  return quote !== null;
}

function externalLinkTag(
  tag: string,
  attributes: string,
  linkBase: string,
): string {
  if (hasUnclosedQuote(attributes)) return tag;
  const hrefAttribute = HREF_ATTRIBUTE.exec(attributes);
  if (!hrefAttribute) return tag;
  const kept = attributes.replace(LINK_ATTRIBUTES, "").trimEnd();
  const raw = hrefAttribute[1] ?? hrefAttribute[2] ?? hrefAttribute[3] ?? "";
  const target = parseHttpUrl(decodeAttribute(raw), linkBase);
  if (!target) return kept ? `<a${kept}>` : "<a>";
  const href = escapeAttribute(target.href);
  return `<a${kept ? `${kept} ` : " "}href="${href}" target="_blank" rel="noreferrer">`;
}

function parseHttpUrl(value: string, linkBase: string): URL | null {
  // 空 href 指向当前页面，即应用自身，不是外链。
  if (!value.trim()) return null;
  try {
    const url = new URL(value, linkBase);
    return url.protocol === "http:" || url.protocol === "https:" ? url : null;
  } catch {
    return null;
  }
}

/**
 * 消毒平台题面的 HTML。
 *
 * `linkBase` 是这段 HTML 所属页面的地址：题面里的链接按它补全成绝对地址，
 * 并统一改成在应用之外打开（浏览器新标签页；桌面端由 Rust 交给系统浏览器），
 * 非 http(s) 的链接一律移除。
 */
export function sanitizeProblemHtml(
  raw: string | null | undefined,
  linkBase: string,
): string {
  if (!raw) return "";
  const clean = raw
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
  return clean.replace(ANCHOR_OPEN_TAG, (tag, attributes: string) =>
    externalLinkTag(tag, attributes, linkBase),
  );
}
