import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import { downloadDrawio } from "../lib/drawio";
import {
  DRAWIO_EDITOR_CSS,
  DRAWIO_EMBED_CSS,
  drawioEmbedUrl,
} from "../lib/drawio-embed";
import { Icon } from "./Icon";

type DrawioMessage =
  | { event: "init" }
  | { event: "configure" }
  | { event: "load" }
  | { event: "autosave"; xml?: string }
  | { event: "export"; [key: string]: unknown }
  | { [key: string]: unknown };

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

function syncEditorMode(editorUi: EditorLike, editable: boolean) {
  if (editable) return;
  try {
    editorUi.editor?.graph?.setEnabled?.(false);
  } catch {
    // Older or cross-origin frames may not expose the graph API.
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
    let interacted = false;
    let canTrackInteraction = true;
    let interactionCleanup: (() => void) | null = null;
    const origin = new URL(drawioEmbedUrl(), window.location.href).origin;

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

    const bindInteraction = () => {
      if (interactionCleanup) return;
      try {
        const doc = iframe.contentDocument;
        if (!doc) return;
        const markInteracted = () => {
          interacted = true;
        };
        const events = ["pointerdown", "keydown", "touchstart"] as const;
        for (const name of events) {
          doc.addEventListener(name, markInteracted, true);
        }
        interactionCleanup = () => {
          for (const name of events) {
            doc.removeEventListener(name, markInteracted, true);
          }
        };
      } catch {
        canTrackInteraction = false;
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
        syncEditorMode(ui, editableRef.current);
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
          bindInteraction();
          break;
        case "load": {
          loaded = true;
          injectChromeCss();
          bindInteraction();
          if (editorUi) syncEditorMode(editorUi, editableRef.current);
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
          if (
            typeof nextXml === "string" &&
            nextXml.includes("<mxfile") &&
            (interacted || !canTrackInteraction) &&
            nextXml !== xmlRef.current
          ) {
            xmlRef.current = nextXml;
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
      interactionCleanup?.();
    };
  }, []);

  return (
    <iframe
      ref={iframeRef}
      src={drawioEmbedUrl()}
      title="本地 draw.io 图示"
      className={className}
      allow="clipboard-read; clipboard-write"
    />
  );
}

type DrawioDiagramProps = {
  title: string;
  xml: string;
  onSaveXml?: (xml: string) => void;
  allowInlineEdit?: boolean;
  fullscreenHost?: RefObject<HTMLElement | null>;
};

export function DrawioDiagram({
  title,
  xml,
  onSaveXml,
  allowInlineEdit = false,
  fullscreenHost,
}: DrawioDiagramProps) {
  const [available, setAvailable] = useState<boolean | null>(null);
  const [mode, setMode] = useState<"preview" | "edit">("preview");
  const [expanded, setExpanded] = useState(false);
  const [currentXml, setCurrentXml] = useState(xml);
  const [frameEpoch, setFrameEpoch] = useState(0);
  const [dirty, setDirty] = useState(false);
  const [savedHint, setSavedHint] = useState(false);
  const currentXmlRef = useRef(currentXml);
  currentXmlRef.current = currentXml;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;
  const onSaveXmlRef = useRef(onSaveXml);
  onSaveXmlRef.current = onSaveXml;
  const saveTimerRef = useRef<number | null>(null);
  const savedHintTimerRef = useRef<number | null>(null);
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
    if (!dirtyRef.current && xml !== currentXmlRef.current) {
      setCurrentXml(xml);
    }
  }, [xml]);

  const flushSave = useCallback(() => {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
    if (!dirtyRef.current) return;
    dirtyRef.current = false;
    setDirty(false);
    onSaveXmlRef.current?.(currentXmlRef.current);
    if (onSaveXmlRef.current) {
      setSavedHint(true);
      if (savedHintTimerRef.current !== null) {
        window.clearTimeout(savedHintTimerRef.current);
      }
      savedHintTimerRef.current = window.setTimeout(() => {
        savedHintTimerRef.current = null;
        setSavedHint(false);
      }, 1600);
    }
  }, []);

  useEffect(
    () => () => {
      if (saveTimerRef.current !== null) {
        window.clearTimeout(saveTimerRef.current);
      }
      if (savedHintTimerRef.current !== null) {
        window.clearTimeout(savedHintTimerRef.current);
      }
      if (dirtyRef.current) {
        dirtyRef.current = false;
        onSaveXmlRef.current?.(currentXmlRef.current);
      }
    },
    [],
  );

  const closeFullscreen = useCallback(() => {
    setExpanded(false);
    setFrameEpoch((value) => value + 1);
    flushSave();
  }, [flushSave]);

  useEffect(() => {
    if (!expanded) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        closeFullscreen();
      }
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [closeFullscreen, expanded]);

  function handleAutosave(nextXml: string) {
    currentXmlRef.current = nextXml;
    setCurrentXml(nextXml);
    if (!onSaveXmlRef.current) return;
    dirtyRef.current = true;
    setDirty(true);
    setSavedHint(false);
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
    }
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      flushSave();
    }, 900);
  }

  function exitEdit() {
    setMode("preview");
    setFrameEpoch((value) => value + 1);
    flushSave();
  }

  function download() {
    downloadDrawio(currentXml, filename);
  }

  const statusNote =
    mode === "edit"
      ? savedHint
        ? " · 已保存"
        : dirty && onSaveXml
          ? " · 自动保存中"
          : ""
      : savedHint
        ? " · 已保存"
        : "";

  const panelFullscreen = Boolean(fullscreenHost?.current);
  const modal =
    expanded && available !== false ? (
      <div
        className={`agent-diagram-modal${
          panelFullscreen ? " is-panel-fullscreen" : ""
        }`}
        role="presentation"
        onMouseDown={closeFullscreen}
      >
        <section
          className="agent-diagram-modal-body"
          role="dialog"
          aria-modal="true"
          aria-label={`本地 draw.io：${title}`}
          onMouseDown={(event) => event.stopPropagation()}
        >
          {!panelFullscreen && (
            <header>
              <div>
                <span>
                  {allowInlineEdit
                    ? "本地 draw.io · 全屏 · 可直接拖拽编辑"
                    : "本地 draw.io · 放大查看"}
                </span>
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
                  className="button primary-button"
                  onClick={closeFullscreen}
                >
                  {allowInlineEdit ? "完成并关闭" : "关闭"}
                </button>
              </div>
            </header>
          )}
          <div className="agent-diagram-modal-frame">
            <DrawioFrame
              key={`fullscreen-${frameEpoch}`}
              xml={currentXml}
              editable={allowInlineEdit}
              onAutosave={handleAutosave}
            />
          </div>
          {panelFullscreen && (
            <footer className="agent-diagram-modal-footer">
              <span className="agent-diagram-modal-info">
                {allowInlineEdit
                  ? "本地 draw.io · 可直接拖拽编辑"
                  : "本地 draw.io · 放大查看"}
              </span>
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
                  className="button primary-button"
                  onClick={closeFullscreen}
                >
                  {allowInlineEdit ? "完成并关闭" : "关闭"}
                </button>
              </div>
            </footer>
          )}
        </section>
      </div>
    ) : null;

  return (
    <section className="agent-diagram" aria-label={`图示：${title}`}>
      <header className="agent-diagram-head">
        <div>
          <span>
            {mode === "edit" ? "本地 draw.io · 编辑中" : "本地 draw.io 图示"}
            {statusNote}
          </span>
          <strong>{title}</strong>
        </div>
        <div className="agent-diagram-actions">
          <div className="agent-diagram-mode" role="group" aria-label="图示模式">
            <button
              type="button"
              className={mode === "preview" ? "is-active" : ""}
              onClick={() => {
                if (mode !== "preview") exitEdit();
              }}
              disabled={available === false}
              aria-pressed={mode === "preview"}
              title="预览图示"
            >
              <Icon name="eye" size={13} />
              预览
            </button>
            {allowInlineEdit && (
              <button
                type="button"
                className={mode === "edit" ? "is-active" : ""}
                onClick={() => {
                  if (available !== false) setMode("edit");
                }}
                disabled={available === false}
                aria-pressed={mode === "edit"}
                title="编辑图示"
              >
                <Icon name="edit" size={13} />
                编辑
              </button>
            )}
            <button
              type="button"
              onClick={() => setExpanded(true)}
              disabled={available === false}
              title={allowInlineEdit ? "全屏查看与编辑" : "放大查看图示"}
              aria-label={
                allowInlineEdit ? "全屏查看与编辑图示" : "放大查看图示"
              }
            >
              <Icon name="maximize" size={13} />
              {allowInlineEdit ? "全屏" : "放大"}
            </button>
          </div>
          <button
            type="button"
            onClick={download}
            title="下载 .drawio"
            aria-label="下载 .drawio"
          >
            <Icon name="book" size={14} />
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
        <div
          className={`agent-diagram-frame ${
            allowInlineEdit && mode === "edit" ? "is-editing" : ""
          }`}
        >
          {available !== null && (
            <DrawioFrame
              key={`${mode}-${frameEpoch}`}
              xml={currentXml}
              editable={allowInlineEdit && mode === "edit"}
              onAutosave={handleAutosave}
            />
          )}
        </div>
      )}
      {allowInlineEdit && mode === "edit" && !expanded && (
        <div className="agent-diagram-edit-bar">
          <span>
            可直接拖拽、改字或连线，修改会
            {onSaveXml ? "自动保存" : "保留在当前对话"}。
          </span>
          <button
            type="button"
            className="button secondary-button"
            onClick={exitEdit}
          >
            完成编辑
          </button>
        </div>
      )}

      {modal &&
        (panelFullscreen && fullscreenHost?.current
          ? createPortal(modal, fullscreenHost.current)
          : modal)}
    </section>
  );
}
