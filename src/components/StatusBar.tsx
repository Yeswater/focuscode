import { Icon } from "./Icon";

type StatusBarProps = {
  readiness: number;
  focusMinutes: number;
  runtimeLabel: string;
  onOpenShortcuts: () => void;
};

export function StatusBar({
  readiness,
  focusMinutes,
  runtimeLabel,
  onOpenShortcuts,
}: StatusBarProps) {
  return (
    <footer className="app-statusbar" aria-label="应用状态栏">
      <div className="statusbar-group">
        <span className="statusbar-item">
          <i className="statusbar-dot" aria-hidden="true" />
          本地数据
        </span>
        <span className="statusbar-item">Java 21 本地判题</span>
        <span className="statusbar-item">{runtimeLabel}</span>
      </div>
      <div className="statusbar-group">
        <span className="statusbar-item">今日专注 {focusMinutes} 分钟</span>
        <span className="statusbar-item">面试就绪度 {readiness}</span>
        <button
          type="button"
          className="statusbar-shortcut"
          onClick={onOpenShortcuts}
          title="查看快捷键"
        >
          <Icon name="keyboard" size={12} />
          快捷键
        </button>
      </div>
    </footer>
  );
}
