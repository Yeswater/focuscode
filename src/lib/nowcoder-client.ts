import { proxyGet, proxyGetText } from "./platform";
import { invokeNative, isTauriRuntime } from "./runtime";

export type NowCoderTopicKind = "tree" | "list";

export type NowCoderTopic = {
  id: number;
  name: string;
  group: string;
  kind: NowCoderTopicKind;
  pid: number | null;
  type: string | null;
  source: string | null;
  memberLevel: number;
  memberOnly: boolean;
  tips: string | null;
};

export type NowCoderTopicGroup = {
  name: string;
  topics: NowCoderTopic[];
};

export type NowCoderCatalog = {
  groups: NowCoderTopicGroup[];
  topics: NowCoderTopic[];
  defaultTopicId: number | null;
};

export type NowCoderAcceptStatus = "solved" | "attempted" | "todo";

export type NowCoderQuestion = {
  questionId: number;
  uuid: string;
  title: string;
  number: string;
  difficulty: number;
  difficultyLabel: string;
  tags: string[];
  acceptRate: number | null;
  accept: boolean | null;
  status: NowCoderAcceptStatus;
  memberOnly: boolean;
  memberLevel: number;
  topicId: number | null;
  tpId: number | null;
  tqId: number | null;
  codingProblemId: number | null;
};

export type NowCoderQuestionPage = {
  questions: NowCoderQuestion[];
  total: number;
  page: number;
  pageSize: number;
  totalPage: number;
};

export type NowCoderKnowledgeSection = {
  id: number | null;
  title: string;
  questions: NowCoderQuestion[];
  children: NowCoderKnowledgeSection[];
};

export type NowCoderKnowledge = {
  sections: NowCoderKnowledgeSection[];
  total: number;
};

export type NowCoderProblemTarget = {
  uuid: string;
  questionId: number;
  title: string;
  number?: string;
  difficulty?: number;
  memberOnly?: boolean;
  topicId?: number | null;
  tpId?: number | null;
  tqId?: number | null;
  codingProblemId?: number | null;
  tags?: string[];
};

export type NowCoderSample = {
  index: string;
  input: string;
  output: string;
  note: string;
};

export type NowCoderLanguage = {
  id: number;
  name: string;
  template: string;
};

export type NowCoderProblemDetail = {
  uuid: string;
  questionId: number;
  problemId: number | null;
  title: string;
  number: string;
  difficulty: number;
  difficultyLabel: string;
  tags: string[];
  statementHtml: string;
  externalUrl: string;
  timeLimit: number | null;
  memoryLimit: number | null;
  inputDesc: string | null;
  outputDesc: string | null;
  codingHint: string | null;
  samples: NowCoderSample[];
  languages: NowCoderLanguage[];
  javaTemplate: string;
  selectedLanguage: NowCoderLanguage | null;
  memberOnly: boolean;
  favorite: boolean | null;
  warning: string | null;
};

export type NowCoderPageInfo = {
  questionId: number | null;
  problemId: number | null;
  uuid: string | null;
  title: string | null;
  difficulty: number | null;
  tpId: number | null;
  tqId: number | null;
};

export type NowCoderCodeSnapshot = {
  code: string | null;
  submissionId: string | null;
  language: string | null;
  createdAt: number | null;
};

export type NowCoderSubmissionRecord = {
  id: string;
  verdict: string;
  passed: boolean | null;
  status: number | null;
  language: string;
  createdAt: number | null;
  timeConsumption: number | null;
  memoryConsumption: number | null;
  code: string | null;
};

export type NowCoderJudgeResult = {
  submissionId: string;
  status: number;
  finished: boolean;
  passed: boolean | null;
  verdict: string;
  output: string;
  rightCaseNum: number;
  allCaseNum: number;
  timeConsumption: number;
  memoryConsumption: number;
  isSelfTest: boolean;
  stdout: string;
  userOutput: string;
  expectedOutput: string;
  userInput: string;
};

export type NowCoderTopicQuestionsQuery = {
  topicId: number;
  page?: number;
  pageSize?: number;
  difficulty?: number | null;
  judgeStatus?: 1 | 2 | 3 | null;
  title?: string;
  order?: "questionId" | "difficulty" | "acceptRate" | "total" | "time";
  asc?: boolean;
};

export type NowCoderQuestionFilter = {
  search?: string;
  difficulty?: number | null;
  status?: NowCoderAcceptStatus | "";
};

export type NowCoderJudgeInput = {
  questionId: number;
  code: string;
  language: number;
  submitType: 1 | 2;
  selfInput?: string;
  selfOutput?: string;
};

type UnknownRecord = Record<string, unknown>;

function asRecord(value: unknown): UnknownRecord | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? (value as UnknownRecord)
    : null;
}

function asString(value: unknown): string {
  if (typeof value === "string") return value.trim();
  if (typeof value === "number" && Number.isFinite(value)) return String(value);
  return "";
}

function asFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function asBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number") {
    if (value === 1) return true;
    if (value === 0) return false;
    return null;
  }
  if (typeof value === "string") {
    const lower = value.trim().toLowerCase();
    if (["true", "1", "yes"].includes(lower)) return true;
    if (["false", "0", "no"].includes(lower)) return false;
  }
  return null;
}

function asPositiveInteger(value: unknown): number | null {
  const number = asFiniteNumber(value);
  if (number == null || number <= 0) return null;
  return Math.trunc(number);
}

