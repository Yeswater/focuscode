import { Icon } from "./Icon";

type LinkedSolutionButtonProps = {
  count: number;
  onClick: () => void;
  className?: string;
};

export function LinkedSolutionButton({
  count,
  onClick,
  className = "",
}: LinkedSolutionButtonProps) {
  if (count <= 0) return null;
  return (
    <button
      type="button"
      className={`solution-link-badge ${className}`.trim()}
      onClick={onClick}
      aria-label={`查看这道题的 ${count} 篇 AI 题解`}
      title={`查看这道题的 ${count} 篇 AI 题解（Markdown + PNG 图示）`}
    >
      <Icon name="spark" size={11} />
      <span>AI 题解</span>
      <strong>{count}</strong>
    </button>
  );
}
