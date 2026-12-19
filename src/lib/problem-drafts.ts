import { peekDocument } from "./persistence";
import { normalizeProblemId } from "./problem-identity";

export function problemDraftStorageKey(problemId: string, language = "java") {
  return `draft:problem:${normalizeProblemId(problemId)}:${language}`;
}

export function readLegacyDraft(legacyKeys: string[]) {
  for (const key of legacyKeys) {
    const document = peekDocument("learning", `draft:${key}`);
    if (typeof document?.value === "string" && document.value.length > 0) {
      return document.value;
    }
  }
  return null;
}
