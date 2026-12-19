import assert from "node:assert/strict";
import test from "node:test";
import {
  addArchivedSolutionNote,
  collectAiSolutionNotes,
  collectArchivedSolutionNotes,
  createArchivedSolutionNote,
  normalizeArchivedNotes,
  normalizeSolutionAssets,
  removeArchivedSolutionNote,
  solutionNoteStorageKeys,
  updateArchivedSolutionNote,
} from "./solution-notes";

const diagram = {
  title: "第 1 步",
  xml: '<?xml version="1.0"?><mxfile><diagram name="x"><mxGraphModel><root><mxCell id="0"/></root></mxGraphModel></diagram></mxfile>',
};

const pngDataUrl =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M/wHwAF/gL+X8iKAAAAAElFTkSuQmCC";

test("normalizeArchivedNotes drops corrupt entries and keeps linked diagrams", () => {
  const normalized = normalizeArchivedNotes({
    "reverse-linked-list": [
      {
        id: "n1",
        title: " 反转链表 · 解法笔记 ",
        content: "先保存 next，再改 cur.next。",
        diagrams: [diagram, { title: "坏图", xml: "<svg/>" }, null],
        createdAt: 123,
        sessionId: "session_12345678",
      },
      { id: "blank", content: "   " },
      { id: "no-content" },
      "junk",
    ],
    "two-sum": "not-an-array",
    empty: [{ id: "x", content: "" }],
  });
  assert.deepEqual(Object.keys(normalized), ["reverse-linked-list"]);
  const notes = normalized["reverse-linked-list"];
  assert.equal(notes.length, 1);
  assert.equal(notes[0].topicId, "reverse-linked-list");
  assert.equal(notes[0].title, "反转链表 · 解法笔记");
  assert.equal(notes[0].diagrams.length, 1);
  assert.equal(notes[0].diagrams[0].title, "第 1 步");
  assert.equal(notes[0].sessionId, "session_12345678");
  assert.equal(notes[0].createdAt, 123);
  assert.deepEqual(normalizeArchivedNotes(null), {});
  assert.deepEqual(normalizeArchivedNotes([]), {});
});

test("archived notes are added newest-first per topic and can be removed", () => {
  const first = createArchivedSolutionNote({
    topicId: "reverse-linked-list",
    title: "  ",
    content: "  一条笔记  ",
    diagrams: [diagram],
    sessionId: "session_12345678",
  });
  assert.equal(first.title, "解法笔记");
  assert.equal(first.content, "一条笔记");
  assert.equal(first.diagrams.length, 1);
  assert.equal(first.topicId, "reverse-linked-list");

  const withFirst = addArchivedSolutionNote({}, first);
  const second = createArchivedSolutionNote({
    topicId: "reverse-linked-list",
    title: "第二条",
    content: "另一条笔记",
  });
  const withBoth = addArchivedSolutionNote(withFirst, second);
  assert.deepEqual(
    withBoth["reverse-linked-list"].map((note) => note.title),
    ["第二条", "解法笔记"],
  );

  const afterDelete = removeArchivedSolutionNote(
    withBoth,
    "reverse-linked-list",
    second.id,
  );
  assert.deepEqual(
    afterDelete["reverse-linked-list"].map((note) => note.id),
    [first.id],
  );
  assert.deepEqual(
    removeArchivedSolutionNote(afterDelete, "reverse-linked-list", first.id),
    {},
  );
  assert.throws(
    () =>
      createArchivedSolutionNote({
        topicId: "reverse-linked-list",
        title: "空",
        content: "   ",
      }),
    /缺少题目或内容/,
  );
});

