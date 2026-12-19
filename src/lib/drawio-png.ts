import type {
  ArchivedSolutionAsset,
  ArchivedSolutionDiagram,
} from "../types";
import { readAttributes } from "./drawio-compact";
import {
  DRAWIO_EMBED_CSS,
  drawioEmbedUrl,
} from "./drawio-embed";
import {
  MAX_SOLUTION_ASSET_DATA_URL_CHARS,
  MAX_SOLUTION_ASSETS_PER_NOTE,
  MAX_SOLUTION_ASSETS_TOTAL_CHARS,
} from "./solution-notes";
import { diagramAssetPath, diagramName } from "./solution-document";

export type DrawioPageDescriptor = {
  id?: string;
  name: string;
};

export type ExportedDrawioPage = {
  id?: string;
  title: string;
  dataUrl: string;
};

export type DiagramExportFailure = {
  diagramIndex: number;
  title: string;
  message: string;
};

function decodeXmlEntities(value: string) {
  return value.replace(
    /&(#x[0-9a-f]+|#\d+|amp|lt|gt|quot|apos);/gi,
    (match, entity: string) => {
      const lower = entity.toLowerCase();
      if (lower === "amp") return "&";
      if (lower === "lt") return "<";
      if (lower === "gt") return ">";
      if (lower === "quot") return '"';
      if (lower === "apos") return "'";
      if (lower.startsWith("#x")) {
        const code = Number.parseInt(lower.slice(2), 16);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      if (lower.startsWith("#")) {
        const code = Number.parseInt(lower.slice(1), 10);
        return Number.isFinite(code) ? String.fromCodePoint(code) : match;
      }
      return match;
    },
  );
}

export function extractDrawioPages(xml: string): DrawioPageDescriptor[] {
  const tags =
    xml.match(/<diagram\b(?:[^<>"']|"[^"]*"|'[^']*')*?>/g) ?? [];
  if (tags.length === 0) {
    return [{ name: "题解图示" }];
  }
  return tags.map((tag, index) => {
    const inner = tag.slice("<diagram".length, -1).replace(/\/\s*$/, "");
    const attributes = new Map(
      readAttributes(inner).map((item) => [
        item.name,
        decodeXmlEntities(item.value),
      ]),
    );
    const id = attributes.get("id")?.trim();
    const name = attributes.get("name")?.trim();
    return {
      ...(id ? { id } : {}),
      name: name || `第 ${index + 1} 页`,
    };
  });
}

export function countDrawioPages(xml: string) {
  return extractDrawioPages(xml).length;
}

type ExportDrawioOptions = {
  scale?: number;
  border?: number;
  timeoutMs?: number;
};

function injectEmbedCss(iframe: HTMLIFrameElement) {
  try {
    const doc = iframe.contentDocument;
    if (!doc?.head) return;
    let style = doc.getElementById("focuscode-export-style");
    if (!style) {
      style = doc.createElement("style");
      style.id = "focuscode-export-style";
      doc.head.appendChild(style);
    }
    style.textContent = DRAWIO_EMBED_CSS;
  } catch {
    // Cross-origin frames still receive the CSS through configure.
  }
}

export async function exportDrawioXmlToPng(
  xml: string,
  options: ExportDrawioOptions = {},
): Promise<ExportedDrawioPage[]> {
  if (typeof document === "undefined" || typeof window === "undefined") {
    throw new Error("当前环境无法调用本地 Draw.io 导出。");
  }
  try {
    const response = await fetch("/drawio/version.txt", { cache: "no-store" });
    if (!response.ok) {
      throw new Error("missing");
    }
  } catch {
    throw new Error(
      "本地 Draw.io 尚未准备好，请先运行 npm run drawio:fetch 后重试。",
    );
  }
  const pages = extractDrawioPages(xml);
  const scale = options.scale ?? 2;
  const border = options.border ?? 12;
  const timeoutMs = options.timeoutMs ?? 45_000;

  return new Promise((resolve, reject) => {
    const iframe = document.createElement("iframe");
    iframe.title = "FocusCode Draw.io PNG 导出";
    iframe.setAttribute("aria-hidden", "true");
    iframe.tabIndex = -1;
    Object.assign(iframe.style, {
      position: "fixed",
      left: "-12000px",
      top: "0",
      width: "1200px",
      height: "800px",
      border: "0",
      opacity: "0",
      pointerEvents: "none",
    });

    const url = drawioEmbedUrl();
    const origin = new URL(url, window.location.href).origin;
    let settled = false;
    let loadSent = false;
    let exporting = false;
    let currentPage = 0;
    const results: ExportedDrawioPage[] = [];
    let pageTimer: number | undefined;

    const cleanup = () => {
      window.clearTimeout(overallTimer);
      if (pageTimer !== undefined) window.clearTimeout(pageTimer);
      window.removeEventListener("message", handleMessage);
      iframe.remove();
    };

    const fail = (error: unknown) => {
      if (settled) return;
      settled = true;
      cleanup();
      reject(error instanceof Error ? error : new Error(String(error)));
    };

    const finish = () => {
      if (settled) return;
      settled = true;
      cleanup();
      resolve(results);
    };

    const overallTimer = window.setTimeout(() => {
      fail(new Error("Draw.io 图示转 PNG 超时，请稍后重试。"));
    }, timeoutMs);

    const post = (message: Record<string, unknown>) => {
      iframe.contentWindow?.postMessage(JSON.stringify(message), origin);
    };

    const requestPage = () => {
      if (settled) return;
      if (currentPage >= pages.length) {
        finish();
        return;
      }
      const page = pages[currentPage];
      exporting = true;
      post({
        action: "export",
        format: "png",
        xml,
        ...(page.id ? { pageId: page.id } : {}),
        scale,
        border,
        background: "#ffffff",
        shadow: false,
      });
      pageTimer = window.setTimeout(() => {
        fail(
          new Error(
            `第 ${currentPage + 1} 页图示导出超时，请重试。`,
          ),
        );
      }, 20_000);
    };

    function handleMessage(event: MessageEvent) {
      if (event.source !== iframe.contentWindow) return;
      if (event.origin !== origin) return;
      if (typeof event.data !== "string") return;
      let data: Record<string, unknown>;
      try {
        data = JSON.parse(event.data) as Record<string, unknown>;
      } catch {
        return;
      }
      if (data.event === "configure") {
        post({
          action: "configure",
          config: {
            defaultPageVisible: false,
            defaultGridEnabled: false,
            noAutoFocus: true,
            css: DRAWIO_EMBED_CSS,
          },
        });
        injectEmbedCss(iframe);
        return;
      }
      if (data.event === "init") {
        if (!loadSent) {
          loadSent = true;
          post({ action: "load", xml, autosave: 0 });
        }
        return;
      }
      if (data.event === "load") {
        if (typeof data.error === "string" && data.error) {
          fail(new Error(`Draw.io 无法载入图示：${data.error}`));
          return;
        }
        injectEmbedCss(iframe);
        requestPage();
        return;
      }
      if (data.event === "export" && data.format === "png") {
        if (!exporting) return;
        if (pageTimer !== undefined) {
          window.clearTimeout(pageTimer);
          pageTimer = undefined;
        }
        const dataUrl = typeof data.data === "string" ? data.data : "";
        if (!/^data:image\/png;base64,[A-Za-z0-9+/=]+$/.test(dataUrl)) {
          fail(new Error("Draw.io 未返回有效的 PNG 图片。"));
          return;
        }
        const page = pages[currentPage];
        results.push({
          ...(page.id ? { id: page.id } : {}),
          title: page.name,
          dataUrl,
        });
        exporting = false;
        currentPage += 1;
        requestPage();
      }
    }

    window.addEventListener("message", handleMessage);
    document.body.append(iframe);
    iframe.src = url;
  });
}

export async function renderSolutionDiagramAssets(
  diagrams: ArchivedSolutionDiagram[],
): Promise<{
  assets: ArchivedSolutionAsset[];
  failures: DiagramExportFailure[];
}> {
  const assets: ArchivedSolutionAsset[] = [];
  const failures: DiagramExportFailure[] = [];
  let totalDataUrlChars = 0;
  for (let diagramIndex = 0; diagramIndex < diagrams.length; diagramIndex += 1) {
    const diagram = diagrams[diagramIndex];
    try {
      const pages = await exportDrawioXmlToPng(diagram.xml);
      for (let pageIndex = 0; pageIndex < pages.length; pageIndex += 1) {
        const page = pages[pageIndex];
        if (assets.length >= MAX_SOLUTION_ASSETS_PER_NOTE) {
          failures.push({
            diagramIndex,
            title: diagram.title,
            message: "题解图示数量超过上限，请精简后重试。",
          });
          break;
        }
        if (page.dataUrl.length > MAX_SOLUTION_ASSET_DATA_URL_CHARS) {
          failures.push({
            diagramIndex,
            title: diagram.title,
            message: `第 ${pageIndex + 1} 页 PNG 超过大小限制。`,
          });
          continue;
        }
        if (
          totalDataUrlChars + page.dataUrl.length >
          MAX_SOLUTION_ASSETS_TOTAL_CHARS
        ) {
          failures.push({
            diagramIndex,
            title: diagram.title,
            message: "题解图示总大小超过限制，请精简图示后重试。",
          });
          break;
        }
        totalDataUrlChars += page.dataUrl.length;
        assets.push({
          path: diagramAssetPath(diagramIndex, pageIndex),
          mimeType: "image/png",
          dataUrl: page.dataUrl,
          title: diagramName(diagram.title, pageIndex, pages.length),
          diagramIndex,
          pageIndex,
          ...(page.id ? { pageId: page.id } : {}),
        });
      }
    } catch (error) {
      failures.push({
        diagramIndex,
        title: diagram.title,
        message: error instanceof Error ? error.message : String(error),
      });
    }
  }
  return { assets, failures };
}
