import type { IconName } from "../components/Icon";
import type { AppView } from "../types";

export type NavigationItem = {
  view: AppView;
  label: string;
  icon: IconName;
};

export const navigationItems: NavigationItem[] = [
  { view: "home", label: "今日计划", icon: "home" },
  { view: "hot200", label: "Hot 200", icon: "hot200" },
  { view: "leetcode", label: "LeetCode", icon: "leetcode" },
  { view: "nowcoder", label: "牛客", icon: "nowcoder" },
  { view: "practice", label: "限时手撕", icon: "practice" },
  { view: "mock", label: "模拟面试", icon: "mock" },
  { view: "patterns", label: "速查手册", icon: "patterns" },
  { view: "library", label: "讲解工坊", icon: "library" },
  { view: "agent", label: "Agent", icon: "spark" },
];
