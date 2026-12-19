import { useEffect, useState } from "react";
import { topics } from "../data/topics";
import { createStudy } from "../lib/study";
import {
  mediaVideoUrl,
  requestVideoRender,
  resolveVideoUrl,
  videoProviderLabel,
} from "../lib/video-client";
import type { AppSnapshot } from "../types";
import { Icon } from "./Icon";

type PlatformViewProps = {
  snapshot: AppSnapshot;
  onSaveVideo: (video: AppSnapshot["videos"][string]) => void;
};

function parseVideoSections(script: string) {
  return script
    .split("\n")
    .filter(
      (line) =>
        line.trim().startsWith("|") &&
        line.replace(/[|\s-]/g, "").trim() !== "" &&
        !line.replace(/[|\s-]/g, "").includes("时间"),
    )
    .map((line, index) => {
      const [time = "", visual = "", narration = ""] = line
        .split("|")
        .map((part) => part.trim());
      return { key: index, time, visual, narration };
    })
    .filter((section) => section.time && section.narration);
}

export function PlatformView({
  snapshot,
  onSaveVideo,
}: PlatformViewProps) {
  const [videoTopicId, setVideoTopicId] = useState(topics[0].id);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoMessage, setVideoMessage] = useState<string | null>(null);
  const [videoSrc, setVideoSrc] = useState<string | null>(null);

  async function renderVideo() {
    setVideoLoading(true);
    setVideoMessage("正在生成中文旁白并合成视频，请稍候…");
    const topic = topics.find((item) => item.id === videoTopicId) ?? topics[0];
    try {
      const nextVideo = await requestVideoRender(topic);
      onSaveVideo(nextVideo);
      setVideoMessage(
        `新版视觉讲解已生成：${nextVideo.durationSeconds}s · ${nextVideo.width ?? 1920}×${nextVideo.height ?? 1080} · ${videoProviderLabel(nextVideo)} · ${nextVideo.narrationVoice ?? "中文旁白"}`,
      );
    } catch (error) {
      setVideoMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setVideoLoading(false);
    }
  }

  const videoTopic =
    topics.find((item) => item.id === videoTopicId) ?? topics[0];
  const study = createStudy(videoTopic);
  const storyboard = parseVideoSections(study.videoScript);
  const video = snapshot.videos[videoTopic.id];

  useEffect(() => {
    if (!video) {
      setVideoSrc(null);
      return;
    }
    let cancelled = false;
    setVideoSrc(mediaVideoUrl(video.filename));
    void resolveVideoUrl(video.filename)
      .then((url) => {
        if (!cancelled) setVideoSrc(url);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [video]);

  return (
    <main className="page platform-page">
      <header className="page-heading">
        <div>
          <span className="eyebrow">本地讲解视频</span>
          <h1>讲解工坊</h1>
          <p className="page-lead">
            按题生成讲解脚本、算法状态动画与同步字幕，优先使用神经中文旁白；产物保存在本机。
          </p>
        </div>
      </header>

      <section className="video-workshop">
        <div className="video-controls panel">
          <span className="eyebrow">本地 MP4 渲染</span>
          <h2>把口述稿变成能听、能看的讲解</h2>
          <p>
            选择内置题后，系统会生成算法状态动画、代码高亮和同步字幕，用神经中文语音优先合成 1080p MP4，产物保存在 exports/videos。
          </p>
          <label htmlFor="video-topic">讲解题目</label>
          <div className="select-wrap">
            <select
              id="video-topic"
              value={videoTopicId}
              onChange={(event) => setVideoTopicId(event.target.value)}
            >
              {topics.map((topic) => (
                <option key={topic.id} value={topic.id}>
                  {topic.title} · {topic.pattern}
                </option>
              ))}
            </select>
            <Icon name="chevron" size={16} />
          </div>
          <button
            className="button primary-button"
            type="button"
            onClick={() => void renderVideo()}
            disabled={videoLoading}
          >
            {videoLoading ? "正在渲染..." : "渲染讲解视频"}
            <Icon name="play" size={15} />
          </button>
          {videoMessage && (
            <p
              className={`form-message ${
                videoMessage.startsWith("新版视觉讲解") || videoMessage.startsWith("正在")
                  ? "success"
                  : "error"
              }`}
            >
              {videoMessage}
            </p>
          )}
        </div>

        <article className="video-preview panel">
          {video && (
            <div className={`video-audio-badge ${video.hasAudio ? "has-audio" : ""}`}>
              <span>
                {video.hasAudio
                  ? video.audioProvider && video.audioProvider !== "system"
                    ? "神经旁白"
                    : "本机增强语音"
                  : "旧版无声"}
              </span>
              <strong>
                {video.narrationVoice
                  ? `${video.narrationVoice} · ${video.width ?? 1280}×${video.height ?? 720} · ${video.renderVersion === 2 ? "矢量动画 v2" : video.renderVersion && video.renderVersion >= 4 ? "桌面双栏 v4" : "旧版分镜"}`
                  : video.hasAudio
                    ? "中文旁白"
                    : "重新渲染即可生成旁白"}
              </strong>
            </div>
          )}
          {video ? (
            <video
              controls
              preload="metadata"
              src={videoSrc ?? mediaVideoUrl(video.filename)}
            />
          ) : (
            <div className="video-placeholder">
              <Icon name="play" size={26} />
              <strong>还没有渲染视频</strong>
              <span>生成后可在这里直接播放</span>
            </div>
          )}
          <div className="storyboard-grid">
            {storyboard.map((scene) => (
              <div key={scene.key}>
                <span>{scene.time}</span>
                <strong>{scene.visual}</strong>
                <p>{scene.narration}</p>
              </div>
            ))}
          </div>
        </article>
      </section>
    </main>
  );
}
