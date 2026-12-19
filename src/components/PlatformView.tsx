import { useEffect, useState } from "react";
import { topics } from "../data/topics";
import { createStudy } from "../lib/study";
import { proxyGet, proxyPost } from "../lib/platform";
import { isTauriRuntime } from "../lib/runtime";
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

type PlatformTab = "nowcoder" | "video";
type NowCoderState = {
  connected: boolean;
  paperId: string;
  userKey: string;
  apiKey: string;
  token: string;
  loading: boolean;
  judgeUrl: string | null;
  message: string | null;
};

const emptyNowCoder: NowCoderState = {
  connected: false,
  paperId: "",
  userKey: "",
  apiKey: "",
  token: "",
  loading: false,
  judgeUrl: null,
  message: null,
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
  const isDesktop = isTauriRuntime();
  const [tab, setTab] = useState<PlatformTab>("nowcoder");
  const [nowCoder, setNowCoder] = useState<NowCoderState>(emptyNowCoder);
  const [videoTopicId, setVideoTopicId] = useState(topics[0].id);
  const [videoLoading, setVideoLoading] = useState(false);
  const [videoMessage, setVideoMessage] = useState<string | null>(null);
  const [videoSrc, setVideoSrc] = useState<string | null>(null);

  useEffect(() => {
    if (isDesktop) return;
    let cancelled = false;
    void proxyGet<{ nowCoderConnected: boolean }>("/api/health")
      .then((payload) => {
        if (cancelled) return;
        setNowCoder((current) => ({
          ...current,
          connected: payload.nowCoderConnected,
        }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [isDesktop]);

  async function connectNowCoder(event: React.FormEvent) {
    event.preventDefault();
    setNowCoder((current) => ({ ...current, loading: true, message: null }));
    try {
      await proxyPost("/api/nowcoder/connect", {
        apiKey: nowCoder.apiKey,
        token: nowCoder.token,
      });
      setNowCoder((current) => ({
        ...current,
        connected: true,
        loading: false,
        apiKey: "",
        token: "",
        message: "已保存企业 API 凭据，仅保存在本机。",
      }));
    } catch (error) {
      setNowCoder((current) => ({
        ...current,
        loading: false,
        message: error instanceof Error ? error.message : String(error),
      }));
    }
  }

  async function disconnectNowCoder() {
    await proxyPost("/api/nowcoder/disconnect", {});
    setNowCoder(emptyNowCoder);
  }

  async function getNowCoderJudgeUrl(event: React.FormEvent) {
    event.preventDefault();
    setNowCoder((current) => ({
      ...current,
      loading: true,
      judgeUrl: null,
      message: null,
    }));
    try {
      const payload = await proxyPost<{ url: string }>(
        "/api/nowcoder/judge-url",
        { paperId: nowCoder.paperId, userKey: nowCoder.userKey },
      );
      setNowCoder((current) => ({
        ...current,
        loading: false,
        judgeUrl: payload.url,
      }));
    } catch (error) {
      setNowCoder((current) => ({
        ...current,
        loading: false,
        message: error instanceof Error ? error.message : String(error),
      }));
    }
  }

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
          <span className="eyebrow">牛客企业 API 与视频工坊</span>
          <h1>平台工具与讲解工坊</h1>
          <p className="page-lead">
            牛客判题链接与本地讲解视频；LeetCode 题库已独立为左侧入口。
          </p>
        </div>
      </header>

      <div className="platform-tabs" role="tablist" aria-label="外部平台功能">
        <button
          type="button"
          role="tab"
          aria-selected={tab === "nowcoder"}
          className={tab === "nowcoder" ? "is-active" : ""}
          onClick={() => setTab("nowcoder")}
        >
          <span>牛</span>
          牛客企业 API
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === "video"}
          className={tab === "video" ? "is-active" : ""}
          onClick={() => setTab("video")}
        >
          <span>▶</span>
          讲解视频工坊
        </button>
      </div>

      {tab === "nowcoder" && (
        <section className="platform-content nowcoder-grid">
          <article className="auth-card panel">
            <span className="eyebrow">牛客企业 API</span>
            <h2>{nowCoder.connected ? "生成免登录判题链接" : "连接企业版凭据"}</h2>
            {!nowCoder.connected ? (
              <form onSubmit={connectNowCoder}>
                <label htmlFor="nc-api">企业版 apiKey</label>
                <input
                  id="nc-api"
                  value={nowCoder.apiKey}
                  onChange={(event) =>
                    setNowCoder((current) => ({ ...current, apiKey: event.target.value }))
                  }
                  autoComplete="off"
                />
                <label htmlFor="nc-token">Bearer token</label>
                <input
                  id="nc-token"
                  type="password"
                  value={nowCoder.token}
                  onChange={(event) =>
                    setNowCoder((current) => ({ ...current, token: event.target.value }))
                  }
                  autoComplete="new-password"
                />
                <p className="form-help">
                  来自 hr.nowcoder.com 企业版。凭据只写入 .focuscode-nowcoder.local.json（0600），不会上传。
                </p>
                <button
                  className="button primary-button"
                  type="submit"
                  disabled={
                    nowCoder.loading ||
                    !nowCoder.apiKey.trim() ||
                    !nowCoder.token.trim()
                  }
                >
                  {nowCoder.loading ? "正在连接..." : "保存并连接"}
                </button>
              </form>
            ) : (
              <form onSubmit={getNowCoderJudgeUrl}>
                <label htmlFor="nc-paper">paperId（试卷 ID）</label>
                <input
                  id="nc-paper"
                  value={nowCoder.paperId}
                  onChange={(event) =>
                    setNowCoder((current) => ({ ...current, paperId: event.target.value }))
                  }
                />
                <label htmlFor="nc-user">userKey（考生编号）</label>
                <input
                  id="nc-user"
                  value={nowCoder.userKey}
                  onChange={(event) =>
                    setNowCoder((current) => ({ ...current, userKey: event.target.value }))
                  }
                />
                <div className="form-button-row">
                  <button
                    className="button primary-button"
                    type="submit"
                    disabled={
                      nowCoder.loading ||
                      !nowCoder.paperId.trim() ||
                      !nowCoder.userKey.trim()
                    }
                  >
                    获取免登录判题链接
                  </button>
                  <button
                    className="button secondary-button"
                    type="button"
                    onClick={() => void disconnectNowCoder()}
                  >
                    断开
                  </button>
                </div>
                {nowCoder.judgeUrl && (
                  <a className="judge-link" href={nowCoder.judgeUrl} target="_blank" rel="noreferrer">
                    打开平台判题页
                    <Icon name="external" size={15} />
                  </a>
                )}
              </form>
            )}
            {nowCoder.message && (
              <p className={`form-message ${nowCoder.connected ? "success" : "error"}`}>
                {nowCoder.message}
              </p>
            )}
          </article>
          <aside className="external-entry-card">
            <span className="eyebrow">合规回源</span>
            <h3>题目始终在原平台完成</h3>
            <p>
              FocusCode 不抓取、不转存牛客题面。企业 API 只用于官方免登录判题链接。
            </p>
            <a href="https://www.nowcoder.com/links?type=algorithm" target="_blank" rel="noreferrer">
              <strong>牛客算法题库</strong>
              <span>去原平台选题 <Icon name="external" size={15} /></span>
            </a>
            <a href="https://www.nowcoder.com/practice" target="_blank" rel="noreferrer">
              <strong>牛客在线编程</strong>
              <span>进入练习页 <Icon name="external" size={15} /></span>
            </a>
          </aside>
        </section>
      )}

      {tab === "video" && (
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
      )}
    </main>
  );
}
