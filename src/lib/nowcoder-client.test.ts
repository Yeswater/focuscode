import assert from "node:assert/strict";
import test from "node:test";
import {
  extractJavaTemplateFromHtml,
  extractNowCoderPageInfo,
  extractNowCoderStatementHtml,
  filterNowCoderQuestions,
  nowCoderDifficultyLabel,
  nowCoderDifficultyTone,
  parseNowCoderCatalog,
  parseNowCoderCodePayload,
  parseNowCoderFavoriteStatus,
  parseNowCoderKnowledge,
  parseNowCoderProblemDetail,
  parseNowCoderSubmissionHistory,
  parseNowCoderTopicQuestionPage,
} from "./nowcoder-client";

const htmlFixture = `<!doctype html>
<html><body>
  <div style="position:absolute;top:-1000000px;left:-1000000px;">
    <p>给定一个单链表的头结点。</p>
    <div class="question-oi">
      <div class="question-oi-bd"><pre>{1,2,3}</pre></div>
    </div>
  </div>
  <div style="position:absolute;top:-9999999px;left:-999999px;">
    <div>模板容器</div>
  </div>
  <textarea id="javaTpl" style="display:none;" disabled>import java.util.*;
public class Solution {
    public List&lt;Integer&gt; reverse(ListNode head) { return null; }
}</textarea>
  <script>
    window.pageInfo = {
      questionTitle: '\\u53CD\\u8F6C\\u94FE\\u8868',
      questionId: '23286',
      problemId: '3725',
      uuid: '75e878df47f24fdc9dc3e400ec6058ca',
      difficulty_var: '2',
      tpId: '295',
      tqId: '40159'
    };
  </script>
</body></html>`;

test("parseNowCoderCatalog 过滤 AI 新题型并保留完整题单树", () => {
  const catalog = parseNowCoderCatalog({
    code: 0,
    data: {
      lastTopicId: 295,
      menu: [
        {
          name: "AI新题型篇",
          list: [
            { name: "AI Coding", topic: -9001, type: "ai-coding", source: "aiCoding" },
            { name: "AI产运", topic: -9002, type: "ai-question", source: "aiQuestion" },
            { name: "提示词题", topic: 408, source: "prompt" },
          ],
        },
        {
          name: "算法笔面试篇",
          list: [
            { name: "面试TOP101", topic: 295, pid: 520, type: "tree" },
            { name: "笔试大厂真题", topic: 182 },
            { name: "SQL进阶", topic: 341, pid: 846, type: "tree", isMember: true },
          ],
        },
      ],
    },
  });

  assert.deepEqual(
    catalog.groups.map((group) => group.name),
    ["算法笔面试篇"],
  );
  assert.equal(catalog.topics.length, 3);
  assert.equal(catalog.defaultTopicId, 295);
  assert.deepEqual(catalog.topics[0], {
    id: 295,
    name: "面试TOP101",
    group: "算法笔面试篇",
    kind: "tree",
    pid: 520,
    type: "tree",
    source: null,
    memberLevel: 0,
    memberOnly: false,
    tips: null,
  });
  assert.equal(catalog.topics[1].kind, "list");
  assert.equal(catalog.topics[1].pid, null);
  assert.equal(catalog.topics[2].memberOnly, true);
});

