import type { ProblemBrief } from "../types";
import type { BriefTuple } from "./briefs/types";
import { part1 } from "./briefs/part1";
import { part2 } from "./briefs/part2";
import { part3 } from "./briefs/part3";
import { part4 } from "./briefs/part4";
import { part5 } from "./briefs/part5";
import { part6 } from "./briefs/part6";
import { part7 } from "./briefs/part7";
import { part8 } from "./briefs/part8";
import { part9 } from "./briefs/part9";

const briefTuples: Record<string, BriefTuple> = {
  ...part1,
  ...part2,
  ...part3,
  ...part4,
  ...part5,
  ...part6,
  ...part7,
  ...part8,
  ...part9,
};

export const problemBriefs: Record<string, ProblemBrief> = Object.fromEntries(
  Object.entries(briefTuples).map(([slug, tuple]) => [
    slug,
    {
      prompt: tuple[0],
      steps: tuple[1].split("|").map((step) => step.trim()).filter(Boolean),
      pitfall: tuple[2],
      insight: tuple[3],
      time: tuple[4],
      space: tuple[5],
    },
  ]),
);
