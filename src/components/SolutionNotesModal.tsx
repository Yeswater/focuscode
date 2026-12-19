import { useEffect, useState } from "react";
import type { ArchivedSolutionNote, Topic } from "../types";
import { AgentMarkdown } from "./AgentMarkdown";
import { DrawioDiagram } from "./DrawioDiagram";
import { Icon } from "./Icon";

type SolutionNotesModalProps = {
  topic: Pick<Topic, "title">;
  notes: ArchivedSolutionNote[];
  onDelete?: (note: ArchivedSolutionNote) => void;
  onClose: () => void;
};

function formatDate(timestamp: number) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
  }).format(timestamp);
}

export function SolutionNotesModal({
  topic,
  notes,
  onDelete,
  onClose,
}: SolutionNotesModalProps) {
  const [confirmId, setConfirmId] = useState<string | null>(null);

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
            <span className="eyebrow">解法笔记 · 来自 Agent 会话归档</span>
            <h2 id="solution-notes-title">{topic.title}</h2>
            <p>
              在 Agent 对话中点击回答下方的“归档到题目”，解法笔记与图示会保存在这道题下。
            </p>
          </div>
          <button
            className="icon-button"
            type="button"
            onClick={onClose}
            aria-label="关闭解法笔记"
          >
            <Icon name="close" />
          </button>
        </header>

        <div className="solution-notes-body">
          {notes.length === 0 ? (
            <div className="solution-notes-empty">
              <div className="agent-empty-mark">
                <Icon name="note" size={18} />
              </div>
              <strong>还没有归档的解法笔记</strong>
              <p>
                向 Agent 提问“生成图文题解”或让它讲解完整思路，然后在回答下方点击“归档到题目”。
              </p>
            </div>
          ) : (
            notes.map((note) => (
              <article className="solution-note-card" key={note.id}>
                <header>
                  <div>
                    <strong>{note.title}</strong>
                    <small>
                      {formatDate(note.createdAt)}
                      {note.diagrams.length > 0
                        ? ` · ${note.diagrams.length} 张图示`
                        : ""}
                    </small>
                  </div>
                  {onDelete && (
                    <button
                      type="button"
                      className={`solution-note-delete ${
                        confirmId === note.id ? "is-confirming" : ""
                      }`}
                      onClick={() => {
                        if (confirmId === note.id) {
                          onDelete(note);
                          setConfirmId(null);
                        } else {
                          setConfirmId(note.id);
                        }
                      }}
                      aria-label={
                        confirmId === note.id
                          ? "确认删除题解笔记"
                          : "删除题解笔记"
                      }
                      title={
                        confirmId === note.id
                          ? "再次点击确认删除"
                          : "删除这条笔记"
                      }
                    >
                      {confirmId === note.id ? (
                        "确认删除"
                      ) : (
                        <Icon name="trash" size={13} />
                      )}
                    </button>
                  )}
                </header>
                <AgentMarkdown content={note.content} />
                {note.diagrams.map((diagram, index) => (
                  <DrawioDiagram
                    key={`${note.id}-diagram-${index}`}
                    title={diagram.title}
                    xml={diagram.xml}
                  />
                ))}
              </article>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