test("parseNowCoderKnowledge 兼容 Uuid 拼写、会员标记、三态进度与难度", () => {
  const knowledge = parseNowCoderKnowledge({
    success: true,
    code: 0,
    data: [
      {
        id: 522,
        name: "链表",
        internal: [
          {
            id: 533,
            name: "链表",
            taQuestionList: [
              {
                questionId: 23286,
                questionTitle: "反转链表",
                questionNo: "BM1",
                codingProblemId: 3725,
                topicId: 295,
                tqId: 40159,
                difficulty: 2,
                acceptRate: "40.44",
                questionUuid: "uuid-a",
                accept: null,
                isMember: false,
              },
              {
                questionId: 654,
                questionTitle: "区间反转",
                questionNo: "BM2",
                difficulty: 3,
                acceptRate: 28.7,
                questionUUid: "uuid-b",
                accept: true,
                memberLevel: 1,
              },
              {
                questionId: 722,
                questionTitle: "K 个一组翻转",
                questionNumber: 3,
                difficulty: 5,
                questionUUid: "uuid-c",
                accept: false,
              },
            ],
          },
        ],
      },
    ],
  });

  assert.equal(knowledge.total, 3);
  assert.equal(knowledge.sections.length, 1);
  const questions = knowledge.sections[0].children[0].questions;
  assert.equal(questions[0].uuid, "uuid-a");
  assert.equal(questions[0].status, "todo");
  assert.equal(questions[0].accept, null);
  assert.equal(questions[0].acceptRate, 40.44);
  assert.equal(questions[0].codingProblemId, 3725);
  assert.equal(questions[0].tpId, 295);
  assert.deepEqual(questions[0].tags, ["链表"]);
  assert.equal(questions[1].uuid, "uuid-b");
  assert.equal(questions[1].status, "solved");
  assert.equal(questions[1].memberOnly, true);
  assert.equal(questions[1].difficultyLabel, "中等");
  assert.equal(questions[2].status, "attempted");
  assert.equal(questions[2].number, "3");
  assert.equal(questions[2].difficultyLabel, "困难");
  assert.equal(nowCoderDifficultyLabel(1), "入门");
  assert.equal(nowCoderDifficultyLabel(4), "较难");
  assert.equal(nowCoderDifficultyTone(2), "easy");
  assert.equal(nowCoderDifficultyTone(3), "medium");
  assert.equal(nowCoderDifficultyTone(5), "hard");

  const filtered = filterNowCoderQuestions(questions, {
    search: "反转",
    difficulty: 3,
  });
  assert.deepEqual(
    filtered.map((question) => question.questionId),
    [654],
  );
});

test("parseNowCoderTopicQuestionPage 保留服务端总分页信息", () => {
  const page = parseNowCoderTopicQuestionPage(
    {
      code: 0,
      data: {
        totalCount: 4531,
        totalPage: 91,
        questions: [
          {
            questionId: 1,
            questionTitle: "两数之和",
            questionNo: "1",
            difficulty: 2,
            questionUUid: "uuid-1",
            acceptRate: 50.2,
          },
        ],
      },
    },
    182,
  );

  assert.equal(page.total, 4531);
  assert.equal(page.totalPage, 91);
  assert.equal(page.pageSize, 50);
  assert.equal(page.questions[0].topicId, 182);
  assert.equal(page.questions[0].tpId, 182);
});

test("牛客 SSR 解析只截取隐藏题面并保留嵌套 div、页面信息和 Java 模板", () => {
  const statement = extractNowCoderStatementHtml(htmlFixture);
  assert.match(statement, /给定一个单链表的头结点/);
  assert.match(statement, /<pre>\{1,2,3\}<\/pre>/);
  assert.doesNotMatch(statement, /模板容器/);

  const pageInfo = extractNowCoderPageInfo(htmlFixture);
  assert.deepEqual(pageInfo, {
    questionId: 23286,
    problemId: 3725,
    uuid: "75e878df47f24fdc9dc3e400ec6058ca",
    title: "反转链表",
    difficulty: 2,
    tpId: 295,
    tqId: 40159,
  });

  const javaTemplate = extractJavaTemplateFromHtml(htmlFixture);
  assert.match(javaTemplate, /List<Integer>/);
  assert.match(javaTemplate, /public class Solution/);
});

