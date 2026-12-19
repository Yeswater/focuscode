import { useEffect, useState } from "react";
import type { VisualTutorial } from "../data/visualTutorials";
import {
  buildDrawioXml,
  downloadDrawio,
  suggestsDrawioFilename,
} from "../lib/drawio";
import { DrawioFrame } from "./DrawioDiagram";
import { Icon } from "./Icon";

type VisualTutorialModalProps = {
  tutorial: VisualTutorial;
  onClose: () => void;
  embedded?: boolean;
};

export function VisualTutorialModal({
  tutorial,
  onClose,
  embedded = false,
}: VisualTutorialModalProps) {
  const [chapterIndex, setChapterIndex] = useState(0);
  const [copied, setCopied] = useState(false);
  const [drawioOpen, setDrawioOpen] = useState(false);
  const chapter = tutorial.chapters[chapterIndex];
  const xml = buildDrawioXml(tutorial);

  useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    if (!embedded) document.body.style.overflow = "hidden";
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (drawioOpen) setDrawioOpen(false);
      else if (!embedded) onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", closeOnEscape);
    };
  }, [drawioOpen, embedded, onClose]);

  async function copyXml() {
    try {
      await navigator.clipboard.writeText(xml);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setCopied(false);
    }
  }

  function download() {
    downloadDrawio(xml, suggestsDrawioFilename(tutorial));
  }

  return (
    <div
      className={embedded ? "visual-embedded" : "modal-backdrop visual-backdrop"}
      role={embedded ? undefined : "presentation"}
      onMouseDown={embedded ? undefined : onClose}
    >
      <section
        className="visual-modal"
        role={embedded ? undefined : "dialog"}
        aria-modal={embedded ? undefined : true}
        aria-labelledby="visual-tutorial-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="visual-modal-head">
          <div>
            <span className="eyebrow">
              逐题图文教程 · {tutorial.pattern ?? "算法"} · {tutorial.codeLanguage ?? "Java"} 示例
            </span>
            <h2 id="visual-tutorial-title">{tutorial.title}</h2>
            <p>{tutorial.subtitle}</p>
            {tutorial.exampleInput && (
              <div className="visual-example-strip">
                <span>
                  <b>样例输入</b>
                  <code>{tutorial.exampleInput}</code>
                </span>
                <span>
                  <b>期望输出</b>
                  <code>{tutorial.exampleExpected ?? ""}</code>
                </span>
              </div>
            )}
          </div>
          <div className="visual-head-actions">
            <button className="button secondary-button" type="button" onClick={() => void copyXml()}>
              <Icon name={copied ? "check" : "copy"} size={15} />
              {copied ? "已复制 XML" : "复制 XML"}
            </button>
            <button className="button primary-button" type="button" onClick={download}>
              <Icon name="book" size={15} />
              下载 .drawio
            </button>
            {!embedded && (
              <button className="icon-button" type="button" onClick={onClose} aria-label="关闭图文教程">
                <Icon name="close" />
              </button>
            )}
          </div>
        </header>

        <div className="visual-modal-body">
          <aside className="visual-chapters" aria-label="图文教程章节">
            <span className="visual-side-label">学习路径</span>
            {tutorial.chapters.map((item, index) => (
              <button
                type="button"
                key={item.id}
                className={chapterIndex === index ? "is-active" : ""}
                onClick={() => setChapterIndex(index)}
              >
                <span>{String(index + 1).padStart(2, "0")}</span>
                <div>
                  <strong>{item.title}</strong>
                  <small>{item.kicker}</small>
                </div>
                {chapterIndex === index && <Icon name="arrow" size={14} />}
              </button>
            ))}
            <div className="visual-source-note">
              <Icon name="shield" size={16} />
              <p>
                下载的 `.drawio` 可在本地 draw.io 画布中直接打开、拖拽编辑，也可用 Agent 生成新的图文题解。
              </p>
            </div>
          </aside>

          <article className="visual-chapter">
            <header className="visual-chapter-head">
              <span>
                PAGE {String(chapterIndex + 1).padStart(2, "0")} · {chapter.kicker}
              </span>
              <h3>{chapter.title}</h3>
              <p>{chapter.summary}</p>
            </header>

            {chapter.code ? (
              <div className="visual-code-panel">
                <div className="visual-code-head">
                  <span>Java</span>
                  <strong>{chapter.codeCaption}</strong>
                </div>
                <pre className="visual-code-block">
                  {chapter.code.split("\n").map((line, index) => (
                    <span key={`${index}-${line}`}>
                      <i>{String(index + 1).padStart(2, "0")}</i>
                      <code>{line || " "}</code>
                    </span>
                  ))}
                </pre>
              </div>
            ) : (
              <div className="visual-diagram" aria-label={`${chapter.title}流程图`}>
                {chapter.nodes.map((node, index) => (
                  <div className="visual-flow-part" key={node.id}>
                    <div className={`visual-node tone-${node.tone}`}>
                      <span>{String(index + 1).padStart(2, "0")}</span>
                      <strong>{node.title}</strong>
                      <p>{node.detail}</p>
                    </div>
                    {index < chapter.nodes.length - 1 && (
                      <div className="visual-arrow" aria-hidden="true">
                        <i />
                        <Icon name="arrow" size={17} />
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {chapter.cards && chapter.cards.length > 0 && (
              <div className="visual-state-cards">
                {chapter.cards.map((card) => (
                  <div key={card.label}>
                    <span>{card.label}</span>
                    <strong>{card.value}</strong>
                  </div>
                ))}
              </div>
            )}

            <div className="visual-notes-grid">
              {chapter.steps.map((step, index) => (
                <div key={step}>
                  <span>{index + 1}</span>
                  <p>{step}</p>
                </div>
              ))}
            </div>

            <div className="visual-insight">
              <Icon name="spark" size={18} />
              <p>
                <strong>面试时这样表达</strong>
                {chapter.insight}
              </p>
            </div>

            <footer className="visual-chapter-footer">
              <button
                className="button secondary-button"
                type="button"
                disabled={chapterIndex === 0}
                onClick={() => setChapterIndex((current) => current - 1)}
              >
                上一页
              </button>
              <div className="visual-dots" aria-hidden="true">
                {tutorial.chapters.map((item, index) => (
                  <i key={item.id} className={index === chapterIndex ? "is-active" : ""} />
                ))}
              </div>
              {chapterIndex < tutorial.chapters.length - 1 ? (
                <button
                  className="button primary-button"
                  type="button"
                  onClick={() => setChapterIndex((current) => current + 1)}
                >
                  下一页
                  <Icon name="arrow" size={15} />
                </button>
              ) : (
                <button
                  className="button primary-button"
                  type="button"
                  onClick={() => setDrawioOpen(true)}
                >
                  在本地 draw.io 中编辑
                  <Icon name="arrow" size={15} />
                </button>
              )}
            </footer>
          </article>
        </div>
      </section>
      {drawioOpen && (
        <section
          className="visual-drawio-dialog"
          role="dialog"
          aria-modal="true"
          aria-label={`本地 draw.io：${tutorial.title}`}
          onMouseDown={(event) => event.stopPropagation()}
        >
          <header>
            <div>
              <span className="eyebrow">本地 draw.io · 可拖拽编辑</span>
              <strong>{tutorial.title}</strong>
            </div>
            <div className="visual-head-actions">
              <button
                className="button secondary-button"
                type="button"
                onClick={() => download()}
              >
                下载 .drawio
              </button>
              <button
                className="icon-button"
                type="button"
                onClick={() => setDrawioOpen(false)}
                aria-label="关闭 draw.io 编辑器"
              >
                <Icon name="close" />
              </button>
            </div>
          </header>
          <div className="visual-drawio-dialog-frame">
            <DrawioFrame xml={xml} editable />
          </div>
        </section>
      )}
    </div>
  );
}
