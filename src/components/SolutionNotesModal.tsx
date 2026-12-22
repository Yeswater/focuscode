import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type RefObject,
} from "react";
import { createPortal } from "react-dom";
import {
  countDrawioPages,
  renderSolutionDiagramAssets,
} from "../lib/drawio-png";
import {
  downloadSolutionMarkdown,
  embedSolutionAssetsInMarkdown,
  replaceDiagramSection,
  solutionMarkdownFilename,
} from "../lib/solution-document";
import type {
  SolutionGenerationContext,
  SolutionGenerationHandler,
  SolutionGenerationProgress,
  SolutionGenerationSource,
} from "../lib/solution-generator";
import { isAiSolutionNote } from "../lib/solution-notes";
import type { ArchivedSolutionNote, Topic } from "../types";
import { AgentMarkdown } from "./AgentMarkdown";
import { Icon } from "./Icon";

type SolutionNotesModalProps = {
  topic: Pick<Topic, "title">;
  notes: ArchivedSolutionNote[];
  onDelete?: (note: ArchivedSolutionNote) => void;
  onUpdateNote?: (note: ArchivedSolutionNote) => void;
  onGenerateSolution?: SolutionGenerationHandler;
  problem?: SolutionGenerationSource | null;
  inline?: boolean;
  onClose: () => void;
};

