import { useEffect, useMemo, useState } from "react";
import { getVisualTutorial } from "../data/visualTutorials";
import type { ArchivedSolutionNote, Topic, VideoAsset } from "../types";
import { Icon } from "./Icon";
import { VideoMaterialPanel } from "./VideoMaterialPanel";
import { VisualTutorialModal } from "./VisualTutorialModal";

type MaterialTab = "solution" | "visual" | "video" | "notes";

type MaterialsDrawerProps = {
  problemId: string;
  title: string;
  topic?: Topic | null;
  notes: ArchivedSolutionNote[];
  video?: VideoAsset;
  onSaveVideo: (video: VideoAsset) => void;
  onSaveReflection: (problemId: string, content: string) => void;
  aiSolutionCount?: number;
  onOpenAiSolutions?: () => void;
  inline?: boolean;
  onClose: () => void;
};

export function MaterialsDrawer({
  problemId,
  title,
  topic,
  notes,
  video,
  onSaveVideo,
  onSaveReflection,
  aiSolutionCount = 0,
  onOpenAiSolutions,
  inline = false,
  onClose,
}: MaterialsDrawerProps) {
  const tutorial = topic ? getVisualTutorial(topic.id) : undefined;
  const tabs = useMemo(() => {
    const items: Array<{ id: MaterialTab; label: string }> = [];
    if (topic) {
      items.push({ id: "solution", label: "讲解" });
      if (tutorial) items.push({ id: "visual", label: "图文" });
      items.push({ id: "video", label: "视频" });
    }
    items.push({ id: "notes", label: "笔记" });
    return items;
  }, [topic, tutorial]);
  const [tab, setTab] = useState<MaterialTab>(topic ? "solution" : "notes");
  const reflection = notes.find((note) => note.kind === "reflection");
  const [reflectionDraft, setReflectionDraft] = useState(
    reflection?.content ?? "",
  );
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setReflectionDraft(reflection?.content ?? "");
    setSavedNotice(false);
  }, [problemId]);

  useEffect(() => {
    if (inline) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const handleEscape = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      if (document.querySelector(".visual-drawio-dialog")) return;
      onClose();
    };
    window.addEventListener("keydown", handleEscape);
    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", handleEscape);
    };
  }, [inline, onClose]);

  const activeTab = tabs.some((item) => item.id === tab) ? tab : tabs[0].id;

  const closeButton = (
    <button
      className="icon-button"
      type="button"
      onClick={onClose}
      aria-label={inline ? "收起资料，返回代码编辑器" : "关闭资料"}
      title={inline ? "返回代码编辑器" : undefined}
    >
      <Icon name="close" />
    </button>
  );

  const tabsBar = (
    <div className="materials-tabs" role="tablist" aria-label="资料分类">
      {tabs.map((item) => (
        <button
          key={item.id}
          type="button"
          role="tab"
          aria-selected={activeTab === item.id}
          className={activeTab === item.id ? "is-active" : ""}
          onClick={() => setTab(item.id)}
        >
          {item.label}
        </button>
      ))}
    </div>
  );

  const body = (
    <div className="materials-body">
      {activeTab === "solution" && topic && (
        <div className="material-solution">
          <section>
            <span className="eyebrow">核心思路</span>
            <h3>{topic.approachTitle}</h3>
            <ol>
              {topic.approachSteps.map((step) => (
                <li key={step}>{step}</li>
              ))}
            </ol>
            <div className="complexity-pills">
              <span>
                时间 <strong>{topic.timeComplexity}</strong>
              </span>
              <span>
                空间 <strong>{topic.spaceComplexity}</strong>
              </span>
            </div>
          </section>
          <section>
            <h3>口述稿</h3>
            {topic.oralPitch.map((line) => (
              <p key={line}>“{line}”</p>
            ))}
          </section>
          <section>
            <h3>易错点</h3>
            <ul className="check-list warning-list">
              {topic.pitfalls.map((pitfall) => (
                <li key={pitfall}>{pitfall}</li>
              ))}
            </ul>
          </section>
          <section>
            <h3>面试官继续追问</h3>
            <div className="followups">
              {topic.followUps.map((item) => (
                <details key={item.question}>
                  <summary>
                    {item.question}
                    <Icon name="chevron" size={15} />
                  </summary>
                  <p>{item.answer}</p>
                </details>
              ))}
            </div>
          </section>
        </div>
      )}
      {activeTab === "visual" && tutorial && (
        <VisualTutorialModal
          tutorial={tutorial}
          onClose={onClose}
          embedded
        />
      )}
      {activeTab === "video" && topic && (
        <VideoMaterialPanel
          topic={topic}
          video={video}
          onRendered={onSaveVideo}
        />
      )}
      {activeTab === "notes" && (
        <div className="material-notes">
          <section className="material-reflection">
            <div className="material-section-head">
              <div>
                <h3>复盘笔记</h3>
                <p>写下这次卡住的地方，下次只看这一句。</p>
              </div>
              <button
                className="button secondary-button"
                type="button"
                onClick={() => {
                  onSaveReflection(problemId, reflectionDraft);
                  setSavedNotice(true);
                  window.setTimeout(() => setSavedNotice(false), 1600);
                }}
              >
                {savedNotice ? "已保存" : "保存复盘"}
              </button>
            </div>
            <textarea
              className="reflection-input"
              value={reflectionDraft}
              onChange={(event) => setReflectionDraft(event.target.value)}
              placeholder="例如：以后先保存 next，再修改 current.next。"
            />
          </section>
          <section className="material-archive">
            <div className="material-section-head">
              <div>
                <h3>AI 题解</h3>
                <p>Markdown 正文与 PNG 图示独立保存，不再混在复盘笔记里。</p>
              </div>
            </div>
            <div className="material-ai-entry">
              <div>
                <strong>
                  {aiSolutionCount > 0
                    ? `${aiSolutionCount} 篇 AI 题解`
                    : "还没有 AI 题解"}
                </strong>
                <span>
                  {aiSolutionCount > 0
                    ? "查看 Markdown 正文与内嵌 PNG 图示"
                    : "在 Agent 回答下方选择“保存为 AI 题解”"}
                </span>
              </div>
              {onOpenAiSolutions && (
                <button
                  type="button"
                  className="button secondary-button"
                  onClick={onOpenAiSolutions}
                >
                  <Icon name="spark" size={14} />
                  打开 AI 题解
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );

  const panel = (
    <section
      className={`materials-drawer${inline ? " is-inline" : ""}`}
      role={inline ? "region" : "dialog"}
      aria-modal={inline ? undefined : true}
      aria-labelledby={inline ? undefined : "materials-drawer-title"}
      aria-label={inline ? `题目资料与笔记：${title}` : undefined}
      onMouseDown={inline ? undefined : (event) => event.stopPropagation()}
    >
      {!inline && (
        <header className="materials-head">
          <div>
            <span className="eyebrow">题目资料与笔记</span>
            <h2 id="materials-drawer-title">{title}</h2>
          </div>
          {closeButton}
        </header>
      )}
      {inline ? (
        <>
          {body}
          <footer className="materials-footer">
            {tabsBar}
            {closeButton}
          </footer>
        </>
      ) : (
        <>
          {tabsBar}
          {body}
        </>
      )}
    </section>
  );

  if (inline) return panel;
  return (
    <div
      className="modal-backdrop materials-backdrop"
      role="presentation"
      onMouseDown={onClose}
    >
      {panel}
    </div>
  );
}
