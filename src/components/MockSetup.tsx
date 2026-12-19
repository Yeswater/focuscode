import { useState } from "react";
import type { Topic } from "../types";
import { Icon } from "./Icon";

type MockSetupProps = {
  topics: Topic[];
  recommended: Topic;
  onStart: (topicId: string, durationMinutes: number) => void;
};

const timelines = [
  { time: "0–5 分钟", title: "读题与澄清", description: "确认输入范围、边界和输出格式" },
  { time: "5–12 分钟", title: "口述方案", description: "先暴力解，再说明优化与复杂度" },
  { time: "12–37 分钟", title: "独立编码", description: "参考内容锁定，只能使用纸面思路" },
  { time: "37–45 分钟", title: "自测与追问", description: "主动报用例、复杂度和可优化点" },
];

export function MockSetup({ topics, recommended, onStart }: MockSetupProps) {
  const [duration, setDuration] = useState(45);
  const [topicId, setTopicId] = useState(recommended.id);
  const selected = topics.find((topic) => topic.id === topicId) ?? recommended;

  return (
    <main className="page mock-page">
      <header className="page-heading">
        <div>
          <span className="eyebrow">全真模拟 · 参考内容全程锁定</span>
          <h1>模拟面试</h1>
          <p className="page-lead">
            选定题目和时长，按真实面试节奏完成；结束后统一解锁复盘。
          </p>
        </div>
      </header>

      <section className="mock-grid">
        <article className="mock-hero">
          <div className="mock-hero-copy">
            <h2>先澄清，再口述，最后编码</h2>
            <p>计时期间隐藏参考内容，可运行本地用例；结束后统一复盘。</p>
          </div>
          <div className="mock-timeline">
            {timelines.map((item, index) => (
              <div key={item.title}>
                <span className="timeline-index">0{index + 1}</span>
                <div>
                  <small>{item.time}</small>
                  <strong>{item.title}</strong>
                  <p>{item.description}</p>
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="mock-config panel">
          <span className="eyebrow">开始前设置</span>
          <h2>选择本次模拟</h2>

          <label className="field-label" htmlFor="mock-topic">题目</label>
          <div className="select-wrap">
            <select
              id="mock-topic"
              value={topicId}
              onChange={(event) => setTopicId(event.target.value)}
            >
              {topics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.title} · {topic.pattern} · {topic.difficulty}
                </option>
              ))}
            </select>
            <Icon name="chevron" size={16} />
          </div>
          <div className="mock-topic-preview">
            <span>{selected.pattern}</span>
            <strong>{selected.title}</strong>
          </div>

          <fieldset className="mock-duration">
            <legend className="field-label">面试时长</legend>
            <div className="choice-row">
              {[30, 45, 60].map((minutes) => (
                <button
                  key={minutes}
                  type="button"
                  className={duration === minutes ? "is-selected" : ""}
                  onClick={() => setDuration(minutes)}
                >
                  <strong>{minutes}</strong>
                  <span>分钟</span>
                </button>
              ))}
            </div>
          </fieldset>

          <button
            className="button primary-button mock-start"
            type="button"
            onClick={() => onStart(topicId, duration)}
          >
            <Icon name="play" size={16} />
            开始模拟面试
          </button>
        </article>
      </section>
    </main>
  );
}
