import { useEffect, useRef, useState } from "react";
import { downloadDrawio } from "../lib/drawio";
import { Icon } from "./Icon";

type DrawioMessage =
  | { event: "init" }
  | { event: "configure" }
  | { event: "load" }
  | { event: "autosave"; xml?: string }
  | { event: "export"; [key: string]: unknown }
  | { [key: string]: unknown };

const DRAWIO_EMBED_CSS = `
html, body { overflow: hidden !important; background: #ffffff; }
.geMenubarContainer, .geSimpleMainMenu, .geToolbarContainer, .geSidebarContainer,
.geFormatContainer, .geSidebarFooter, .geTabContainer { display: none !important; }
.geDiagramContainer { background-color: #ffffff !important; top: 0 !important; bottom: 0 !important; }
.geBackgroundPage { background: #ffffff !important; border: 0 !important; box-shadow: none !important; }
`;

const DRAWIO_EDITOR_CSS = `
html, body { overflow: clip !important; }
body:not(.geDarkMode) .geDiagramContainer { background-color: #f4f5f7; }
a[href*="github.com/jgraph/drawio"] { display: none !important; }
`;

function drawioFrameUrl() {
  const params = new URLSearchParams({
    embed: "1",
    proto: "json",
    spin: "0",
    libraries: "0",
    noSaveBtn: "1",
    noExitBtn: "1",
    saveAndExit: "0",
    ui: "simple",
    lang: "zh",
    offline: "1",
    dark: "0",
  });
  return `/drawio/index.html?${params.toString()}`;
}

type EditorLike = {
  editor?: { graph?: Record<string, any> };
  actions?: { get?: (name: string) => { funct?: () => void } | undefined };
};

/** Fit the drawn shapes into the frame, at most at 100%. */
function fitEditor(editorUi: EditorLike, frameWindow: Window) {
  try {
    const graph = editorUi.editor?.graph;
    if (!graph) return;
    const bounds = graph.getGraphBounds?.();
    const scale = graph.view?.scale ?? 1;
    const translate = graph.view?.translate ?? { x: 0, y: 0 };
    const mxRectangle = (frameWindow as unknown as { mxRectangle?: new (...args: number[]) => unknown })
      .mxRectangle;
    if (bounds && bounds.width > 0 && bounds.height > 0 && mxRectangle) {
      const model = new mxRectangle(
        bounds.x / scale - translate.x,
        bounds.y / scale - translate.y,
        bounds.width / scale,
        bounds.height / scale,
      );
      (graph.fitWindow as (model: unknown, border: number, maxScale: number) => void)(
        model,
        16,
        1,
      );
    }
  } catch {
    // draw.io internals can change between versions; the diagram still shows.
  }
}

/**
 * Watch for draw.io's EditorUi instance in a same-origin frame so the view
 * can be fitted to the shapes. Returns false when the frame is cross-origin.
 */
function watchForEditorUi(
  frameWindow: Window,
  onFound: (editorUi: EditorLike) => void,
): boolean {
  let target: Record<string, any>;
  try {
    target = frameWindow as unknown as Record<string, any>;
    void target.document;
  } catch {
    return false;
  }
  const hook = (proto: any, method: string) => {
    if (!proto || typeof proto[method] !== "function") return;
    if (proto[method].__focuscodeWrapped) return;
    const original = proto[method];
    const wrapped = function (this: EditorLike, ...args: unknown[]) {
      onFound(this);
      return original.apply(this, args);
    };
    (wrapped as { __focuscodeWrapped?: boolean }).__focuscodeWrapped = true;
    proto[method] = wrapped;
  };
  hook(target.EditorUi?.prototype, "updateActionStates");
  hook(target.App?.prototype, "fileLoaded");
  hook(target.EditorUi?.prototype, "fileLoaded");
  return true;
}

type DrawioFrameProps = {
  xml: string;
  className?: string;
  /** Keep draw.io's own menu and toolbar so the diagram can be edited. */
  editable?: boolean;
  onAutosave?: (xml: string) => void;
};