function normalizeDifficulty(value: unknown, fallback = 3): number {
  const number = asFiniteNumber(value);
  if (number != null) {
    return Math.min(5, Math.max(1, Math.round(number)));
  }
  const text = asString(value).toLowerCase();
  if (["easy", "简单", "入门"].includes(text)) return text === "入门" ? 1 : 2;
  if (["medium", "中等", "较难"].includes(text)) return text === "较难" ? 4 : 3;
  if (["hard", "困难"].includes(text)) return 5;
  return fallback;
}

export function nowCoderDifficultyLabel(level: number): string {
  switch (Math.min(5, Math.max(1, Math.round(level)))) {
    case 1:
      return "入门";
    case 2:
      return "简单";
    case 3:
      return "中等";
    case 4:
      return "较难";
    default:
      return "困难";
  }
}

export function nowCoderDifficultyTone(
  level: number,
): "easy" | "medium" | "hard" {
  if (level <= 2) return "easy";
  if (level === 3) return "medium";
  return "hard";
}

function parseTagList(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const tags: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    const record = asRecord(item);
    const label =
      typeof item === "string"
        ? item.trim()
        : asString(record?.name ?? record?.title ?? record?.label);
    if (!label || seen.has(label)) continue;
    seen.add(label);
    tags.push(label);
  }
  return tags;
}

export function parseNowCoderCatalog(raw: unknown): NowCoderCatalog {
  const root = asRecord(raw);
  const data = asRecord(root?.data) ?? root;
  const menu = Array.isArray(data?.menu) ? data.menu : [];
  const groups: NowCoderTopicGroup[] = [];

  for (const groupRaw of menu) {
    const groupRecord = asRecord(groupRaw);
    if (!groupRecord) continue;
    const groupName = asString(groupRecord.name) || "其他题单";
    const list = Array.isArray(groupRecord.list) ? groupRecord.list : [];
    const topics: NowCoderTopic[] = [];

    for (const itemRaw of list) {
      const item = asRecord(itemRaw);
      if (!item) continue;
      const id = asPositiveInteger(item.topic ?? item.topicId ?? item.id);
      if (id == null) continue;
      const type = asString(item.type) || null;
      const source = asString(item.source) || null;
      if (
        type === "ai-coding" ||
        type === "ai-question" ||
        source === "prompt" ||
        source === "aiCoding" ||
        source === "aiQuestion"
      ) {
        continue;
      }
      const pid = asPositiveInteger(item.pid);
      const memberLevel =
        asFiniteNumber(item.memberLevel ?? item.member_level) ?? 0;
      const memberOnly =
        asBoolean(item.isMember) === true ||
        asBoolean(item.memberOnly) === true ||
        memberLevel > 0;
      topics.push({
        id,
        name: asString(item.name) || `题单 ${id}`,
        group: groupName,
        kind: type === "tree" && pid != null ? "tree" : "list",
        pid: type === "tree" ? pid : null,
        type,
        source,
        memberLevel,
        memberOnly,
        tips: asString(item.tips) || null,
      });
    }

    if (topics.length > 0) {
      groups.push({ name: groupName, topics });
    }
  }

  const topics = groups.flatMap((group) => group.topics);
  const lastTopicId = asPositiveInteger(data?.lastTopicId);
  let defaultTopicId =
    lastTopicId != null && topics.some((topic) => topic.id === lastTopicId)
      ? lastTopicId
      : null;
  if (
    defaultTopicId == null &&
    topics.some((topic) => topic.id === 295)
  ) {
    defaultTopicId = 295;
  }
  if (defaultTopicId == null) {
    defaultTopicId = topics[0]?.id ?? null;
  }

  return { groups, topics, defaultTopicId };
}

function parseNowCoderQuestion(
  raw: unknown,
  fallbackTopicId: number | null = null,
): NowCoderQuestion | null {
  const record = asRecord(raw);
  if (!record) return null;
  const questionId = asPositiveInteger(
    record.questionId ?? record.questionID ?? record.id,
  );
  if (questionId == null) return null;
  const uuid = asString(
    record.questionUuid ??
      record.questionUUid ??
      record.uuid ??
      record.questionUUID,
  );
  if (!uuid) return null;
  const difficulty = normalizeDifficulty(
    record.difficulty ?? record.difficultyLevel ?? record.level,
  );
  const difficultyLabel = nowCoderDifficultyLabel(difficulty);
  const accept =
    "accept" in record ? asBoolean(record.accept) : null;
  const status: NowCoderAcceptStatus =
    accept === true ? "solved" : accept === false ? "attempted" : "todo";
  const topicId =
    asPositiveInteger(record.topicId ?? record.tpId) ?? fallbackTopicId;
  const tpId =
    asPositiveInteger(record.tpId ?? record.topicId) ?? fallbackTopicId;
  const memberLevel =
    asFiniteNumber(record.memberLevel ?? record.member_level) ?? 0;
  const number =
    asString(
      record.questionNo ??
        record.questionNumber ??
        record.frontendId ??
        record.questionId,
    ) || String(questionId);

  return {
    questionId,
    uuid,
    title: asString(record.questionTitle ?? record.title ?? record.name) ||
      `题目 ${questionId}`,
    number,
    difficulty,
    difficultyLabel,
    tags: parseTagList(record.tags ?? record.commonTags),
    acceptRate: asFiniteNumber(record.acceptRate),
    accept,
    status,
    memberOnly:
      asBoolean(record.isMember) === true ||
      asBoolean(record.memberOnly) === true ||
      memberLevel > 0,
    memberLevel,
    topicId,
    tpId,
    tqId: asPositiveInteger(record.tqId),
    codingProblemId: asPositiveInteger(
      record.codingProblemId ?? record.problemId,
    ),
  };
}