test("parseNowCoderProblemDetail 合并结构化样例、限制和 Java 模板", () => {
  const detail = parseNowCoderProblemDetail(
    {
      code: 0,
      data: {
        id: "23286",
        difficulty: 2,
        favorite: true,
        codingInfo: {
          timeLimit: 1,
          memoryLimit: 256,
          inputDesc: "输入一个链表",
          outputDesc: "输出反转后的链表",
          codingHint: "注意空链表",
          samples: [
            {
              index: "1",
              input: "{1,2,3}",
              output: "{3,2,1}",
              note: "说明文本",
            },
          ],
          supportLanguages: [
            { langId: 4, langName: "Java", template: "public class Solution {}" },
            { langId: 2, langName: "C++", template: "class Solution {};" },
          ],
        },
      },
    },
    htmlFixture,
    {
      uuid: "75e878df47f24fdc9dc3e400ec6058ca",
      questionId: 23286,
      title: "反转链表",
      number: "BM1",
      difficulty: 2,
      topicId: 295,
      tpId: 295,
      tqId: 40159,
      tags: ["链表"],
    },
  );

  assert.equal(detail.problemId, 3725);
  assert.equal(detail.title, "反转链表");
  assert.equal(detail.selectedLanguage?.id, 4);
  assert.equal(detail.javaTemplate, "public class Solution {}");
  assert.deepEqual(detail.samples, [
    { index: "1", input: "{1,2,3}", output: "{3,2,1}", note: "说明文本" },
  ]);
  assert.equal(detail.timeLimit, 1);
  assert.equal(detail.memoryLimit, 256);
  assert.equal(detail.memberOnly, false);
  assert.equal(detail.favorite, true);
  assert.equal(detail.externalUrl, "https://www.nowcoder.com/practice/75e878df47f24fdc9dc3e400ec6058ca?tpId=295&tqId=40159");
  assert.match(detail.statementHtml, /给定一个单链表的头结点/);
  assert.deepEqual(detail.tags, ["链表"]);

  const memberDetail = parseNowCoderProblemDetail(
    { code: 0, data: { id: "654", codingInfo: {} } },
    "",
    {
      uuid: "uuid-member",
      questionId: 654,
      title: "会员题",
      memberOnly: true,
    },
  );
  assert.equal(memberDetail.memberOnly, true);
  assert.equal(memberDetail.statementHtml, "");
  assert.equal(memberDetail.selectedLanguage, null);
});

test("最近代码兼容纯字符串、对象和 JSON 字符串", () => {
  assert.deepEqual(
    parseNowCoderCodePayload({
      code: 0,
      data: { content: "class Solution {}", submissionId: "88", langName: "Java" },
    }),
    {
      code: "class Solution {}",
      submissionId: "88",
      language: "Java",
      createdAt: null,
    },
  );

  const parsed = parseNowCoderCodePayload({
    data: {
      content: JSON.stringify({
        code: "public class Solution { }",
        language: 4,
      }),
    },
  });
  assert.equal(parsed.code, "public class Solution { }");
  assert.equal(parsed.language, "Java");

  assert.deepEqual(parseNowCoderCodePayload({ data: null }), {
    code: null,
    submissionId: null,
    language: null,
    createdAt: null,
  });
});

test("提交历史兼容多种包装、状态文案与秒/毫秒时间戳", () => {
  const records = parseNowCoderSubmissionHistory({
    code: 0,
    data: {
      list: [
        {
          id: 123,
          status: 5,
          statusDesc: "通过全部用例",
          languageName: "Java",
          createTime: 1760000000000,
          timeConsumption: 12,
          memoryConsumption: 3400,
          content: "class Solution {}",
        },
        {
          submissionId: "s2",
          judgeStatus: 4,
          langName: "Java",
          submitTime: 1760000000,
        },
      ],
    },
  });

  assert.equal(records.length, 2);
  assert.equal(records[0].passed, true);
  assert.equal(records[0].verdict, "通过全部用例");
  assert.equal(records[0].timeConsumption, 12);
  assert.equal(records[0].memoryConsumption, 3400);
  assert.equal(records[0].code, "class Solution {}");
  assert.equal(records[1].passed, false);
  assert.equal(records[1].verdict, "答案错误");
  assert.equal(records[1].createdAt, 1760000000000);
  assert.equal(records[1].language, "Java");
});

test("收藏状态兼容 boolean、数值与嵌套 data", () => {
  assert.equal(parseNowCoderFavoriteStatus({ data: true }), true);
  assert.equal(parseNowCoderFavoriteStatus({ code: 0, data: { isFollow: 1 } }), true);
  assert.equal(parseNowCoderFavoriteStatus({ data: { following: false } }), false);
  assert.equal(parseNowCoderFavoriteStatus({ data: { followed: "0" } }), false);
  assert.equal(parseNowCoderFavoriteStatus({ data: null }), false);
});
