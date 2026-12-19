import { useEffect, useState } from "react";
import { bilibiliEmbedUrl, getBilibiliVideo } from "../data/bilibiliVideos";
import { createStudy } from "../lib/study";
import {
  mediaVideoUrl,
  requestVideoRender,
  resolveVideoUrl,
  videoProviderLabel,
} from "../lib/video-client";
import type { Topic, VideoAsset } from "../types";
import { Icon } from "./Icon";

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

export function VideoMaterialPanel({
  topic,
  video,
  onRendered,
}: {
  topic: Topic;
  video?: VideoAsset;
  onRendered: (video: VideoAsset) => void;
}) {
  const bilibili = getBilibiliVideo(topic.id);
  const [source, setSource] = useState<"bilibili" | "local">(
    bilibili && navigator.onLine ? "bilibili" : "local",
  );
  const [rendering, setRendering] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(() =>
    video ? mediaVideoUrl(video.filename) : null,
  );
  const storyboard = parseVideoSections(createStudy(topic).videoScript);

  useEffect(() => {
    if (!video) {
      setLocalUrl(null);
      return;
    }
    let cancelled = false;
    setLocalUrl(mediaVideoUrl(video.filename));
    void resolveVideoUrl(video.filename)
      .then((url) => {
        if (!cancelled) setLocalUrl(url);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [video]);

  async function renderLocal() {
    if (rendering) return;
    setRendering(true);
    setMessage("正在逐句合成旁白、渲染 1080p 教学画面并缓存到本机，请稍候…");
    try {
      const next = await requestVideoRender(topic);
      onRendered(next);
      setSource("local");
      setMessage(
        `已生成并缓存：${next.durationSeconds}s · ${next.width ?? 1920}×${next.height ?? 1080} · ${videoProviderLabel(next)}`,
      );
    } catch (error) {
      setMessage(error instanceof Error ? error.message : String(error));
    } finally {
      setRendering(false);
    }
  }

  return (
    <div className="material-video">
      <div className="video-modal-tabs">
        <button
          type="button"
          className={source === "bilibili" ? "is-active" : ""}
          disabled={!bilibili}
          onClick={() => setSource("bilibili")}
        >
          B 站在线播放
          <small>{bilibili ? bilibili.bvid : "暂未配置 BV 号"}</small>
        </button>
        <button
          type="button"
          className={source === "local" ? "is-active" : ""}
          onClick={() => setSource("local")}
        >
          本机缓存视频
          <small>{video ? "已生成，可离线播放" : "按需生成"}</small>
        </button>
      </div>
      <div className="video-stage">
        {source === "bilibili" && bilibili ? (
          <iframe
            key={bilibili.bvid}
            src={bilibiliEmbedUrl(bilibili)}
            title={`${topic.title} B 站视频讲解`}
            allow="fullscreen; picture-in-picture; encrypted-media"
            allowFullScreen
            referrerPolicy="no-referrer"
          />
        ) : video && localUrl ? (
          <video controls preload="metadata" src={localUrl} />
        ) : (
          <div className="video-placeholder">
            <Icon name="play" size={28} />
            <strong>这道题还没有本机缓存视频</strong>
            <span>点击下方按钮生成六阶段讲解并缓存到本机。</span>
            <button
              className="button primary-button"
              type="button"
              onClick={() => void renderLocal()}
              disabled={rendering}
            >
              {rendering ? "正在生成…" : "生成并缓存本机视频"}
            </button>
          </div>
        )}
      </div>
      <div className="video-modal-foot">
        <div>
          {video && source === "local" ? (
            <>
              <strong>
                {video.durationSeconds}s · {video.width ?? 1920}×
                {video.height ?? 1080}
              </strong>
              <span>
                {videoProviderLabel(video)} · {video.narrationVoice ?? "中文旁白"}
              </span>
            </>
          ) : source === "bilibili" && bilibili ? (
            <>
              <strong>B 站播放器作为主源</strong>
              <span>若嵌入加载失败或离线，可切换到本机缓存视频。</span>
            </>
          ) : (
            <>
              <strong>本机按需生成</strong>
              <span>1080p / 30fps / H.264 + AAC，带逐句旁白与同步字幕。</span>
            </>
          )}
        </div>
        <div className="video-modal-actions">
          {source === "bilibili" && bilibili && (
            <button
              className="button secondary-button"
              type="button"
              onClick={() => setSource("local")}
            >
              嵌入失败？切到本机视频
            </button>
          )}
          {(!video || source === "local") && (
            <button
              className="button secondary-button"
              type="button"
              onClick={() => void renderLocal()}
              disabled={rendering}
            >
              {rendering ? "正在生成…" : video ? "重新生成" : "生成并缓存"}
            </button>
          )}
          {bilibili && (
            <a
              className="button secondary-button"
              href={`https://www.bilibili.com/video/${bilibili.bvid}`}
              target="_blank"
              rel="noreferrer"
            >
              在 B 站打开
              <Icon name="external" size={14} />
            </a>
          )}
        </div>
      </div>
      {message && <p className="form-message video-modal-message">{message}</p>}
      {storyboard.length > 0 && (
        <div className="storyboard-grid">
          {storyboard.map((scene) => (
            <div key={scene.key}>
              <span>{scene.time}</span>
              <strong>{scene.visual}</strong>
              <p>{scene.narration}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