function parseNowCoderKnowledgeSection(
  raw: unknown,
  fallbackTopicId: number | null,
): NowCoderKnowledgeSection | null {
  const record = asRecord(raw);
  if (!record) return null;
  const sectionTitle = asString(record.name ?? record.title) || "题目";
  const ownQuestionsRaw = Array.isArray(record.taQuestionList)
    ? record.taQuestionList
    : Array.isArray(record.questions)
      ? record.questions
      : [];
  const questions: NowCoderQuestion[] = [];
  const seenQuestionIds = new Set<number>();
  for (const questionRaw of ownQuestionsRaw) {
    const question = parseNowCoderQuestion(questionRaw, fallbackTopicId);
    if (!question || seenQuestionIds.has(question.questionId)) continue;
    if (question.tags.length === 0) question.tags = [sectionTitle];
    seenQuestionIds.add(question.questionId);
    questions.push(question);
  }

  const childRawList = Array.isArray(record.internal)
    ? record.internal
    : Array.isArray(record.children)
      ? record.children
      : [];
  const children: NowCoderKnowledgeSection[] = [];
  for (const childRaw of childRawList) {
    const child = parseNowCoderKnowledgeSection(childRaw, fallbackTopicId);
    if (child) children.push(child);
  }
  if (questions.length === 0 && children.length === 0) return null;

  return {
    id: asPositiveInteger(record.id ?? record.sectionId),
    title: sectionTitle,
    questions,
    children,
  };
}

export function collectNowCoderSectionQuestions(
  section: NowCoderKnowledgeSection,
): NowCoderQuestion[] {
  const result: NowCoderQuestion[] = [];
  const seen = new Set<number>();
  const visit = (node: NowCoderKnowledgeSection) => {
    for (const question of node.questions) {
      if (seen.has(question.questionId)) continue;
      seen.add(question.questionId);
      result.push(question);
    }
    for (const child of node.children) visit(child);
  };
  visit(section);
  return result;
}

export function nowCoderKnowledgeQuestions(
  knowledge: NowCoderKnowledge,
): NowCoderQuestion[] {
  const result: NowCoderQuestion[] = [];
  const seen = new Set<number>();
  for (const section of knowledge.sections) {
    for (const question of collectNowCoderSectionQuestions(section)) {
      if (seen.has(question.questionId)) continue;
      seen.add(question.questionId);
      result.push(question);
    }
  }
  return result;
}

export function parseNowCoderKnowledge(raw: unknown): NowCoderKnowledge {
  const root = asRecord(raw);
  const data = root && "data" in root ? root.data : raw;
  const dataRecord = asRecord(data);
  let rootSections: unknown[] = [];
  if (Array.isArray(data)) {
    rootSections = data;
  } else if (Array.isArray(dataRecord?.internal)) {
    rootSections = dataRecord.internal;
  } else if (Array.isArray(dataRecord?.sections)) {
    rootSections = dataRecord.sections;
  } else if (Array.isArray(dataRecord?.questions)) {
    rootSections = [
      {
        name: "全部题目",
        questions: dataRecord.questions,
      },
    ];
  } else if (Array.isArray(dataRecord?.taQuestionList)) {
    rootSections = [
      {
        name: "全部题目",
        taQuestionList: dataRecord.taQuestionList,
      },
    ];
  }

  const fallbackTopicId = asPositiveInteger(
    dataRecord?.topicId ?? dataRecord?.tpId,
  );
  const sections: NowCoderKnowledgeSection[] = [];
  for (const sectionRaw of rootSections) {
    const section = parseNowCoderKnowledgeSection(
      sectionRaw,
      fallbackTopicId,
    );
    if (section) sections.push(section);
  }
  const questions = nowCoderKnowledgeQuestions({ sections, total: 0 });
  return { sections, total: questions.length };
}

export function parseNowCoderTopicQuestionPage(
  raw: unknown,
  fallbackTopicId: number | null = null,
): NowCoderQuestionPage {
  const root = asRecord(raw);
  const data = asRecord(root?.data) ?? root ?? {};
  const rawQuestions = Array.isArray(data.questions)
    ? data.questions
    : Array.isArray(data.list)
      ? data.list
      : [];
  const questions: NowCoderQuestion[] = [];
  for (const questionRaw of rawQuestions) {
    const question = parseNowCoderQuestion(questionRaw, fallbackTopicId);
    if (question) questions.push(question);
  }
  const total = Math.max(
    0,
    Math.trunc(asFiniteNumber(data.totalCount ?? data.total) ?? questions.length),
  );
  const pageSize = Math.max(
    1,
    Math.trunc(asFiniteNumber(data.pageSize) ?? 50),
  );
  const totalPageRaw = asFiniteNumber(data.totalPage);
  const totalPage = Math.max(
    1,
    totalPageRaw != null
      ? Math.trunc(totalPageRaw)
      : Math.ceil(Math.max(total, questions.length) / pageSize),
  );
  const page = Math.max(
    1,
    Math.trunc(asFiniteNumber(data.page ?? data.currentPage) ?? 1),
  );
  return { questions, total, page, pageSize, totalPage };
}

