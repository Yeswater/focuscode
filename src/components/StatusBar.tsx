import { Icon } from "./Icon";
import { WORKSPACE_STATUSBAR_SLOT_ID } from "./WorkspaceStatusBar";

type StatusBarProps = {
  readiness: number;
  focusMinutes: number;
  onOpenShortcuts: () => void;
};

export function StatusBar({
  readiness,
  focusMinutes,
  onOpenShortcuts,
}: StatusBarProps) {
  return (
    <footer className="app-statusbar" aria-label="应用状态栏">
      <div
        id={WORKSPACE_STATUSBAR_SLOT_ID}
        className="statusbar-workspace-slot"
      />
      <div className="statusbar-group statusbar-summary">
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
