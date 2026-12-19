import { useEffect, useState } from "react";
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
import { isAiSolutionNote } from "../lib/solution-notes";
import type { ArchivedSolutionNote, Topic } from "../types";
import { AgentMarkdown } from "./AgentMarkdown";
import { DrawioDiagram } from "./DrawioDiagram";
import { Icon } from "./Icon";

type SolutionNotesModalProps = {
  topic: Pick<Topic, "title">;
  notes: ArchivedSolutionNote[];
  onDelete?: (note: ArchivedSolutionNote) => void;
  onUpdateNote?: (note: ArchivedSolutionNote) => void;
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
}: {
  note: ArchivedSolutionNote;
  onDelete?: (note: ArchivedSolutionNote) => void;
  onUpdateNote?: (note: ArchivedSolutionNote) => void;
}) {
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [converting, setConverting] = useState(false);
  const [convertError, setConvertError] = useState<string | null>(null);
  const [sourceOpen, setSourceOpen] = useState(false);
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

  function exportMarkdown() {
    const content = embedSolutionAssetsInMarkdown(note.content, assets);
    downloadSolutionMarkdown(content, solutionMarkdownFilename(note.title));
  }

  async function convertDiagrams() {
    if (!onUpdateNote || converting || note.diagrams.length === 0) return;
    setConverting(true);
    setConvertError(null);
    try {
      const result = await renderSolutionDiagramAssets(note.diagrams);
      if (result.assets.length === 0) {
        setConvertError(
          result.failures[0]?.message ?? "Draw.io 图示未能转换为 PNG。",
        );
        return;
      }
      onUpdateNote({
        ...note,
        content: replaceDiagramSection(note.content, result.assets),
        assets: result.assets,
        updatedAt: Date.now(),
      });
      if (result.failures.length > 0) {
        setConvertError(
          `还有 ${result.failures.length} 张图示未转换：${result.failures[0].message}`,
        );
      }
    } catch (error) {
      setConvertError(error instanceof Error ? error.message : String(error));
    } finally {
      setConverting(false);
    }
  }

  return (
    <article className="solution-note-card">
      <header>
        <div>
          <strong>{note.title}</strong>
          <small>
            {formatDate(note.updatedAt ?? note.createdAt)} · Markdown
            {pngCount > 0 ? ` · ${pngCount} 张 PNG` : ""}
            {missingPages > 0 ? ` · ${missingPages} 页待转换` : ""}
          </small>
        </div>
        <div className="solution-note-actions">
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
      </header>

      <AgentMarkdown content={note.content} assets={assets} />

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

      {note.diagrams.length > 0 && (
        <div className="solution-diagram-source">
          <button
            type="button"
            className="solution-diagram-toggle"
            aria-expanded={sourceOpen}
            onClick={() => setSourceOpen((current) => !current)}
          >
            <Icon
              name="chevron"
              size={14}
              className={sourceOpen ? "is-open" : ""}
            />
            {sourceOpen
              ? "收起 Draw.io 源图"
              : `查看 Draw.io 源图（${note.diagrams.length}）`}
          </button>
          {sourceOpen && (
            <div className="solution-diagram-source-list">
              {note.diagrams.map((diagram, index) => (
                <DrawioDiagram
                  key={`${note.id}-diagram-${index}`}
                  title={diagram.title}
                  xml={diagram.xml}
                />
              ))}
            </div>
          )}
        </div>
      )}
    </article>
  );
}

export function SolutionNotesModal({
  topic,
  notes,
  onDelete,
  onUpdateNote,
  onClose,
}: SolutionNotesModalProps) {
  const solutionNotes = notes.filter(isAiSolutionNote);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector(".agent-diagram-modal")) return;
      onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [onClose]);

  return (
    <div
      className="modal-backdrop solution-notes-backdrop"
      role="presentation"
      onMouseDown={onClose}
    >
      <section
        className="solution-notes-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="solution-notes-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="solution-notes-head">
          <div>
            <span className="eyebrow">
              AI 题解 · MARKDOWN · PNG 图示
            </span>
            <h2 id="solution-notes-title">{topic.title}</h2>
            <p>
              AI 生成的题解按 Markdown 保存，Draw.io 图示转为 PNG
              嵌入正文；可随时导出为内嵌图片的单文件 .md。
            </p>
          </div>
          <div className="solution-notes-head-actions">
            {solutionNotes.length > 0 && (
              <span className="solution-notes-total">
                {solutionNotes.length} 篇
              </span>
            )}
            <button
              className="icon-button"
              type="button"
              onClick={onClose}
              aria-label="关闭 AI 题解"
            >
              <Icon name="close" />
            </button>
          </div>
        </header>

        <div className="solution-notes-body">
          {solutionNotes.length === 0 ? (
            <div className="solution-notes-empty">
              <div className="agent-empty-mark">
                <Icon name="spark" size={18} />
              </div>
              <strong>还没有 AI 题解</strong>
              <p>
                在 Agent 对话里让助手生成完整思路或图文题解，再点击回答下方的“保存为
                AI 题解”。Draw.io 图示会自动转换为 PNG 并嵌入 Markdown。
              </p>
            </div>
          ) : (
            solutionNotes.map((note) => (
              <AiSolutionCard
                key={note.id}
                note={note}
                onDelete={onDelete}
                onUpdateNote={onUpdateNote}
              />
            ))
          )}
        </div>
      </section>
    </div>
  );
}