test("linked solution notes cover local, LeetCode remote and NowCoder keys", () => {
  assert.deepEqual(
    solutionNoteStorageKeys({
      topicId: " two-sum ",
      leetcodeSlug: " two-sum ",
      nowcoderUuid: " nc-uuid ",
    }),
    [
      "leetcode:two-sum",
      "nowcoder:nc-uuid",
      "two-sum",
      "remote:two-sum",
    ],
  );
  assert.deepEqual(solutionNoteStorageKeys({}), []);

  const local = createArchivedSolutionNote({
    topicId: "two-sum",
    title: "本地题解",
    content: "哈希表",
  });
  const remote = createArchivedSolutionNote({
    topicId: "remote:two-sum",
    title: "远端题解",
    content: "双指针",
  });
  const nowcoder = createArchivedSolutionNote({
    topicId: "nowcoder:nc-uuid",
    title: "牛客题解",
    content: "栈",
  });
  const archivedNotes = {
    [local.topicId]: [{ ...local, createdAt: 100 }],
    [remote.topicId]: [{ ...remote, createdAt: 300 }],
    [nowcoder.topicId]: [{ ...nowcoder, createdAt: 200 }],
  };

  const linked = collectArchivedSolutionNotes(
    archivedNotes,
    solutionNoteStorageKeys({
      topicId: "two-sum",
      leetcodeSlug: "two-sum",
    }),
  );
  assert.deepEqual(
    linked.map((note) => note.title),
    ["远端题解", "本地题解"],
  );
  assert.equal(
    collectArchivedSolutionNotes(
      archivedNotes,
      solutionNoteStorageKeys({ nowcoderUuid: "nc-uuid" }),
    )[0].title,
    "牛客题解",
  );

  const duplicated = {
    ...archivedNotes,
    "remote:two-sum": [{ ...remote, id: local.id, createdAt: 500 }],
  };
  assert.equal(
    collectArchivedSolutionNotes(
      duplicated,
      solutionNoteStorageKeys({
        topicId: "two-sum",
        leetcodeSlug: "two-sum",
      }),
    ).filter((note) => note.id === local.id).length,
    1,
  );
});

test("solution assets only accept saved png paths and data urls", () => {
  const valid = {
    path: "assets/diagram-01-01.png",
    mimeType: "image/png",
    dataUrl: pngDataUrl,
    title: "  哈希表演化  ",
    diagramIndex: 0,
    pageIndex: 0,
  };
  const normalized = normalizeSolutionAssets([
    valid,
    { ...valid, title: "重复路径" },
    { ...valid, path: "../secret.png" },
    { ...valid, path: "assets/a.svg" },
    { ...valid, path: "assets/x.png", dataUrl: "data:image/svg+xml;base64,PHN2Zz4=" },
    { ...valid, path: "assets/y.png", mimeType: "image/jpeg" },
    null,
  ]);
  assert.equal(normalized.length, 1);
  assert.equal(normalized[0].title, "哈希表演化");
  assert.equal(normalized[0].path, "assets/diagram-01-01.png");
});

test("AI solution notes can be updated with png assets and exclude reflections", () => {
  const note = createArchivedSolutionNote({
    topicId: "leetcode:two-sum",
    kind: "ai",
    title: "两数之和 · AI 题解",
    content: "# 思路\n\n![哈希表](assets/diagram-01-01.png)",
    diagrams: [diagram],
    assets: [
      {
        path: "assets/diagram-01-01.png",
        mimeType: "image/png",
        dataUrl: pngDataUrl,
        title: "哈希表演化",
        diagramIndex: 0,
        pageIndex: 0,
      },
    ],
  });
  assert.equal(note.assets?.length, 1);
  assert.equal(note.kind, "ai");

  const withNote = addArchivedSolutionNote({}, note);
  const updated = updateArchivedSolutionNote(withNote, {
    ...note,
    content: "# 更新后的题解",
    assets: [],
    updatedAt: 1,
  });
  assert.equal(updated[note.topicId][0].content, "# 更新后的题解");
  assert.equal(updated[note.topicId][0].assets?.length, 0);
  assert.equal(updated[note.topicId][0].createdAt, note.createdAt);

  const reflection = createArchivedSolutionNote({
    topicId: "leetcode:two-sum",
    kind: "reflection",
    title: "复盘",
    content: "先保存 next",
  });
  const combined = {
    [note.topicId]: [reflection, note],
  };
  assert.deepEqual(
    collectAiSolutionNotes(combined, [note.topicId]).map((item) => item.id),
    [note.id],
  );
});
