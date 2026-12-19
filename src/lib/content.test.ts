import assert from "node:assert/strict";
import test from "node:test";
import { hot200Problems, hot200StageMeta } from "../data/hot200";
import { topics } from "../data/topics";
import { visualTutorials } from "../data/visualTutorials";
import { buildDrawioXml, suggestsDrawioFilename } from "./drawio";
import {
  parseStoryboard,
  sanitizeSpeechText,
} from "../../server/video-renderer";
import { createLesson } from "../../server/video-lesson";
import { renderLessonFrame } from "../../server/video-scene";

test("Hot 200 包含 200 个连续且唯一的训练条目", () => {
  assert.equal(hot200Problems.length, 200);
  assert.deepEqual(
    hot200Problems.map((problem) => problem.rank),
    Array.from({ length: 200 }, (_, index) => index + 1),
  );
  assert.equal(
    new Set(hot200Problems.map((problem) => problem.questionNumber)).size,
    200,
  );
  assert.equal(
    new Set(hot200Problems.map((problem) => problem.slug)).size,
    200,
  );
  assert.equal(
    hot200Problems.every(
      (problem) =>
        problem.title.length > 0 &&
        problem.titleEn.length > 0 &&
        problem.tags.length > 0,
    ),
    true,
  );
});

test("Hot 200 五个阶段题量准确，付费题同样支持本地手撕", () => {
  const expected: Record<string, number> = {
    入门: 30,
    基础: 45,
    提升: 55,
    强化: 50,
    冲刺: 20,
  };

  for (const item of hot200StageMeta) {
    assert.equal(
      hot200Problems.filter((problem) => problem.stage === item.name).length,
      expected[item.name],
    );
  }
  const paidProblems = hot200Problems.filter((problem) => problem.paidOnly);
  assert.equal(paidProblems.length, 4);
  assert.equal(paidProblems.every((problem) => problem.localTopicId), true);
});

test("Hot 200 的 200 道题本地映射全部有效", () => {
  const topicIds = new Set(topics.map((topic) => topic.id));
  const localProblems = hot200Problems.filter(
    (problem) => problem.localTopicId,
  );
  assert.equal(localProblems.length, 200);
  assert.equal(topics.length, 200);
  assert.equal(new Set(topics.map((topic) => topic.id)).size, 200);
  assert.equal(
    localProblems.every(
      (problem) =>
        problem.localTopicId !== undefined &&
        topicIds.has(problem.localTopicId),
    ),
    true,
  );
  assert.equal(
    topics.every(
      (topic) =>
        topic.judge !== undefined &&
        (topic.tests?.length ?? 0) >= 1 &&
        /class /.test(topic.canonicalSolution) &&
        /public /.test(topic.canonicalSolution),
    ),
    true,
  );
});

test("每道本地题都有四章逐题图文教程与 Java 示例", () => {
  assert.equal(visualTutorials.length, 200);
  assert.deepEqual(
    visualTutorials.map((tutorial) => tutorial.topicId).sort(),
    topics.map((topic) => topic.id).sort(),
  );

  for (const tutorial of visualTutorials) {
    assert.equal(tutorial.chapters.length, 4, tutorial.topicId);
    assert.equal(tutorial.codeLanguage, "Java", tutorial.topicId);
    assert.ok(tutorial.chapters.some((chapter) => chapter.code?.includes("class ")), tutorial.topicId);
    for (const chapter of tutorial.chapters) {
      assert.equal(chapter.nodes.length, 4, `${tutorial.topicId}/${chapter.id}`);
      assert.equal(chapter.steps.length, 3, `${tutorial.topicId}/${chapter.id}`);
      assert.ok(chapter.insight.length > 0);
      assert.equal(new Set(chapter.nodes.map((node) => node.id)).size, 4);
    }
  }
});

test("draw.io 导出为每个教程生成四页标准 mxfile", () => {
  for (const tutorial of visualTutorials) {
    const xml = buildDrawioXml(tutorial);
    assert.match(xml, /^<\?xml version="1\.0" encoding="UTF-8"\?>/);
    assert.match(xml, /<mxfile\b[^>]*host="app\.diagrams\.net"/);
    assert.equal((xml.match(/<diagram\b/g) ?? []).length, 4);
    assert.equal((xml.match(/<mxGraphModel\b/g) ?? []).length, 4);
    assert.match(xml, /<\/mxfile>$/);
    assert.match(suggestsDrawioFilename(tutorial), /\.drawio$/);
  }
});

test("视频分镜解析保留时间、画面和旁白", () => {
  const scenes = parseStoryboard(`
| 时间 | 画面 | 旁白 |
|---|---|---|
| 00:00-00:20 | 展示题目 | 先别急着写代码。 |
| 00:20-01:00 | 展示信号 | 看到重复查询，想到哈希表。 |
`);
  assert.equal(scenes.length, 2);
  assert.deepEqual(scenes[1], {
    time: "00:20-01:00",
    visual: "展示信号",
    narration: "看到重复查询，想到哈希表。",
  });
});

test("TTS 文本会清理 Markdown 并自然读出复杂度", () => {
  assert.equal(
    sanitizeSpeechText("**时间** `O(n log n)`，O(1) 空间\n# 总结"),
    "时间 大 O n log n ，大 O 1 空间 总结",
  );
});

test("200 道本地题都会生成六阶段教学视频脚本", () => {
  for (const topic of topics) {
    const lesson = createLesson(topic);
    assert.equal(lesson.scenes.length, 6, topic.id);
    assert.deepEqual(
      lesson.scenes.map((scene) => scene.phase),
      ["先看目标", "建立模型", "跟着状态走", "映射到代码", "写前防线", "30 秒复盘"],
    );
    assert.equal(
      lesson.scenes.every(
        (scene) =>
          scene.beats.length > 0 &&
          scene.beats.every(
            (beat) =>
              beat.spoken.length > 0 &&
              beat.caption.length > 0 &&
              beat.aside.length > 0,
          ),
      ),
      true,
      topic.id,
    );
    const trace = lesson.scenes.find((scene) => scene.id === "trace");
    assert.ok(trace);
    assert.equal(trace.beats.length, 4);
    assert.ok("states" in trace.visual);
    assert.ok(trace.visual.states.length >= 4);
  }
});

test("视频关键帧固定为 1080p 且不包含未解析状态", () => {
  for (const topic of topics) {
    const lesson = createLesson(topic);
    const scenes = lesson.scenes.map((scene, index) => ({
      start: index * 8,
      end: (index + 1) * 8,
      beats: scene.beats.map((_, beat) => ({
        start: (beat * 8) / scene.beats.length,
        end: ((beat + 1) * 8) / scene.beats.length,
      })),
    }));
    const timeline = {
      duration: scenes.length * 8,
      scenes,
    };
    for (let sceneIndex = 0; sceneIndex < lesson.scenes.length; sceneIndex++) {
      const scene = lesson.scenes[sceneIndex];
      const svg = renderLessonFrame(lesson, timeline, sceneIndex * 8 + 3);
      assert.match(svg, /width="1920" height="1080" viewBox="0 0 1920 1080"/);
      assert.equal(svg.includes(scene.title.slice(0, 2)), true, topic.id);
      assert.doesNotMatch(svg, /\b(?:undefined|NaN)\b/);
      assert.match(svg, /<svg\b/);
      assert.match(svg, /<\/svg>$/);
    }
  }
});
