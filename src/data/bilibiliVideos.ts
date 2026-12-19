export type BilibiliVideo = {
  bvid: string;
  title?: string;
  page?: number;
  durationSeconds?: number;
};

export const bilibiliVideos: Record<string, BilibiliVideo> = {
  // 人工上传后在这里回填：topicId: { bvid: "BV...", title: "..." }
};

export function getBilibiliVideo(topicId: string) {
  return bilibiliVideos[topicId];
}

export function bilibiliEmbedUrl(video: BilibiliVideo) {
  const params = new URLSearchParams({
    bvid: video.bvid,
    page: String(video.page ?? 1),
    high_quality: "1",
    danmaku: "0",
    autoplay: "0",
  });
  return `https://player.bilibili.com/player.html?${params.toString()}`;
}
