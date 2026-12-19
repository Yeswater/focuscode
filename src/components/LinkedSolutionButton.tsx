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
      aria-label={`查看已关联的 ${count} 条题解笔记`}
      title={`查看已关联的 ${count} 条题解笔记`}
    >
      <Icon name="note" size={11} />
      <span>题解</span>
      <strong>{count}</strong>
    </button>
  );
}
