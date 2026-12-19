import { useEffect, useRef } from "react";
import { Icon } from "./Icon";

type ShortcutModalProps = {
  onClose: () => void;
};

type ShortcutItem = {
  label: string;
  combos: string[][];
};

type ShortcutGroup = {
  title: string;
  items: ShortcutItem[];
};

export function ShortcutModal({ onClose }: ShortcutModalProps) {
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const mod = isMac ? "⌘" : "Ctrl";
  const alt = isMac ? "⌥" : "Alt";
  const enter = isMac ? "↵" : "Enter";
  const agentPageCombo = isMac ? ["⌃", "⌘", "B"] : ["Ctrl", "Alt", "B"];
  const trainingPanelCombo = isMac ? ["⌃", "⌘", "T"] : ["Ctrl", "Alt", "T"];

  const groups: ShortcutGroup[] = [
    {
      title: "页面与导航",
      items: [
        { label: "后退", combos: [[mod, "["]] },
        { label: "前进", combos: [[mod, "]"]] },
        { label: "打开最近页面", combos: [[mod, "E"]] },
        { label: "展开 / 收起左侧导航文字", combos: [[mod, "B"]] },
        { label: "打开 / 返回 Agent 页", combos: [agentPageCombo] },
        { label: "新建 Agent 页面", combos: [[mod, "N"]] },
      ],
    },
    {
      title: "手撕工作台",
      items: [
        { label: "运行全部用例", combos: [[mod, enter]] },
        { label: "收起 / 展开运行结果", combos: [[mod, "J"]] },
        {
          label: "收起 / 展开右侧训练步骤",
          combos: [trainingPanelCombo],
        },
        {
          label: "缩小 / 放大编辑区字号",
          combos: [
            [mod, "−"],
            [mod, "+"],
          ],
        },
        { label: "重置编辑区字号", combos: [[mod, "0"]] },
        {
          label: "触发 Java 补全",
          combos: [
            [mod, "Space"],
            [alt, "/"],
          ],
        },
      ],
    },
    {
      title: "通用",
      items: [
        { label: "搜索题目、题型与页面", combos: [[mod, "K"]] },
        { label: "打开 / 关闭设置", combos: [[mod, ","]] },
        { label: "查看快捷键", combos: [[mod, "/"]] },
      ],
    },
  ];

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    closeButtonRef.current?.focus();

    function handleEscape(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onClose();
    }

    window.addEventListener("keydown", handleEscape);
    return () => {
      window.removeEventListener("keydown", handleEscape);
      previousFocus?.focus();
    };
  }, [onClose]);

  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={onClose}>
      <section
        className="goal-modal shortcut-modal"
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcut-title"
        onMouseDown={(event) => event.stopPropagation()}
      >
        <header className="modal-head">
          <div className="shortcut-modal-title">
            <span className="shortcut-modal-icon" aria-hidden="true">
              <Icon name="keyboard" size={18} />
            </span>
            <div>
              <span className="eyebrow">快捷键</span>
              <h2 id="shortcut-title">少用鼠标，专注写好这一题</h2>
            </div>
          </div>
          <button
            ref={closeButtonRef}
            className="icon-button"
            type="button"
            onClick={onClose}
            aria-label="关闭快捷键"
          >
            <Icon name="close" />
          </button>
        </header>

        <div className="shortcut-groups">
          {groups.map((group) => (
            <section className="shortcut-group" key={group.title}>
              <h3>{group.title}</h3>
              <div className="shortcut-list">
                {group.items.map((item) => (
                  <div className="shortcut-row" key={item.label}>
                    <span>{item.label}</span>
                    <span className="shortcut-keys">
                      {item.combos.map((combo, comboIndex) => (
                        <span
                          className="shortcut-combo"
                          key={combo.join("-")}
                        >
                          {comboIndex > 0 && (
                            <small className="shortcut-or">或</small>
                          )}
                          {combo.map((key, keyIndex) => (
                            <kbd key={`${key}-${keyIndex}`}>{key}</kbd>
                          ))}
                        </span>
                      ))}
                    </span>
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>

        <footer className="shortcut-modal-foot">
          <span>
            再按 <kbd>{mod}</kbd> <kbd>/</kbd> 或 <kbd>Esc</kbd> 关闭
          </span>
          <button className="button secondary-button" type="button" onClick={onClose}>
            知道了
          </button>
        </footer>
      </section>
    </div>
  );
}
