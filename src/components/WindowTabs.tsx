import { useEffect, useRef, useState } from "react";
import { navigationItems } from "../lib/navigation";
import { isTauriRuntime } from "../lib/runtime";
import type { AppView } from "../types";
import { Icon, type IconName } from "./Icon";

export type WindowTabItem = {
  id: string;
  title: string;
  view: AppView;
};

type WindowTabsProps = {
  tabs: WindowTabItem[];
  activeTabId: string;
  canGoBack: boolean;
  canGoForward: boolean;
  onBack: () => void;
  onForward: () => void;
  onActivate: (tabId: string) => void;
  onClose: (tabId: string) => void;
  onOpenView: (view: AppView) => void;
};

const iconByView: Record<AppView, IconName> = {
  home: "home",
  hot200: "hot200",
  leetcode: "leetcode",
  nowcoder: "nowcoder",
  practice: "practice",
  mock: "mock",
  patterns: "patterns",
  library: "library",
  agent: "spark",
};

function hasMacTrafficLights() {
  if (!isTauriRuntime() || typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad/.test(navigator.platform);
}

export function WindowTabs({
  tabs,
  activeTabId,
  canGoBack,
  canGoForward,
  onBack,
  onForward,
  onActivate,
  onClose,
  onOpenView,
}: WindowTabsProps) {
  const [launcherOpen, setLauncherOpen] = useState(false);
  const stripRef = useRef<HTMLDivElement | null>(null);
  const addWrapRef = useRef<HTMLDivElement | null>(null);
  const addButtonRef = useRef<HTMLButtonElement | null>(null);
  const macTrafficLights = hasMacTrafficLights();

  useEffect(() => {
    const activeTab = Array.from(
      stripRef.current?.querySelectorAll<HTMLElement>(".window-tab") ?? [],
    ).find((element) => element.dataset.tabId === activeTabId);
    activeTab?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeTabId, tabs.length]);

  useEffect(() => {
    if (!launcherOpen) return;
    const handlePointerDown = (event: PointerEvent) => {
      if (addWrapRef.current?.contains(event.target as Node)) return;
      setLauncherOpen(false);
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      setLauncherOpen(false);
      addButtonRef.current?.focus();
    };
    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [launcherOpen]);

  function focusTab(tabId: string) {
    const tab = Array.from(
      stripRef.current?.querySelectorAll<HTMLElement>(".window-tab") ?? [],
    ).find((element) => element.dataset.tabId === tabId);
    tab?.querySelector<HTMLButtonElement>(".window-tab-activate")?.focus();
  }

  function handleTabKeyDown(
    event: React.KeyboardEvent<HTMLButtonElement>,
    index: number,
  ) {
    let nextIndex: number | null = null;
    if (event.key === "ArrowRight") {
      nextIndex = (index + 1) % tabs.length;
    } else if (event.key === "ArrowLeft") {
      nextIndex = (index - 1 + tabs.length) % tabs.length;
    } else if (event.key === "Home") {
      nextIndex = 0;
    } else if (event.key === "End") {
      nextIndex = tabs.length - 1;
    }
    if (nextIndex == null) return;
    event.preventDefault();
    const nextTab = tabs[nextIndex];
    onActivate(nextTab.id);
    window.requestAnimationFrame(() => focusTab(nextTab.id));
  }

  return (
    <header
      className={`window-tabbar ${macTrafficLights ? "has-macos-controls" : ""}`}
      aria-label="窗口标签栏"
      data-tauri-drag-region
    >
      <div className="window-tab-history" aria-label="标签页历史">
        <button
          className="window-tab-history-button is-back"
          type="button"
          disabled={!canGoBack}
          onClick={onBack}
          aria-label="后退"
          title="后退"
        >
          <Icon name="arrow" size={15} />
        </button>
        <button
          className="window-tab-history-button"
          type="button"
          disabled={!canGoForward}
          onClick={onForward}
          aria-label="前进"
          title="前进"
        >
          <Icon name="arrow" size={15} />
        </button>
      </div>

      <div className="window-tab-track">
        <div
          className="window-tab-strip"
          role="tablist"
          aria-label="已打开的页面"
          ref={stripRef}
          data-tauri-drag-region
        >
          {tabs.map((tab, index) => {
            const active = tab.id === activeTabId;
            const showClose = tabs.length > 1;
            return (
              <div
                className={`window-tab ${active ? "is-active" : ""} ${
                  showClose ? "" : "has-no-close"
                }`}
                key={tab.id}
                data-tab-id={tab.id}
                role="presentation"
                onAuxClick={(event) => {
                  if (event.button === 1 && showClose) {
                    event.preventDefault();
                    onClose(tab.id);
                  }
                }}
              >
                <button
                  className="window-tab-activate"
                  type="button"
                  role="tab"
                  aria-selected={active}
                  tabIndex={active ? 0 : -1}
                  onClick={() => onActivate(tab.id)}
                  onKeyDown={(event) => handleTabKeyDown(event, index)}
                  title={tab.title}
                >
                  <Icon name={iconByView[tab.view]} size={14} />
                  <span>{tab.title}</span>
                </button>
                {showClose && (
                  <button
                    className="window-tab-close"
                    type="button"
                    onClick={(event) => {
                      event.stopPropagation();
                      onClose(tab.id);
                    }}
                    aria-label={`关闭 ${tab.title}`}
                    title={`关闭 ${tab.title}`}
                  >
                    <Icon name="close" size={11} />
                  </button>
                )}
              </div>
            );
          })}
        </div>

        <div className="window-tab-add-wrap" ref={addWrapRef}>
          <button
            className="window-tab-add"
            ref={addButtonRef}
            type="button"
            aria-label="打开页面"
            aria-haspopup="menu"
            aria-expanded={launcherOpen}
            title="打开页面"
            onClick={() => setLauncherOpen((current) => !current)}
          >
            <Icon name="plus" size={15} />
          </button>
          {launcherOpen && (
            <div className="window-tab-launcher" role="menu" aria-label="打开页面">
              <span className="window-tab-launcher-label">打开页面</span>
              {navigationItems.map((item) => (
                <button
                  key={item.view}
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setLauncherOpen(false);
                    onOpenView(item.view);
                  }}
                >
                  <Icon name={item.icon} size={15} />
                  <span>{item.label}</span>
                </button>
              ))}
            </div>
          )}
        </div>

        <div
          className="window-tabbar-drag-fill"
          data-tauri-drag-region
          aria-hidden="true"
        />
      </div>
    </header>
  );
}
