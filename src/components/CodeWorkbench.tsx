import type { ReactNode } from "react";
import {
  MAX_EDITOR_FONT_SIZE,
  MIN_EDITOR_FONT_SIZE,
} from "../lib/use-code-workbench";
import { Icon } from "./Icon";

type EditorChromeProps = {
  fileLabel: string;
  languageLabel: string;
  fontSize: number;
  percent: number;
  onDecreaseFont: () => void;
  onIncreaseFont: () => void;
  onResetFont: () => void;
  maximized: boolean;
  onToggleMaximize: () => void;
  onResetCode: () => void;
  resetDisabled?: boolean;
};

export function EditorChrome({
  fileLabel,
  languageLabel,
  fontSize,
  percent,
  onDecreaseFont,
  onIncreaseFont,
  onResetFont,
  maximized,
  onToggleMaximize,
  onResetCode,
  resetDisabled = false,
}: EditorChromeProps) {
  return (
    <div className="editor-chrome">
      <div className="window-dots" aria-hidden="true">
        <i />
        <i />
        <i />
      </div>
      <span className="file-tab">
        <Icon name="code" size={14} />
        {fileLabel}
      </span>
      <span className="editor-language">{languageLabel}</span>
      <div className="editor-tools">
        <div className="editor-zoom" role="group" aria-label="编辑区字号">
          <button
            type="button"
            onClick={onDecreaseFont}
            disabled={fontSize <= MIN_EDITOR_FONT_SIZE}
            aria-label="缩小编辑区字号"
            title="缩小字号 (⌘−)"
          >
            A−
          </button>
          <button
            type="button"
            className="editor-zoom-value"
            onClick={onResetFont}
            aria-label="重置字号"
            title="重置字号 (⌘0)"
          >
            {percent}%
          </button>
          <button
            type="button"
            onClick={onIncreaseFont}
            disabled={fontSize >= MAX_EDITOR_FONT_SIZE}
            aria-label="放大编辑区字号"
            title="放大字号 (⌘+)"
          >
            A+
          </button>
        </div>
        <button
          type="button"
          className={maximized ? "is-active" : ""}
          onClick={onToggleMaximize}
          aria-label={maximized ? "还原分栏" : "放大编辑区"}
          title={maximized ? "还原分栏" : "放大编辑区"}
        >
          <Icon name={maximized ? "minimize" : "maximize"} size={14} />
          {maximized ? "还原" : "放大"}
        </button>
        <button
          type="button"
          className="editor-reset-button"
          onClick={onResetCode}
          disabled={resetDisabled}
        >
          <Icon name="reset" size={14} />
          重置
        </button>
      </div>
    </div>
  );
}

type RunConsoleProps = {
  id: string;
  label: string;
  open: boolean;
  onToggle: () => void;
  badge?: ReactNode;
  shortcutLabel?: string;
  children: ReactNode;
};

export function RunConsole({
  id,
  label,
  open,
  onToggle,
  badge,
  shortcutLabel = "⌘J",
  children,
}: RunConsoleProps) {
  return (
    <section
      className={`run-console ${open ? "is-open" : "is-collapsed"}`}
      aria-live="polite"
    >
      <header className="console-head">
        <button
          className="console-toggle"
          type="button"
          onClick={onToggle}
          aria-expanded={open}
          aria-controls={id}
          title={open ? "收起运行结果 (⌘J)" : "展开运行结果 (⌘J)"}
        >
          <span className={`console-chevron ${open ? "is-open" : ""}`}>
            <Icon name="chevron" size={15} />
          </span>
          <span className="console-title">
            <span className="console-label">{label}</span>
            <strong>运行结果</strong>
          </span>
        </button>
        <div className="console-head-meta">
          {badge}
          <kbd className="console-shortcut">{shortcutLabel}</kbd>
        </div>
      </header>
      <div className="console-body" id={id} hidden={!open}>
        {children}
      </div>
    </section>
  );
}
