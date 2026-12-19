import type { GeneratedStudy, Topic } from "../types";

export function createStudy(topic: Topic): GeneratedStudy {
  const base = topic.explanation.trim();
  const now = new Date();
  const topicKey = `${topic.title}｜${topic.tags.join("、")}｜${topic.difficulty}`;
  const explanation = [
    "## 30 秒先听懂",
    topic.hint,
    "",
    base,
    "",
    "## 面试怎么讲",
    ...topic.oralPitch.map((line, index) => `${index + 1}. ${line}`),
    "",
    "## 写前先确认",
    ...topic.clarifyQuestions.map((question) => `- ${question}`),
    "",
    "## 高频易错点",
    ...topic.pitfalls.map((pitfall) => `- ${pitfall}`),
  ].join("\n");

  const videoScript = [
    `# ${topic.title} · 3 分钟讲透`,
    "",
    "| 时间 | 画面 | 旁白 |",
    "|---|---|---|",
    `| 00:00-00:20 | 显示题目标签：${topicKey} | 先别急着写代码。这道题的关键是：${topic.hint} |`,
    `| 00:20-01:00 | 展示识别信号：${topic.recognitionCues.join("、")} | 看到这些信号，先联想到${topic.pattern}，再说清为什么适用。 |`,
    `| 01:00-01:50 | 逐行高亮参考答案 | ${topic.oralPitch.join(" ")} |`,
    `| 01:50-02:30 | 显示测试用例和结果 | 主动检查 ${topic.pitfalls[0] ?? "空输入、单元素、重复值"}。 |`,
    `| 02:30-03:00 | 显示复杂度和易错点 | 时间 ${topic.timeComplexity}，空间 ${topic.spaceComplexity}。先讲清思路，再写代码。 |`,
    "",
    "## 生成分镜素材",
    "- 关键句：" + topic.hint,
    "- 展示代码：见“标准答案”。",
    "- 录制建议：每段旁白先讲给一个初学者听，卡壳处就拆句。",
  ].join("\n");

  return {
    topicId: topic.id,
    explanation,
    videoScript,
    generatedAt: now.getTime(),
  };
}