function formatDate(timestamp: number) {
  return new Intl.DateTimeFormat("zh-CN", {
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

function AiSolutionCard({
  note,
  onDelete,
  onUpdateNote,
  fullscreenHost,
}: {
  note: ArchivedSolutionNote;
  onDelete?: (note: ArchivedSolutionNote) => void;
  onUpdateNote?: (note: ArchivedSolutionNote) => void;
  fullscreenHost: RefObject<HTMLElement | null>;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [converting, setConverting] = useState(false);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [solutionMode, setSolutionMode] = useState<"preview" | "edit">(
    "preview",
  );
  const [solutionFullscreen, setSolutionFullscreen] = useState(false);
  const [solutionDraft, setSolutionDraft] = useState("");
  const [solutionEditError, setSolutionEditError] = useState<string | null>(
    null,
  );
  const solutionEditBaseRef = useRef("");
  const noteRef = useRef(note);
  noteRef.current = note;
  const convertingRef = useRef(false);
  const pendingConversionRef = useRef(false);
  const solutionEditingRef = useRef(false);
  solutionEditingRef.current = solutionMode === "edit";
  const assets = note.assets ?? [];
  const totalDiagramPages = note.diagrams.reduce(
    (total, diagram) => total + countDrawioPages(diagram.xml),
    0,
  );
  const convertedPages = assets.filter(
    (asset) => typeof asset.diagramIndex === "number",
  ).length;
  const missingPages = Math.max(0, totalDiagramPages - convertedPages);
  const pngCount = assets.filter(
    (asset) => asset.mimeType === "image/png",
  ).length;

  useEffect(() => {
    if (!solutionFullscreen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector(".agent-diagram-modal")) return;
      event.preventDefault();
      setSolutionFullscreen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [solutionFullscreen]);

  const runDiagramConversion = useCallback(async () => {
    if (!onUpdateNote) return;
    if (solutionEditingRef.current) {
      pendingConversionRef.current = true;
      return;
    }
    if (convertingRef.current) {
      pendingConversionRef.current = true;
      return;
    }
    const target = noteRef.current;
    if (target.diagrams.length === 0) return;
    const targetXmls = target.diagrams.map((diagram) => diagram.xml);
    convertingRef.current = true;
    setConverting(true);
    setConvertError(null);
    try {
      const result = await renderSolutionDiagramAssets(target.diagrams);
      const latest = noteRef.current;
      const sameDiagrams =
        latest.diagrams.length === targetXmls.length &&
        latest.diagrams.every(
          (diagram, index) => diagram.xml === targetXmls[index],
        );
      if (!sameDiagrams) {
        pendingConversionRef.current = true;
        return;
      }
      if (result.assets.length === 0) {
        setConvertError(
          result.failures[0]?.message ?? "Draw.io 图示未能转换为 PNG。",
        );
        return;
      }
      const content = replaceDiagramSection(latest.content, result.assets);
      const next: ArchivedSolutionNote = {
        ...latest,
        content,
        assets: result.assets,
        updatedAt: Date.now(),
      };
      noteRef.current = next;
      onUpdateNote(next);
      if (result.failures.length > 0) {
        setConvertError(
          `还有 ${result.failures.length} 张图示未转换：${result.failures[0].message}`,
        );
      }
    } catch (error) {
      setConvertError(error instanceof Error ? error.message : String(error));
    } finally {
      convertingRef.current = false;
      setConverting(false);
      if (pendingConversionRef.current) {
        pendingConversionRef.current = false;
        void runDiagramConversion();
      }
    }
  }, [onUpdateNote]);

  function exportMarkdown() {
    const current = noteRef.current;
    const formatted = replaceDiagramSection(
      current.content,
      current.assets ?? [],
    );
    const content = embedSolutionAssetsInMarkdown(
      formatted,
      current.assets ?? [],
    );
    downloadSolutionMarkdown(
      content,
      solutionMarkdownFilename(current.title),
    );
  }

  function continuePendingConversion() {
    if (!pendingConversionRef.current) return;
    pendingConversionRef.current = false;
    void runDiagramConversion();
  }

  function beginSolutionEdit() {
    if (!onUpdateNote || converting) return;
    solutionEditingRef.current = true;
    const formatted = replaceDiagramSection(
      noteRef.current.content,
      noteRef.current.assets ?? [],
    );
    solutionEditBaseRef.current = formatted;
    setSolutionDraft(formatted);
    setSolutionEditError(null);
    setSolutionMode("edit");
  }

  function cancelSolutionEdit() {
    solutionEditingRef.current = false;
    setSolutionDraft(
      replaceDiagramSection(
        noteRef.current.content,
        noteRef.current.assets ?? [],
      ),
    );
    setSolutionEditError(null);
    setSolutionMode("preview");
    continuePendingConversion();
  }

  function saveSolutionEdit() {
    if (!onUpdateNote) return;
    const draft = solutionDraft.trim();
    if (!draft) {
      setSolutionEditError("题解内容不能为空。");
      return;
    }
    const current = noteRef.current;
    const content = replaceDiagramSection(draft, current.assets ?? []);
    if (
      content !== solutionEditBaseRef.current.trim() &&
      content !== current.content
    ) {
      const next: ArchivedSolutionNote = {
        ...current,
        content,
        updatedAt: Date.now(),
      };
      noteRef.current = next;
      onUpdateNote(next);
    }
    solutionEditingRef.current = false;
    setSolutionEditError(null);
    setSolutionMode("preview");
    continuePendingConversion();
  }

  function renderSolutionBody() {
    if (solutionMode !== "edit") {
      const content = replaceDiagramSection(note.content, assets);
      return <AgentMarkdown content={content} assets={assets} />;
    }
    return (
      <div className="solution-note-editor">
        <textarea
          value={solutionDraft}
          onChange={(event) => setSolutionDraft(event.target.value)}
          aria-label={`编辑题解：${note.title}`}
          spellCheck={false}
        />
        <div className="solution-note-editor-actions">
          <span>{solutionDraft.length} 字符 · 支持 Markdown 与图示引用</span>
          <div>
            <button
              type="button"
              className="button secondary-button"
              onClick={cancelSolutionEdit}
            >
              取消
            </button>
            <button
              type="button"
              className="button primary-button"
              disabled={!solutionDraft.trim()}
              onClick={saveSolutionEdit}
            >
              保存修改
            </button>
          </div>
        </div>
        {solutionEditError && (
          <p className="solution-note-error" role="alert">
            {solutionEditError}
          </p>
        )}
      </div>
    );
  }

  async function convertDiagrams() {
    if (!onUpdateNote || converting || noteRef.current.diagrams.length === 0) {
      return;
    }
    await runDiagramConversion();
  }

  const fullscreenOverlay = solutionFullscreen ? (
    <div
      className="solution-note-fullscreen"
      role="presentation"
      onMouseDown={() => setSolutionFullscreen(false)}
    >
      <section
        className="solution-note-fullscreen-body"
        role="dialog"
        aria-modal="true"
        aria-label={`全屏题解：${note.title}`}
        onMouseDown={(event) => event.stopPropagation()}
      >
        <div className="solution-note-fullscreen-content">
          {renderSolutionBody()}
        </div>
        <footer className="solution-note-fullscreen-footer">
          <span className="solution-note-fullscreen-info">
            {solutionMode === "edit" ? "编辑中" : "预览"}
          </span>
          <div className="solution-note-fullscreen-actions">
            <div
              className="solution-note-modes"
              role="group"
              aria-label="全屏题解模式"
            >
              <button
                type="button"
                className={solutionMode === "preview" ? "is-active" : ""}
                onClick={() => {
                  if (solutionMode !== "preview") cancelSolutionEdit();
                }}
                aria-pressed={solutionMode === "preview"}
              >
                <Icon name="eye" size={13} />
                预览
              </button>
              <button
                type="button"
                className={solutionMode === "edit" ? "is-active" : ""}
                onClick={beginSolutionEdit}
                disabled={!onUpdateNote || converting}
                aria-pressed={solutionMode === "edit"}
              >
                <Icon name="edit" size={13} />
                编辑
              </button>
            </div>
            <button
              type="button"
              className="button secondary-button"
              onClick={exportMarkdown}
            >
              导出 .md
            </button>
            <button
              type="button"
              className="button secondary-button"
              onClick={() => setSolutionFullscreen(false)}
              aria-label="关闭全屏题解"
            >
              <Icon name="minimize" size={13} />
              退出全屏
            </button>
          </div>
        </footer>
      </section>
    </div>
  ) : null;

  return (
    <>
      <article className="solution-note-card">
        {renderSolutionBody()}

        {missingPages > 0 && (
          <div className="solution-note-conversion">
            <div>
              <strong>图示尚未全部转为 PNG</strong>
              <span>
                还有 {missingPages} 页 Draw.io 图示未嵌入 Markdown。
              </span>
            </div>
            {onUpdateNote && (
              <button
                type="button"
                className="button secondary-button"
                disabled={converting}
                onClick={() => void convertDiagrams()}
              >
                {converting ? "正在转换 PNG..." : "转换为 PNG 并嵌入"}
              </button>
            )}
          </div>
        )}
        {convertError && (
          <p className="solution-note-error" role="alert">
            {convertError}
          </p>
        )}

        <footer className="solution-note-footer">
          <div className="solution-note-footer-meta">
            <span>{formatDate(note.updatedAt ?? note.createdAt)}</span>
            {pngCount > 0 && <span>{pngCount} 张 PNG</span>}
            {missingPages > 0 && <span>{missingPages} 页待转换</span>}
          </div>
          <div className="solution-note-footer-actions">
            <div
              className="solution-note-modes"
              role="group"
              aria-label="题解模式"
            >
              <button
                type="button"
                className={solutionMode === "preview" ? "is-active" : ""}
                onClick={() => {
                  if (solutionMode !== "preview") cancelSolutionEdit();
                }}
                aria-pressed={solutionMode === "preview"}
                title="预览题解"
              >
                <Icon name="eye" size={13} />
                预览
              </button>
              <button
                type="button"
                className={solutionMode === "edit" ? "is-active" : ""}
                onClick={beginSolutionEdit}
                disabled={!onUpdateNote || converting}
                aria-pressed={solutionMode === "edit"}
                title={
                  onUpdateNote ? "编辑 Markdown 题解" : "当前题解不可编辑"
                }
              >
                <Icon name="edit" size={13} />
                编辑
              </button>
              <button
                type="button"
                onClick={() => setSolutionFullscreen(true)}
                title="在面板内全屏查看题解"
              >
                <Icon name="maximize" size={13} />
                全屏
              </button>
            </div>
            <button
              type="button"
              className="solution-note-action"
              onClick={exportMarkdown}
              title="导出内嵌 PNG 的 Markdown 文件"
            >
              <Icon name="book" size={13} />
              导出 .md
            </button>
            {onDelete && (
              <button
                type="button"
                className={`solution-note-delete ${
                  confirmDelete ? "is-confirming" : ""
                }`}
                onClick={() => {
                  if (confirmDelete) {
                    onDelete(note);
                    setConfirmDelete(false);
                  } else {
                    setConfirmDelete(true);
                  }
                }}
                aria-label={
                  confirmDelete ? "确认删除 AI 题解" : "删除 AI 题解"
                }
                title={confirmDelete ? "再次点击确认删除" : "删除这篇 AI 题解"}
              >
                {confirmDelete ? (
                  "确认删除"
                ) : (
                  <Icon name="trash" size={13} />
                )}
              </button>
            )}
          </div>
        </footer>
      </article>

      {fullscreenOverlay &&
        (fullscreenHost.current
          ? createPortal(fullscreenOverlay, fullscreenHost.current)
          : fullscreenOverlay)}
    </>
  );
}

export function SolutionNotesModal({
  topic,
  notes,
  onDelete,
  onUpdateNote,
  onGenerateSolution,
  problem,
  inline = false,
  onClose,
}: SolutionNotesModalProps) {
  const solutionNotes = notes.filter(isAiSolutionNote);
  const canGenerate = Boolean(onGenerateSolution && problem);
  const [generating, setGenerating] = useState(false);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [generationNotice, setGenerationNotice] = useState<string | null>(
    null,
  );
  const [generationPhase, setGenerationPhase] = useState<
    "thinking" | "writing" | "diagram"
  >("thinking");
  const [streamReasoning, setStreamReasoning] = useState("");
  const [streamText, setStreamText] = useState("");
  const abortRef = useRef<AbortController | null>(null);
  const mountedRef = useRef(true);
  const panelRef = useRef<HTMLElement>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abortRef.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (inline) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (
        document.querySelector(
          ".agent-diagram-modal, .solution-note-fullscreen",
        )
      ) {
        return;
      }
      onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [inline, onClose]);

  async function startGeneration() {
    if (!canGenerate || generating || !onGenerateSolution || !problem) return;
    setGenerating(true);
    setGenerationError(null);
    setGenerationNotice(null);
    setGenerationPhase("thinking");
    setStreamReasoning("");
    setStreamText("");
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const context: SolutionGenerationContext =
        typeof problem === "function" ? await problem() : problem;
      if (controller.signal.aborted) return;
      const outcome = await onGenerateSolution(context, {
        signal: controller.signal,
        onProgress: (progress: SolutionGenerationProgress) => {
          if (!mountedRef.current) return;
          if (progress.type === "reasoning-delta") {
            setGenerationPhase("thinking");
            setStreamReasoning((current) =>
              (current + progress.delta).slice(-1800),
            );
          } else if (progress.type === "text-delta") {
            setGenerationPhase("writing");
            setStreamText((current) =>
              (current + progress.delta).slice(-5000),
            );
          } else {
            setGenerationPhase("diagram");
          }
        },
      });
      if (!mountedRef.current || controller.signal.aborted) return;
      setStreamReasoning("");
      setStreamText("");
      if (outcome.failures.length > 0) {
        setGenerationNotice(
          `已生成 AI 题解；${outcome.failures.length} 张图示暂未转为 PNG，可在题解卡片中重试转换。`,
        );
      } else if (outcome.assets.length > 0) {
        setGenerationNotice(
          `已生成 AI 题解，${outcome.assets.length} 张图示已转为 PNG 并嵌入 Markdown。`,
        );
      } else {
        setGenerationNotice("已生成 AI 题解。");
      }
    } catch (error) {
      if (!mountedRef.current || controller.signal.aborted) return;
      setGenerationError(
        error instanceof Error ? error.message : String(error),
      );
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      if (mountedRef.current) setGenerating(false);
    }
  }

  const generationProgress = generating ? (
    <div
      className="solution-generation-progress"
      role="status"
      aria-live="polite"
    >
      <div className="solution-generation-progress-head">
        <span className="solution-generation-spinner" aria-hidden="true" />
        <div>
          <strong>正在生成 AI 题解…</strong>
          <small>
            {generationPhase === "diagram"
              ? "正在把图解转换为 PNG 并嵌入 Markdown"
              : generationPhase === "writing"
                ? "正在撰写题解与 Java 代码"
                : "正在读取题目并准备生成题解"}
          </small>
        </div>
        <button
          type="button"
          className="button secondary-button"
          onClick={() => abortRef.current?.abort()}
        >
          取消
        </button>
      </div>
      {(streamText || streamReasoning) && (
        <div className="solution-generation-stream">
          {streamText || streamReasoning}
        </div>
      )}
    </div>
  ) : null;

  const panel = (
    <section
      ref={panelRef}
      className={`solution-notes-modal${inline ? " is-inline" : ""}`}
      role={inline ? "region" : "dialog"}
      aria-modal={inline ? undefined : true}
      aria-label={`AI 题解：${topic.title}`}
      onMouseDown={inline ? undefined : (event) => event.stopPropagation()}
    >
      <div className="solution-notes-body">
        {generationProgress}
        {generationError && (
          <p className="solution-note-error" role="alert">
            {generationError}
          </p>
        )}
        {generationNotice && (
          <p className="solution-generation-notice" role="status">
            {generationNotice}
          </p>
        )}
        {solutionNotes.length === 0 ? (
          <div className="solution-notes-empty">
            <div className="agent-empty-mark">
              <Icon name="spark" size={18} />
            </div>
            <strong>还没有 AI 题解</strong>
            <p>
              {canGenerate
                ? "点击下方「生成题解」，让 Agent 根据当前题目生成完整思路、复杂度、Java 代码与图解；生成后可预览、编辑或全屏查看。"
                : "在 Agent 对话里让助手生成完整思路或图文题解，再点击回答下方的“保存为 AI 题解”。Draw.io 图示会自动转换为 PNG 并嵌入 Markdown。"}
            </p>
          </div>
        ) : (
          solutionNotes.map((note) => (
            <AiSolutionCard
              key={note.id}
              note={note}
              onDelete={onDelete}
              onUpdateNote={onUpdateNote}
              fullscreenHost={panelRef}
            />
          ))
        )}
      </div>
      <footer className="solution-notes-footer">
        <div className="solution-notes-footer-info">
          {!inline && <strong>{topic.title}</strong>}
          {solutionNotes.length > 0 && (
            <span className="solution-notes-total">
              {solutionNotes.length} 篇
            </span>
          )}
        </div>
        <div className="solution-notes-footer-actions">
          {canGenerate && (
            <button
              type="button"
              className="button secondary-button solution-generate-head"
              disabled={generating}
              onClick={() => void startGeneration()}
            >
              <Icon name="spark" size={13} />
              {generating
                ? "正在生成..."
                : solutionNotes.length > 0
                  ? "生成新题解"
                  : "生成题解"}
            </button>
          )}
          <button
            className="icon-button"
            type="button"
            onClick={onClose}
            aria-label={
              inline ? "收起 AI 题解，返回代码编辑器" : "关闭 AI 题解"
            }
            title={inline ? "返回代码编辑器" : undefined}
          >
            <Icon name="close" />
          </button>
        </div>
      </footer>
    </section>
  );

  if (inline) return panel;
  return (
    <div
      className="modal-backdrop solution-notes-backdrop"
      role="presentation"
      onMouseDown={onClose}
    >
      {panel}
    </div>
  );
}
