import type { ReactNode } from "react";
import type { ProblemSource } from "../types";
import { Icon } from "./Icon";

type ProblemsViewProps = {
  source: ProblemSource;
  onSourceChange: (source: ProblemSource) => void;
  leetcode: ReactNode;
  nowcoder: ReactNode;
};

export function ProblemsView({
  source,
  onSourceChange,
  leetcode,
  nowcoder,
}: ProblemsViewProps) {
  return (
    <div className="problems-view">
      <div className="problems-source-bar">
        <div
          className="problems-source-tabs"
          role="tablist"
          aria-label="题库来源"
        >
          <button
            type="button"
            role="tab"
            aria-selected={source === "leetcode"}
            className={source === "leetcode" ? "is-active" : ""}
            onClick={() => onSourceChange("leetcode")}
          >
            <Icon name="leetcode" size={16} />
            LeetCode
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={source === "nowcoder"}
            className={source === "nowcoder" ? "is-active" : ""}
            onClick={() => onSourceChange("nowcoder")}
          >
            <Icon name="nowcoder" size={16} />
            牛客
          </button>
        </div>
        <span className="problems-source-hint">
          {source === "leetcode"
            ? "全量题库、每日一题，以及 LeetCode 的 Hot 200 题单筛选"
            : "牛客公开题单与个人练习"}
        </span>
      </div>
      <div className="problems-source-body">
        {source === "leetcode" ? leetcode : nowcoder}
      </div>
    </div>
  );
}
