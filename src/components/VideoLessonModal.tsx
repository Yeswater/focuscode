import { useEffect, useState } from "react";
import {
  bilibiliEmbedUrl,
  getBilibiliVideo,
} from "../data/bilibiliVideos";
import {
  mediaVideoUrl,
  requestVideoRender,
  resolveVideoUrl,
  videoProviderLabel,
} from "../lib/video-client";
import type { Topic, VideoAsset } from "../types";
import { Icon } from "./Icon";

type VideoLessonModalProps = {
  topic: Topic;
  video?: VideoAsset;
  onClose: () => void;
  onRendered: (video: VideoAsset) => void;
};

export function VideoLessonModal({
  topic,
  video,
  onClose,
  onRendered,
}: VideoLessonModalProps) {
  const bilibili = getBilibiliVideo(topic.id);
  const [source, setSource] = useState<"bilibili" | "local">(
    bilibili && navigator.onLine ? "bilibili" : "local",
  );
  const [rendering, setRendering] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [localUrl, setLocalUrl] = useState<string | null>(() =>
    video ? mediaVideoUrl(video.filename) : null,
  );

  useEffect(() => {
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") onClose();
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [onClose]);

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
    <div
      className="modal-backdrop visual-backdrop"
      role="presentation"
      onMouseDown={onClose}
    >
      <section
        className="video-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="video-lesson-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="visual-modal-head">
          <div>
            <span className="eyebrow">逐题视频讲解 · 优先 B 站播放 · 本机离线兜底</span>
            <h2 id="video-lesson-title">{topic.title}</h2>
            <p>
              {topic.pattern} · #{topic.questionNumber} · {topic.difficulty}
              {bilibili ? ` · B 站 ${bilibili.bvid}` : " · 暂未配置 BV 号"}
            </p>
          </div>
          <div className="visual-head-actions">
            {bilibili && (
              <a
                className="button secondary-button"
                href={`https://www.bilibili.com/video/${bilibili.bvid}`}
                target="_blank"
                rel="noreferrer"
              >
                在 B 站打开
                <Icon name="external" size={15} />
              </a>
            )}
            <button
              className="icon-button"
              type="button"
              onClick={onClose}
              aria-label="关闭视频讲解"
            >
              <Icon name="close" />
            </button>
          </div>
        </header>

        <div className="video-modal-tabs">
          <button
            type="button"
            className={source === "bilibili" ? "is-active" : ""}
            disabled={!bilibili}
            onClick={() => setSource("bilibili")}
          >
            B 站在线播放
            <small>{bilibili ? "主播放源" : "待回填 BV 号"}</small>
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
              <Icon name="play" size={30} />
              <strong>这道题还没有本机缓存视频</strong>
              <span>点击下方按钮生成六阶段讲解：目标、模型、状态推演、Java 映射、易错点、复盘。</span>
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

        <footer className="video-modal-foot">
          <div>
            {video && source === "local" ? (
              <>
                <strong>{video.durationSeconds}s · {video.width ?? 1920}×{video.height ?? 1080}</strong>
                <span>{videoProviderLabel(video)} · {video.narrationVoice ?? "中文旁白"}</span>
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
          </div>
        </footer>
        {message && <p className="form-message video-modal-message">{message}</p>}
      </section>
    </div>
  );
}