function decodeJsString(value: string): string {
  return value
    .replace(/\\u([0-9a-fA-F]{4})/g, (_match, hex: string) =>
      String.fromCharCode(Number.parseInt(hex, 16)),
    )
    .replace(/\\n/g, "\n")
    .replace(/\\r/g, "\r")
    .replace(/\\t/g, "\t")
    .replace(/\\'/g, "'")
    .replace(/\\"/g, '"')
    .replace(/\\\\/g, "\\");
}

function findMatchingBrace(source: string, contentStart: number): number {
  let depth = 1;
  let quote: "'" | '"' | null = null;
  let escaped = false;
  for (let index = contentStart; index < source.length; index += 1) {
    const character = source[index];
    if (quote) {
      if (escaped) {
        escaped = false;
      } else if (character === "\\") {
        escaped = true;
      } else if (character === quote) {
        quote = null;
      }
      continue;
    }
    if (character === "'" || character === '"') {
      quote = character;
      continue;
    }
    if (character === "{") depth += 1;
    if (character === "}") {
      depth -= 1;
      if (depth === 0) return index;
    }
  }
  return -1;
}

function readPageInfoString(source: string, key: string): string | null {
  for (const quote of ["'", '"']) {
    const pattern = new RegExp(
      `(?:^|[,\\s])${key}\\s*:\\s*${quote}((?:\\\\.|[^${quote}])*)${quote}`,
      "m",
    );
    const match = pattern.exec(source);
    if (match) return decodeJsString(match[1]).trim();
  }
  return null;
}

function readPageInfoNumber(source: string, key: string): number | null {
  const pattern = new RegExp(
    `(?:^|[,\\s])${key}\\s*:\\s*['"]?(\\d+)['"]?`,
    "m",
  );
  const match = pattern.exec(source);
  if (!match) return null;
  const value = Number(match[1]);
  return Number.isFinite(value) && value > 0 ? value : null;
}

export function extractNowCoderPageInfo(html: string): NowCoderPageInfo {
  const empty: NowCoderPageInfo = {
    questionId: null,
    problemId: null,
    uuid: null,
    title: null,
    difficulty: null,
    tpId: null,
    tqId: null,
  };
  if (!html) return empty;
  const assignment = /window\.pageInfo\s*=\s*\{/.exec(html);
  if (!assignment) return empty;
  const braceStart = html.indexOf("{", assignment.index);
  if (braceStart === -1) return empty;
  const braceEnd = findMatchingBrace(html, braceStart + 1);
  if (braceEnd === -1) return empty;
  const source = html.slice(braceStart + 1, braceEnd);
  return {
    questionId: readPageInfoNumber(source, "questionId"),
    problemId: readPageInfoNumber(source, "problemId"),
    uuid: readPageInfoString(source, "uuid"),
    title:
      readPageInfoString(source, "questionTitle") ??
      readPageInfoString(source, "questionName_var"),
    difficulty: readPageInfoNumber(source, "difficulty_var"),
    tpId: readPageInfoNumber(source, "tpId"),
    tqId: readPageInfoNumber(source, "tqId"),
  };
}

function findMatchingDivEnd(html: string, contentStart: number): number {
  const tagPattern = /<div\b[^>]*>|<\/div\s*>/gi;
  tagPattern.lastIndex = contentStart;
  let depth = 1;
  let match: RegExpExecArray | null;
  while ((match = tagPattern.exec(html))) {
    if (match[0].startsWith("</")) depth -= 1;
    else depth += 1;
    if (depth === 0) return match.index;
  }
  return -1;
}

export function extractNowCoderStatementHtml(html: string): string {
  if (!html) return "";
  const divPattern = /<div\b[^>]*style\s*=\s*["'][^"']*top\s*:\s*-\s*(1000000|9999999)px[^"']*["'][^>]*>/gi;
  let fallback: { start: number; contentStart: number } | null = null;
  let match: RegExpExecArray | null;
  while ((match = divPattern.exec(html))) {
    const contentStart = match.index + match[0].length;
    if (match[1] === "1000000") {
      const end = findMatchingDivEnd(html, contentStart);
      if (end !== -1) return html.slice(contentStart, end).trim();
    } else if (!fallback) {
      fallback = { start: match.index, contentStart };
    }
  }
  if (fallback) {
    const end = findMatchingDivEnd(html, fallback.contentStart);
    if (end !== -1) {
      return html.slice(fallback.contentStart, end).trim();
    }
  }
  return "";
}

function decodeHtmlEntities(value: string): string {
  return value
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&#x27;/gi, "'")
    .replace(/&nbsp;/g, " ")
    .replace(/&#(\d+);/g, (_match, code: string) =>
      String.fromCharCode(Number.parseInt(code, 10)),
    )
    .replace(/&#x([0-9a-f]+);/gi, (_match, code: string) =>
      String.fromCharCode(Number.parseInt(code, 16)),
    )
    .replace(/&amp;/g, "&");
}

export function extractJavaTemplateFromHtml(html: string): string {
  if (!html) return "";
  const match = /<textarea\b[^>]*\bid\s*=\s*["']javaTpl["'][^>]*>([\s\S]*?)<\/textarea\s*>/i.exec(
    html,
  );
  if (!match) return "";
  return decodeHtmlEntities(match[1])
    .replace(/\r\n/g, "\n")
    .replace(/^\n+/, "")
    .trimEnd();
}

function parseNowCoderSamples(raw: unknown): NowCoderSample[] {
  if (!Array.isArray(raw)) return [];
  const samples: NowCoderSample[] = [];
  for (let index = 0; index < raw.length; index += 1) {
    const record = asRecord(raw[index]);
    if (!record) continue;
    samples.push({
      index: asString(record.index ?? record.idx ?? record.id) || String(index + 1),
      input: typeof record.input === "string" ? record.input : asString(record.input),
      output:
        typeof record.output === "string" ? record.output : asString(record.output),
      note: typeof record.note === "string" ? record.note.trim() : asString(record.note),
    });
  }
  return samples;
}

function parseNowCoderLanguages(raw: unknown): NowCoderLanguage[] {
  if (!Array.isArray(raw)) return [];
  const languages: NowCoderLanguage[] = [];
  const seen = new Set<number>();
  for (const item of raw) {
    const record = asRecord(item);
    if (!record) continue;
    const id = asPositiveInteger(
      record.langId ?? record.languageId ?? record.id,
    );
    if (id == null || seen.has(id)) continue;
    const name =
      asString(record.langName ?? record.languageName ?? record.name ?? record.label) ||
      `语言 ${id}`;
    const template =
      typeof record.template === "string"
        ? record.template.replace(/\r\n/g, "\n")
        : "";
    seen.add(id);
    languages.push({ id, name, template });
  }
  return languages;
}

export function nowCoderPracticeUrl(
  target: Pick<
    NowCoderProblemTarget,
    "uuid" | "tpId" | "tqId" | "topicId"
  >,
): string {
  const query = new URLSearchParams();
  const tpId = target.tpId ?? target.topicId;
  if (tpId != null && tpId > 0) query.set("tpId", String(tpId));
  if (target.tqId != null && target.tqId > 0) {
    query.set("tqId", String(target.tqId));
  }
  const suffix = query.toString();
  return `https://www.nowcoder.com/practice/${encodeURIComponent(target.uuid)}${
    suffix ? `?${suffix}` : ""
  }`;
}

export function parseNowCoderProblemDetail(
  raw: unknown,
  html: string,
  target?: Pick<
    NowCoderProblemTarget,
    | "uuid"
    | "questionId"
    | "title"
    | "number"
    | "difficulty"
    | "memberOnly"
    | "topicId"
    | "tpId"
    | "tqId"
    | "codingProblemId"
    | "tags"
  >,
): NowCoderProblemDetail {
  const rawRecord = asRecord(raw);
  const dataRecord = asRecord(rawRecord?.data);
  const root = dataRecord ?? rawRecord ?? {};
  const codingInfo =
    asRecord(root.codingInfo) ??
    asRecord(rawRecord?.codingInfo) ??
    {};
  const pageInfo = extractNowCoderPageInfo(html);
  const rawStatement = extractNowCoderStatementHtml(html);
  const fallbackContent =
    typeof root.content === "string" && /<[a-z][\s\S]*>/i.test(root.content)
      ? root.content
      : "";
  const statementHtml = rawStatement || fallbackContent;
  const uuid = target?.uuid || pageInfo.uuid || asString(root.uuid);
  const questionId =
    target?.questionId ||
    asPositiveInteger(root.id ?? root.questionId) ||
    pageInfo.questionId ||
    0;
  const problemId =
    pageInfo.problemId ??
    asPositiveInteger(target?.codingProblemId ?? root.problemId);
  const difficulty = normalizeDifficulty(
    target?.difficulty ??
      root.difficulty ??
      pageInfo.difficulty,
  );
  const difficultyLabel = nowCoderDifficultyLabel(difficulty);
  const samples = parseNowCoderSamples(codingInfo.samples);
  const languages = parseNowCoderLanguages(codingInfo.supportLanguages);
  const htmlJavaTemplate = extractJavaTemplateFromHtml(html);
  const javaLanguage = languages.find(
    (language) =>
      language.id === 4 || language.name.trim().toLowerCase() === "java",
  );
  const javaTemplate = javaLanguage?.template || htmlJavaTemplate;
  if (javaTemplate) {
    if (javaLanguage) {
      if (!javaLanguage.template) javaLanguage.template = javaTemplate;
    } else if (languages.length === 0) {
      languages.push({ id: 4, name: "Java", template: javaTemplate });
    }
  }
  const selectedLanguage =
    languages.find(
      (language) =>
        language.id === 4 || language.name.trim().toLowerCase() === "java",
    ) ?? languages[0] ?? null;
  const memberLevel =
    asFiniteNumber(root.memberLevel ?? root.member_level) ?? 0;
  const memberOnly =
    Boolean(target?.memberOnly) ||
    asBoolean(root.isMember) === true ||
    asBoolean(root.memberOnly) === true ||
    memberLevel > 0;
  const tags = Array.from(
    new Set([...parseTagList(root.tags), ...(target?.tags ?? [])]),
  );
  const externalUrl = nowCoderPracticeUrl({
    uuid,
    tpId: target?.tpId ?? pageInfo.tpId ?? target?.topicId,
    tqId: target?.tqId ?? pageInfo.tqId,
    topicId: target?.topicId ?? pageInfo.tpId,
  });

  return {
    uuid,
    questionId,
    problemId,
    title:
      target?.title ||
      asString(root.title) ||
      pageInfo.title ||
      `题目 ${questionId || ""}`.trim(),
    number:
      target?.number ||
      asString(root.questionNo ?? root.questionNumber) ||
      String(questionId || ""),
    difficulty,
    difficultyLabel,
    tags,
    statementHtml,
    externalUrl,
    timeLimit: asFiniteNumber(codingInfo.timeLimit),
    memoryLimit: asFiniteNumber(codingInfo.memoryLimit),
    inputDesc: asString(codingInfo.inputDesc) || null,
    outputDesc: asString(codingInfo.outputDesc) || null,
    codingHint: asString(codingInfo.codingHint) || null,
    samples,
    languages,
    javaTemplate,
    selectedLanguage,
    memberOnly,
    favorite:
      asBoolean(root.favorite) ?? asBoolean(root.isFavorite) ?? null,
    warning: null,
  };
}

function parseTimestamp(value: unknown): number | null {
  const numeric = asFiniteNumber(value);
  if (numeric != null) {
    if (numeric <= 0) return null;
    return Math.trunc(
      numeric < 1_000_000_000_000 ? numeric * 1000 : numeric,
    );
  }
  const text = asString(value);
  if (!text) return null;
  const parsed = Date.parse(text.replace(" ", "T"));
  if (!Number.isNaN(parsed)) return parsed;
  const fallback = Date.parse(text);
  return Number.isNaN(fallback) ? null : fallback;
}

function languageNameFromRecord(record: UnknownRecord): string | null {
  const raw = asString(
    record.languageName ??
      record.langName ??
      record.language ??
      record.lang,
  );
  if (!raw) return null;
  if (/^\d+$/.test(raw)) {
    const id = Number(raw);
    if (id === 4) return "Java";
    if (id === 2) return "C++";
    if (id === 11) return "Python 3";
    if (id === 17) return "Go";
    if (id === 1) return "C";
    return `语言 ${id}`;
  }
  return raw;
}

type CodeExtraction = {
  code: string | null;
  snapshot: UnknownRecord | null;
};

function extractCodeCandidate(value: unknown, depth = 0): CodeExtraction {
  if (depth > 5) return { code: null, snapshot: null };
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (!trimmed) return { code: null, snapshot: null };
    if (
      (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith("[") && trimmed.endsWith("]"))
    ) {
      try {
        const parsed = JSON.parse(trimmed) as unknown;
        if (parsed && typeof parsed === "object") {
          return extractCodeCandidate(parsed, depth + 1);
        }
      } catch {
        // Plain source code can legitimately start with an array initializer.
      }
    }
    return { code: value, snapshot: null };
  }
  const record = asRecord(value);
  if (!record) return { code: null, snapshot: null };
  for (const key of [
    "content",
    "code",
    "sourceCode",
    "submitCode",
    "answer",
    "panswer",
    "userCode",
  ]) {
    if (!(key in record)) continue;
    const candidate = record[key];
    if (typeof candidate === "string") {
      const trimmed = candidate.trim();
      if (!trimmed) continue;
      if (trimmed.startsWith("{") || trimmed.startsWith("[")) {
        try {
          const parsed = JSON.parse(trimmed) as unknown;
          if (parsed && typeof parsed === "object") {
            const nested = extractCodeCandidate(parsed, depth + 1);
            if (nested.code) {
              return {
                code: nested.code,
                snapshot: {
                  ...record,
                  ...(nested.snapshot ?? {}),
                },
              };
            }
          }
        } catch {
          // Not JSON: treat as raw source.
        }
      }
      return { code: candidate, snapshot: record };
    }
    if (candidate && typeof candidate === "object") {
      const nested = extractCodeCandidate(candidate, depth + 1);
      if (nested.code) {
        return {
          code: nested.code,
          snapshot: {
            ...record,
            ...(nested.snapshot ?? {}),
          },
        };
      }
    }
  }
  for (const key of ["data", "result", "submission"]) {
    if (!(key in record)) continue;
    const nested = extractCodeCandidate(record[key], depth + 1);
    if (nested.code) {
      return {
        code: nested.code,
        snapshot: {
          ...record,
          ...(nested.snapshot ?? {}),
        },
      };
    }
  }
  return { code: null, snapshot: null };
}

export function parseNowCoderCodePayload(raw: unknown): NowCoderCodeSnapshot {
  const extracted = extractCodeCandidate(raw);
  const root = asRecord(raw);
  const data = asRecord(root?.data);
  const source =
    extracted.snapshot ??
    data ??
    root ??
    {};
  const submissionId = asString(
    source.submissionId ??
      source.submitId ??
      (source === data ? source.id : null),
  );
  const language = languageNameFromRecord(source);
  const createdAt = parseTimestamp(
    source.createTime ??
      source.submitTime ??
      source.createdAt ??
      source.time,
  );
  return {
    code: extracted.code,
    submissionId: submissionId || null,
    language,
    createdAt,
  };
}

function statusVerdict(status: number | null): string {
  switch (status) {
    case 4:
      return "答案错误";
    case 5:
      return "通过全部用例";
    case 6:
      return "运行超时";
    case 12:
      return "编译错误";
    case 14:
      return "系统错误";
    case 28:
      return "执行完成";
    default:
      return "已完成";
  }
}

function inferSubmissionPassed(
  record: UnknownRecord,
  status: number | null,
  verdict: string,
): boolean | null {
  const explicit = asBoolean(
    record.passed ??
      record.accept ??
      record.accepted ??
      record.isAccept ??
      record.isAccepted,
  );
  if (explicit != null) return explicit;
  if (status === 5) return true;
  if (status != null && [4, 6, 12, 14].includes(status)) return false;
  if (
    /未通过|不通过|答案错误|编译错误|运行超时|错误|failed|wrong|error|timeout/i.test(
      verdict,
    )
  ) {
    return false;
  }
  if (/通过|accepted|^ac$|success/i.test(verdict)) return true;
  return null;
}

function findSubmissionArray(raw: unknown, depth = 0): unknown[] {
  if (depth > 4) return [];
  if (Array.isArray(raw)) return raw;
  const record = asRecord(raw);
  if (!record) return [];
  for (const key of [
    "list",
    "records",
    "items",
    "submissions",
    "history",
    "dataList",
    "rows",
  ]) {
    if (Array.isArray(record[key])) return record[key] as unknown[];
  }
  for (const key of ["data", "result", "value"]) {
    if (!(key in record)) continue;
    const nested = findSubmissionArray(record[key], depth + 1);
    if (nested.length > 0) return nested;
  }
  return [];
}

export function parseNowCoderSubmissionHistory(
  raw: unknown,
): NowCoderSubmissionRecord[] {
  const recordsRaw = findSubmissionArray(raw);
  const records: NowCoderSubmissionRecord[] = [];
  for (let index = 0; index < recordsRaw.length; index += 1) {
    const record = asRecord(recordsRaw[index]);
    if (!record) continue;
    const id =
      asString(
        record.id ??
          record.submissionId ??
          record.submitId ??
          record.recordId ??
          record.historyId,
      ) || `record-${index + 1}`;
    const status = asFiniteNumber(
      record.status ??
        record.judgeStatus ??
        record.resultStatus ??
        record.submitStatus,
    );
    const verdict =
      asString(
        record.statusDesc ??
          record.statusName ??
          record.result ??
          record.verdict ??
          record.judgeReplyDesc ??
          record.desc ??
          record.memo,
      ) || statusVerdict(status == null ? null : Math.trunc(status));
    const codeSnapshot = parseNowCoderCodePayload(record);
    records.push({
      id,
      verdict,
      passed: inferSubmissionPassed(record, status, verdict),
      status: status == null ? null : Math.trunc(status),
      language:
        languageNameFromRecord(record) ??
        codeSnapshot.language ??
        "未知语言",
      createdAt: parseTimestamp(
        record.createTime ??
          record.submitTime ??
          record.createdAt ??
          record.gmtCreate ??
          record.time,
      ),
      timeConsumption: asFiniteNumber(
        record.timeConsumption ?? record.runTime ?? record.timeCost,
      ),
      memoryConsumption: asFiniteNumber(
        record.memoryConsumption ?? record.runMemory ?? record.memoryCost,
      ),
      code: codeSnapshot.code,
    });
  }
  return records;
}

function findFavoriteValue(value: unknown, depth = 0): boolean | null {
  if (depth > 5) return null;
  if (typeof value !== "object" || value === null) {
    return asBoolean(value);
  }
  if (Array.isArray(value)) {
    for (const item of value) {
      const found = findFavoriteValue(item, depth + 1);
      if (found != null) return found;
    }
    return null;
  }
  const record = value as UnknownRecord;
  for (const key of [
    "isFollow",
    "isFollowed",
    "following",
    "followed",
    "hasFollow",
    "follow",
  ]) {
    if (!(key in record)) continue;
    const found = asBoolean(record[key]);
    if (found != null) return found;
  }
  for (const key of ["data", "result", "value"]) {
    if (!(key in record)) continue;
    const found = findFavoriteValue(record[key], depth + 1);
    if (found != null) return found;
  }
  return null;
}

export function parseNowCoderFavoriteStatus(raw: unknown): boolean {
  return findFavoriteValue(raw) ?? false;
}

export function filterNowCoderQuestions(
  questions: NowCoderQuestion[],
  filter: NowCoderQuestionFilter,
): NowCoderQuestion[] {
  const needle = (filter.search ?? "").trim().toLowerCase();
  return questions.filter((question) => {
    if (
      filter.difficulty != null &&
      filter.difficulty > 0 &&
      question.difficulty !== filter.difficulty
    ) {
      return false;
    }
    if (filter.status && question.status !== filter.status) return false;
    if (!needle) return true;
    const haystack = [
      question.number,
      question.title,
      question.uuid,
      question.questionId,
      ...question.tags,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

export function toNowCoderProblemTarget(
  question: NowCoderQuestion,
): NowCoderProblemTarget {
  return {
    uuid: question.uuid,
    questionId: question.questionId,
    title: question.title,
    number: question.number,
    difficulty: question.difficulty,
    memberOnly: question.memberOnly,
    topicId: question.topicId,
    tpId: question.tpId,
    tqId: question.tqId,
    codingProblemId: question.codingProblemId,
    tags: question.tags,
  };
}

function buildBrowserReadPath(resource: string, params: UnknownRecord): string {
  switch (resource) {
    case "topics":
      return "/api/nowcoder/topics";
    case "knowledge": {
      const query = new URLSearchParams({
        pid: String(params.pid ?? ""),
      });
      return `/api/nowcoder/knowledge?${query}`;
    }
    case "topic_questions": {
      const query = new URLSearchParams();
      for (const [key, value] of Object.entries(params)) {
        if (value == null || value === "") continue;
        query.set(key, String(value));
      }
      return `/api/nowcoder/topic-questions?${query}`;
    }
    case "question_detail": {
      const query = new URLSearchParams({
        uuid: String(params.uuid ?? ""),
      });
      return `/api/nowcoder/question-detail?${query}`;
    }
    case "problem_html": {
      const query = new URLSearchParams();
      query.set("uuid", String(params.uuid ?? ""));
      if (params.tpId != null) query.set("tpId", String(params.tpId));
      if (params.tqId != null) query.set("tqId", String(params.tqId));
      return `/api/nowcoder/problem-html?${query}`;
    }
    default:
      throw new Error("浏览器预览仅支持匿名公开题库；个人数据与写入操作请在桌面版使用。");
  }
}

async function readNowCoderResource<T>(
  resource: string,
  params: UnknownRecord = {},
): Promise<T> {
  if (isTauriRuntime()) {
    return invokeNative<T>("nowcoder_read", { resource, params });
  }
  const path = buildBrowserReadPath(resource, params);
  if (resource === "problem_html") {
    return (await proxyGetText(path)) as T;
  }
  return proxyGet<T>(path);
}

export async function fetchNowCoderCatalog(): Promise<NowCoderCatalog> {
  const raw = await readNowCoderResource<unknown>("topics");
  return parseNowCoderCatalog(raw);
}

export async function fetchNowCoderKnowledge(
  pid: number,
): Promise<NowCoderKnowledge> {
  const raw = await readNowCoderResource<unknown>("knowledge", { pid });
  return parseNowCoderKnowledge(raw);
}

export async function fetchNowCoderTopicQuestions(
  query: NowCoderTopicQuestionsQuery,
): Promise<NowCoderQuestionPage> {
  const params: UnknownRecord = {
    topicId: query.topicId,
    page: query.page ?? 1,
    pageSize: query.pageSize ?? 50,
  };
  if (query.difficulty != null && query.difficulty > 0) {
    params.difficulty = query.difficulty;
  }
  if (query.judgeStatus != null) params.judgeStatus = query.judgeStatus;
  if (query.title?.trim()) params.title = query.title.trim();
  if (query.order) params.order = query.order;
  if (typeof query.asc === "boolean") params.asc = query.asc;
  const raw = await readNowCoderResource<unknown>(
    "topic_questions",
    params,
  );
  const page = parseNowCoderTopicQuestionPage(raw, query.topicId);
  return {
    ...page,
    page: query.page ?? 1,
    pageSize: query.pageSize ?? 50,
  };
}

async function readNowCoderProblemHtml(
  target: Pick<NowCoderProblemTarget, "uuid" | "tpId" | "tqId" | "topicId">,
): Promise<string> {
  const params: UnknownRecord = { uuid: target.uuid };
  const tpId = target.tpId ?? target.topicId;
  if (tpId != null && tpId > 0) params.tpId = tpId;
  if (target.tqId != null && target.tqId > 0) params.tqId = target.tqId;
  const raw = await readNowCoderResource<unknown>("problem_html", params);
  return typeof raw === "string" ? raw : "";
}

export async function fetchNowCoderProblem(
  target: NowCoderProblemTarget,
): Promise<NowCoderProblemDetail> {
  const [detailResult, htmlResult] = await Promise.allSettled([
    readNowCoderResource<unknown>("question_detail", {
      uuid: target.uuid,
    }),
    readNowCoderProblemHtml(target),
  ]);
  if (
    detailResult.status === "rejected" &&
    htmlResult.status === "rejected"
  ) {
    throw detailResult.reason;
  }
  const rawDetail =
    detailResult.status === "fulfilled" ? detailResult.value : {};
  const html = htmlResult.status === "fulfilled" ? htmlResult.value : "";
  const detail = parseNowCoderProblemDetail(rawDetail, html, target);
  if (
    !detail.statementHtml &&
    detail.samples.length === 0 &&
    detail.languages.length === 0 &&
    detailResult.status === "rejected"
  ) {
    throw detailResult.reason;
  }
  if (htmlResult.status === "rejected") {
    detail.warning = `题面页读取失败：${
      htmlResult.reason instanceof Error
        ? htmlResult.reason.message
        : String(htmlResult.reason)
    }`;
  } else if (detailResult.status === "rejected") {
    detail.warning = `结构化题目读取失败：${
      detailResult.reason instanceof Error
        ? detailResult.reason.message
        : String(detailResult.reason)
    }`;
  }
  return detail;
}

export async function fetchNowCoderLatestCode(
  questionId: number,
  acceptedOnly = false,
): Promise<NowCoderCodeSnapshot> {
  if (!isTauriRuntime()) {
    throw new Error("请在桌面版登录牛客后读取最近代码。");
  }
  const raw = await readNowCoderResource<unknown>(
    acceptedOnly ? "latest_accept_submission" : "latest_submission",
    { questionId },
  );
  return parseNowCoderCodePayload(raw);
}

export async function fetchNowCoderSubmissionHistory(
  problemId: number,
): Promise<NowCoderSubmissionRecord[]> {
  if (!isTauriRuntime()) {
    throw new Error("请在桌面版登录牛客后查看提交记录。");
  }
  const raw = await readNowCoderResource<unknown>("submission_history", {
    problemId,
  });
  return parseNowCoderSubmissionHistory(raw);
}

export async function fetchNowCoderFavoriteStatus(
  questionId: number,
): Promise<boolean> {
  if (!isTauriRuntime()) return false;
  const raw = await readNowCoderResource<unknown>("favorite_status", {
    questionId,
  });
  return parseNowCoderFavoriteStatus(raw);
}

export async function runNowCoderJudge(
  input: NowCoderJudgeInput,
): Promise<NowCoderJudgeResult> {
  if (!isTauriRuntime()) {
    throw new Error("浏览器预览不支持牛客判题；请在桌面版登录后操作。");
  }
  return invokeNative<NowCoderJudgeResult>("nowcoder_judge", {
    questionId: input.questionId,
    code: input.code,
    language: input.language,
    submitType: input.submitType,
    selfInput: input.selfInput ?? null,
    selfOutput: input.selfOutput ?? null,
  });
}

export async function setNowCoderFavorite(
  questionId: number,
  follow: boolean,
): Promise<boolean> {
  if (!isTauriRuntime()) {
    throw new Error("浏览器预览不支持收藏；请在桌面版登录后操作。");
  }
  const raw = await invokeNative<{ following?: boolean }>(
    "nowcoder_set_favorite",
    { questionId, follow },
  );
  return Boolean(raw?.following ?? follow);
}
