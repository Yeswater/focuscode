import type { IconName } from "../components/Icon";
import type { AppView } from "../types";

export type NavigationItem = {
  view: AppView;
  label: string;
  icon: IconName;
};

export type ViewMeta = NavigationItem & {
  subtitle: string;
  keywords: string[];
};

export const viewRegistry: ViewMeta[] = [
  {
    view: "home",
    label: "今日",
    icon: "home",
    subtitle: "查看今日推荐、复习安排与学习进度",
    keywords: ["home", "today", "首页", "计划", "推荐", "复习"],
  },
  {
    view: "problems",
    label: "题库",
    icon: "book",
    subtitle: "在 LeetCode 与牛客题单中选一道题开始练习",
    keywords: ["problems", "题库", "题单", "leetcode", "牛客", "hot200", "热题"],
  },
  {
    view: "patterns",
    label: "速查",
    icon: "patterns",
    subtitle: "按识别信号与模板速查题型",
    keywords: ["patterns", "题型", "模板", "手册", "速查"],
  },
  {
    view: "mock",
    label: "模拟面试",
    icon: "mock",
    subtitle: "设置时长并开始一场模拟面试",
    keywords: ["mock", "interview", "面试", "模拟"],
  },
  {
    view: "agent",
    label: "Agent",
    icon: "spark",
    subtitle: "按工作区管理对话并结合当前页面上下文",
    keywords: ["agent", "ai", "对话", "chat", "助手", "工作区", "会话"],
  },
];

export const navigationItems: NavigationItem[] = viewRegistry.map(
  ({ view, label, icon }) => ({ view, label, icon }),
);

export function getViewMeta(view: AppView) {
  return viewRegistry.find((item) => item.view === view) ?? viewRegistry[0];
}
