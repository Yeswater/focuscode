import { useMemo, useState, type CSSProperties } from "react";
import { patterns } from "../data/patterns";
import {
  solutionKeysForTopic,
  collectPatternAiSolutions,
  countPatternAiSolutions,
} from "../lib/pattern-solutions";
import {
  solutionGenerationContextFromTopic,
  type SolutionGenerationHandler,
} from "../lib/solution-generator";
import { collectAiSolutionNotes } from "../lib/solution-notes";
import type { ArchivedSolutionNote, Topic } from "../types";
import { Icon } from "./Icon";
import { SolutionNotesModal } from "./SolutionNotesModal";

type PatternsViewProps = {
  topics: Topic[];
  initialPatternId?: string;
  archivedNotes?: Record<string, ArchivedSolutionNote[]>;
  onPractice: (topicId: string) => void;
  onUpdateArchivedNote?: (note: ArchivedSolutionNote) => void;
  onDeleteArchivedNote?: (topicId: string, noteId: string) => void;
  onGenerateSolution?: SolutionGenerationHandler;
};

function formatSolutionDate(timestamp: number) {
  return new Intl.DateTimeFormat("zh-CN", {
    month: "numeric",
    day: "numeric",
  }).format(timestamp);
}

export function PatternsView({
  topics,
  initialPatternId,
  archivedNotes = {},
  onPractice,
  onUpdateArchivedNote,
  onDeleteArchivedNote,
  onGenerateSolution,
}: PatternsViewProps) {
  const [selectedId, setSelectedId] = useState(
    initialPatternId ?? patterns[0].id,
  );
  const [query, setQuery] = useState("");
  const [copied, setCopied] = useState(false);
  const [solutionTargetId, setSolutionTargetId] = useState<string | null>(
    null,
  );

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return patterns;
    return patterns.filter((pattern) =>
      [
        pattern.name,
        pattern.english,
        pattern.summary,
        ...pattern.signals,
      ]
        .join(" ")
        .toLowerCase()
        .includes(keyword),
    );
  }, [query]);

  const selected =
    filtered.find((pattern) => pattern.id === selectedId) ??
    filtered[0] ??
    patterns.find((pattern) => pattern.id === selectedId) ??
    patterns[0];
  const relatedTopics = topics.filter((topic) =>
    selected.topicIds.includes(topic.id),
  );
  const solutionCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const pattern of patterns) {
      counts.set(
        pattern.id,
        countPatternAiSolutions(pattern, topics, archivedNotes),
      );
    }
    return counts;
  }, [archivedNotes, topics]);
  const selectedSolutions = useMemo(
    () => collectPatternAiSolutions(selected, topics, archivedNotes),
    [archivedNotes, selected, topics],
  );
  const selectedSolutionCount = selectedSolutions.reduce(
    (total, item) => total + item.notes.length,
    0,
  );
  const solutionTargetTopic = solutionTargetId
    ? topics.find((topic) => topic.id === solutionTargetId) ?? null
    : null;
  const solutionTargetNotes = useMemo(
    () =>
      solutionTargetTopic
        ? collectAiSolutionNotes(
            archivedNotes,
            solutionKeysForTopic(solutionTargetTopic),
          )
        : [],
    [archivedNotes, solutionTargetTopic],
  );
  const solutionGenerationSource = useMemo(
    () =>
      solutionTargetTopic
        ? solutionGenerationContextFromTopic(solutionTargetTopic)
        : null,
    [solutionTargetTopic],
  );

  async function copyTemplate() {
    try {
      await navigator.clipboard.writeText(selected.template);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1600);
    } catch {
      setCopied(false);
    }
  }

  return (
    <main className="page patterns-page">
      <header className="page-heading patterns-heading">
        <div>
          <span className="eyebrow">考前速查 · 11 类核心模式</span>
          <h1>识别信号，套用模板。</h1>
        </div>
      </header>

      <section className="pattern-workspace panel">
        <aside className="pattern-index">
          <label className="search-box">
            <span className="sr-only">搜索题型或识别信号</span>
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <circle cx="10.5" cy="10.5" r="6.5" />
              <path d="m16 16 5 5" />
            </svg>
            <input
              type="search"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              placeholder="搜索「有序」「最短」..."
            />
          </label>
          <div className="pattern-list">
            {filtered.map((pattern) => (
              <button
                type="button"
                key={pattern.id}
                className={`pattern-list-item ${
                  selected.id === pattern.id ? "is-active" : ""
                }`}
                onClick={() => setSelectedId(pattern.id)}
                style={
                  {
                    "--pattern-color": pattern.accent,
                    "--pattern-soft": pattern.soft,
                  } as CSSProperties
                }
              >
                <span className="pattern-list-number">
                  {String(pattern.order).padStart(2, "0")}
                </span>
                <span>
                  <strong>{pattern.name}</strong>
                  <small>{pattern.english}</small>
                </span>
                <span className="pattern-list-meta">
                  {(solutionCounts.get(pattern.id) ?? 0) > 0 && (
                    <span
                      className="pattern-list-solution-count"
                      title={`${solutionCounts.get(pattern.id)} 篇 AI 题解`}
                    >
                      <Icon name="spark" size={10} />
                      {solutionCounts.get(pattern.id)}
                    </span>
                  )}
                  <Icon name="arrow" size={15} />
                </span>
              </button>
            ))}
            {!filtered.length && (
              <div className="pattern-empty">
                <strong>没有匹配的题型</strong>
                <span>试试搜索「有序」「连通」「第 K 个」等题面信号。</span>
              </div>
            )}
          </div>
        </aside>

        <article className="pattern-detail">
          <header
            className="pattern-detail-head"
            style={
              {
                "--pattern-color": selected.accent,
                "--pattern-soft": selected.soft,
              } as CSSProperties
            }
          >
            <div className="pattern-detail-mark">{selected.monogram}</div>
            <div>
              <span>
                模式 {String(selected.order).padStart(2, "0")} · {selected.english}
              </span>
              <h2>{selected.name}</h2>
              <p>{selected.summary}</p>
            </div>
          </header>

          <div className="pattern-detail-grid">
            <section className="pattern-section">
              <h3>
                <span>01</span>
                题面出现这些信号
              </h3>
              <div className="signal-list">
                {selected.signals.map((signal) => (
                  <span key={signal}>
                    <Icon name="check" size={14} />
                    {signal}
                  </span>
                ))}
              </div>
            </section>

            <section className="pattern-section">
              <h3>
                <span>02</span>
                三步口述法
              </h3>
              <ol className="pattern-steps">
                {selected.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </section>
          </div>

          <section className="template-card">
            <div className="template-head">
              <div>
                <span>手写骨架</span>
                <small>先写框架，再按题意补变量</small>
              </div>
              <button type="button" onClick={() => void copyTemplate()}>
                <Icon name={copied ? "check" : "copy"} size={15} />
                {copied ? "已复制" : "复制模板"}
              </button>
            </div>
            <pre>
              <code>{selected.template}</code>
            </pre>
          </section>

          <div className="pattern-detail-grid bottom">
            <section className="pattern-section">
              <h3>
                <span>03</span>
                复杂度怎么报
              </h3>
              <p className="complexity-callout">{selected.complexity}</p>
            </section>
            <section className="pattern-section">
              <h3>
                <span>04</span>
                面试官最爱追问
              </h3>
              <ul className="pitfall-list">
                {selected.pitfalls.map((pitfall) => (
                  <li key={pitfall}>{pitfall}</li>
                ))}
              </ul>
            </section>
          </div>

          <section
            className={`pattern-solutions ${
              selectedSolutionCount > 0 ? "has-notes" : ""
            }`}
            aria-label="关联 AI 题解"
          >
            <div className="pattern-solutions-head">
              <div>
                <span className="eyebrow">AI 题解联动</span>
                <strong>
                  {selectedSolutionCount > 0
                    ? `已关联 ${selectedSolutionCount} 篇 AI 题解`
                    : "这类题还没有 AI 题解"}
                </strong>
              </div>
              <small>
                {selectedSolutionCount > 0
                  ? "由 Agent 生成并保存，支持 Markdown 正文与 PNG 图示"
                  : "在题目工作区让 Agent 生成题解并保存后，会出现在这里"}
              </small>
            </div>
            {selectedSolutions.length > 0 ? (
              <div className="pattern-solution-list">
                {selectedSolutions.map(({ topic, notes }) => (
                  <article
                    key={topic.id}
                    className={`pattern-solution-card ${
                      notes.length > 0 ? "has-notes" : ""
                    }`}
                  >
                    <div className="pattern-solution-copy">
                      <span>
                        {topic.difficulty} · {topic.platform}
                      </span>
                      <strong>{topic.title}</strong>
                      <small>
                        {notes.length > 0
                          ? `${notes.length} 篇 · 最新：${notes[0].title} · ${formatSolutionDate(
                              notes[0].updatedAt ?? notes[0].createdAt,
                            )}`
                          : "当前题目还没有 AI 题解"}
                      </small>
                    </div>
                    {notes.length > 0 ? (
                      <button
                        type="button"
                        className="button secondary-button"
                        onClick={() => setSolutionTargetId(topic.id)}
                      >
                        <Icon name="spark" size={13} />
                        查看 AI 题解
                      </button>
                    ) : (
                      <button
                        type="button"
                        className="pattern-solution-link"
                        onClick={() => onPractice(topic.id)}
                      >
                        去练习并生成
                        <Icon name="arrow" size={13} />
                      </button>
                    )}
                  </article>
                ))}
              </div>
            ) : (
              <p className="pattern-solution-empty">
                当前题型暂未关联本地题目，可以继续练习同类题。
              </p>
            )}
          </section>

          <footer className="pattern-practice">
            <div>
              <span className="eyebrow">立刻用一次</span>
              <strong>
                {relatedTopics.length
                  ? `练「${relatedTopics[0].title}」把模板变成手感`
                  : "用自己的熟悉题复述这套骨架"}
              </strong>
            </div>
            {relatedTopics[0] ? (
              <button
                className="button primary-button"
                type="button"
                onClick={() => onPractice(relatedTopics[0].id)}
              >
                开始同类题
                <Icon name="arrow" size={16} />
              </button>
            ) : (
              <span className="no-related">对应题正在扩充</span>
            )}
          </footer>
        </article>
      </section>
      {solutionTargetTopic && (
        <SolutionNotesModal
          topic={{ title: solutionTargetTopic.title }}
          notes={solutionTargetNotes}
          onDelete={
            onDeleteArchivedNote
              ? (note) =>
                  onDeleteArchivedNote(note.topicId, note.id)
              : undefined
          }
          onUpdateNote={onUpdateArchivedNote}
          problem={solutionGenerationSource}
          onGenerateSolution={onGenerateSolution}
          onClose={() => setSolutionTargetId(null)}
        />
      )}
    </main>
  );
}