export function DrawioFrame({
  xml,
  className,
  editable = false,
  onAutosave,
}: DrawioFrameProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const xmlRef = useRef(xml);
  xmlRef.current = xml;
  const onAutosaveRef = useRef(onAutosave);
  onAutosaveRef.current = onAutosave;
  const editableRef = useRef(editable);
  editableRef.current = editable;

  useEffect(() => {
    const iframe = iframeRef.current;
    if (!iframe) return;
    let editorUi: EditorLike | null = null;
    let loaded = false;
    const origin = new URL(drawioFrameUrl(), window.location.href).origin;

    const send = (action: string, data: Record<string, unknown> = {}) => {
      iframe.contentWindow?.postMessage(
        JSON.stringify({ action, ...data }),
        origin,
      );
    };

    const injectChromeCss = () => {
      try {
        const doc = iframe.contentDocument;
        if (!doc?.head) return;
        let style = doc.getElementById("focuscode-drawio-style");
        if (!style) {
          style = doc.createElement("style");
          style.id = "focuscode-drawio-style";
          doc.head.appendChild(style);
        }
        style.textContent = editableRef.current
          ? DRAWIO_EDITOR_CSS
          : DRAWIO_EMBED_CSS;
      } catch {
        // Cross-origin frame: theme CSS only travels via configure.
      }
    };

    const poll = window.setInterval(() => {
      const frameWindow = iframe.contentWindow as unknown as
        | Record<string, any>
        | null;
      if (!frameWindow) return;
      let ready = false;
      try {
        ready =
          frameWindow.location.href !== "about:blank" &&
          Boolean(frameWindow.EditorUi);
      } catch {
        window.clearInterval(poll);
        return;
      }
      if (!ready) return;
      window.clearInterval(poll);
      watchForEditorUi(frameWindow as unknown as Window, (ui) => {
        editorUi = ui;
        if (loaded) fitEditor(ui, frameWindow as unknown as Window);
      });
    }, 10);

    const handleMessage = (event: MessageEvent) => {
      if (event.source !== iframe.contentWindow) return;
      if (event.origin !== origin) return;
      if (typeof event.data !== "string") return;
      let data: DrawioMessage;
      try {
        data = JSON.parse(event.data) as DrawioMessage;
      } catch {
        return;
      }
      switch (data.event) {
        case "init":
          send("load", { xml: xmlRef.current, autosave: 1 });
          break;
        case "configure":
          send("configure", {
            config: {
              defaultPageVisible: editableRef.current,
              defaultGridEnabled: editableRef.current,
              noAutoFocus: true,
              css: editableRef.current ? DRAWIO_EDITOR_CSS : DRAWIO_EMBED_CSS,
            },
          });
          injectChromeCss();
          break;
        case "load": {
          loaded = true;
          injectChromeCss();
          if (editorUi && iframe.contentWindow) {
            fitEditor(editorUi, iframe.contentWindow);
          } else {
            window.setTimeout(() => {
              if (editorUi && iframe.contentWindow) {
                fitEditor(editorUi, iframe.contentWindow);
              }
            }, 400);
          }
          break;
        }
        case "autosave": {
          const nextXml = (data as { xml?: string }).xml;
          if (typeof nextXml === "string" && nextXml.includes("<mxfile")) {
            onAutosaveRef.current?.(nextXml);
          }
          break;
        }
        default:
          break;
      }
    };

    window.addEventListener("message", handleMessage);
    const fitOnResize = () => {
      if (editorUi && iframe.contentWindow) {
        fitEditor(editorUi, iframe.contentWindow);
      }
    };
    window.addEventListener("resize", fitOnResize);
    return () => {
      window.clearInterval(poll);
      window.removeEventListener("message", handleMessage);
      window.removeEventListener("resize", fitOnResize);
    };
  }, []);

  return (
    <iframe
      ref={iframeRef}
      src={drawioFrameUrl()}
      title="本地 draw.io 图示"
      className={className}
      allow="clipboard-read; clipboard-write"
    />
  );
}

type DrawioDiagramProps = {
  title: string;
  xml: string;
};

export function DrawioDiagram({ title, xml }: DrawioDiagramProps) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [expanded, setExpanded] = useState(false);
  const [currentXml, setCurrentXml] = useState(xml);
  const filename = `${title.replace(/[\\/:*?"<>|\s]+/g, "-").slice(0, 40) || "focuscode-diagram"}.drawio`;

  useEffect(() => {
    let cancelled = false;
    void fetch("/drawio/version.txt", { cache: "no-store" })
      .then((response) => {
        if (!cancelled) setAvailable(response.ok);
      })
      .catch(() => {
        if (!cancelled) setAvailable(false);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!expanded) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setExpanded(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [expanded]);

  function download() {
    downloadDrawio(currentXml, filename);
  }

  return (
    <section className="agent-diagram" aria-label={`图示：${title}`}>
      <header className="agent-diagram-head">
        <div>
          <span>本地 draw.io 图示</span>
          <strong>{title}</strong>
        </div>
        <div className="agent-diagram-actions">
          <button
            type="button"
            onClick={download}
            title="下载 .drawio"
            aria-label="下载 .drawio"
          >
            <Icon name="book" size={14} />
          </button>
          <button
            type="button"
            onClick={() => setExpanded(true)}
            disabled={available === false}
            title="放大查看与编辑"
            aria-label="放大查看与编辑"
          >
            <Icon name="maximize" size={14} />
          </button>
        </div>
      </header>
      {available === false ? (
        <div className="agent-diagram-missing">
          <Icon name="shield" size={16} />
          <p>
            本地 draw.io 还未准备好。联网后运行 <code>npm run drawio:fetch</code>{" "}
            即可在应用内查看图示；现在也可以直接下载 .drawio 文件。
          </p>
        </div>
      ) : (
        <div className="agent-diagram-frame">
          {available !== null && (
            <DrawioFrame xml={xml} onAutosave={setCurrentXml} />
          )}
        </div>
      )}

      {expanded && available !== false && (
        <div
          className="agent-diagram-modal"
          role="presentation"
          onMouseDown={() => setExpanded(false)}
        >
          <section
            className="agent-diagram-modal-body"
            role="dialog"
            aria-modal="true"
            aria-label={`本地 draw.io：${title}`}
            onMouseDown={(event) => event.stopPropagation()}
          >
            <header>
              <div>
                <span>本地 draw.io · 可直接拖拽编辑</span>
                <strong>{title}</strong>
              </div>
              <div className="agent-diagram-actions">
                <button
                  type="button"
                  className="button secondary-button"
                  onClick={download}
                >
                  下载 .drawio
                </button>
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setExpanded(false)}
                  aria-label="关闭图示"
                >
                  <Icon name="close" />
                </button>
              </div>
            </header>
            <div className="agent-diagram-modal-frame">
              <DrawioFrame xml={currentXml} editable onAutosave={setCurrentXml} />
            </div>
          </section>
        </div>
      )}
    </section>
  );
}
