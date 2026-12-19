/**
 * 让所有指向应用之外的链接都在应用之外打开。
 *
 * 浏览器里是新标签页；桌面端的 WebView 不会自己处理 `target="_blank"`，
 * 而是由 Rust 侧的新窗口处理器把它交给系统浏览器。
 *
 * 应用里的外链按钮都写了 `target="_blank"`，题面 HTML 里的链接在消毒时也已处理；
 * 这里是最后一道兜底：任何漏写 target 的外链，在用户点下去的那一刻被规范成新窗口请求，
 * 而不是把应用窗口整页带走。
 */

const INTERACTION_EVENTS = ["click", "contextmenu", "auxclick"] as const;

/** 链接指向应用之外时返回它的绝对地址，否则返回 null（站内链接、下载、非 http(s)）。 */
export function externalLinkTarget(
  href: string | null | undefined,
  base: string,
  appHost: string,
): string | null {
  if (!href?.trim()) return null;
  let url: URL;
  try {
    url = new URL(href, base);
  } catch {
    return null;
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") return null;
  return url.host === appHost ? null : url.href;
}

function normalizeExternalAnchor(target: EventTarget | null) {
  if (!(target instanceof Element)) return;
  const anchor = target.closest("a[href]");
  if (!(anchor instanceof HTMLAnchorElement)) return;
  if (anchor.hasAttribute("download") || anchor.target === "_blank") return;
  if (!externalLinkTarget(anchor.getAttribute("href"), document.baseURI, window.location.host)) {
    return;
  }
  anchor.target = "_blank";
  anchor.rel = "noreferrer";
}

/** 在文档捕获阶段监听，先于 React 与浏览器默认动作执行。 */
export function installExternalLinkGuard(target: Document = document) {
  const guard = (event: Event) => normalizeExternalAnchor(event.target);
  for (const type of INTERACTION_EVENTS) {
    target.addEventListener(type, guard, true);
  }
}
