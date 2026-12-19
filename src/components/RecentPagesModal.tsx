import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
} from "react";
import type { AppView } from "../types";
import { Icon, type IconName } from "./Icon";

export type RecentPageItem = {
  tabId: string;
  title: string;
  view: AppView;
  isOpen: boolean;
  isActive: boolean;
};

type RecentPagesModalProps = {
  items: RecentPageItem[];
  onSelect: (tabId: string) => void;
  onClose: () => void;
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

const labelByView: Record<AppView, string> = {
  home: "今日计划",
  hot200: "Hot 200 题单",
  leetcode: "LeetCode",
  nowcoder: "牛客",
  practice: "手撕训练",
  mock: "模拟面试",
  patterns: "速查手册",
  library: "讲解工坊",
  agent: "Agent",
};

function preferredSelection(items: RecentPageItem[]) {
  const index = items.findIndex((item) => !item.isActive);
  return index >= 0 ? index : 0;
}

export function RecentPagesModal({
  items,
  onSelect,
  onClose,
}: RecentPagesModalProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(() =>
    preferredSelection(items),
  );
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const mod = isMac ? "⌘" : "Ctrl";

  const filtered = useMemo(() => {
    const keyword = query.trim().toLowerCase();
    if (!keyword) return items;
    return items.filter((item) =>
      `${item.title} ${labelByView[item.view]} ${item.isActive ? "当前" : item.isOpen ? "已打开" : "已关闭"}`
        .toLowerCase()
        .includes(keyword),
    );
  }, [items, query]);
  const activeIndex = Math.min(
    selectedIndex,
    Math.max(filtered.length - 1, 0),
  );
  const activeItem = filtered[activeIndex];
  const itemKey = items.map((item) => item.tabId).join("|");

  useEffect(() => {
    setSelectedIndex(preferredSelection(filtered));
  }, [itemKey, query]);

  useEffect(() => {
    const previousFocus =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    inputRef.current?.focus();
    return () => {
      if (previousFocus?.isConnected) previousFocus.focus();
    };
  }, []);

  useEffect(() => {
    function handleEscape(event: globalThis.KeyboardEvent) {
      if (event.key !== "Escape") return;
      event.preventDefault();
      onCloseRef.current();
    }
    window.addEventListener("keydown", handleEscape);
    return () => window.removeEventListener("keydown", handleEscape);
  }, []);

  useEffect(() => {
    const node = listRef.current?.querySelector<HTMLElement>(
      `[data-recent-index="${activeIndex}"]`,
    );
    node?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, filtered]);

  function selectItem(item: RecentPageItem | undefined) {
    if (!item) return;
    onSelect(item.tabId);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!filtered.length) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      setSelectedIndex((current) =>
        (Math.min(current, filtered.length - 1) + step + filtered.length) %
        filtered.length,
      );
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      selectItem(activeItem);
    }
  }

  return (
    <div
      className="recent-pages-backdrop"
      role="presentation"
      onMouseDown={onClose}
    >
      <section
        className="recent-pages-popup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="recent-pages-title"
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <header className="recent-pages-head">
          <div className="recent-pages-heading">
            <span className="recent-pages-mark" aria-hidden="true">
              <Icon name="clock" size={17} />
            </span>
            <div>
              <span className="eyebrow">Quick Switch</span>
              <h2 id="recent-pages-title">最近打开的页面</h2>
            </div>
          </div>
          <button
            className="command-esc"
            type="button"
            onClick={onClose}
            aria-label="关闭最近页面"
            title="关闭最近页面 (Esc)"
          >
            esc
          </button>
        </header>

        <div className="recent-pages-search">
          <Icon name="search" size={15} />
          <input
            ref={inputRef}
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="recent-pages-list"
            aria-activedescendant={
              activeItem ? `recent-page-${activeIndex}` : undefined
            }
            aria-autocomplete="list"
            autoComplete="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="筛选最近页面..."
            aria-label="筛选最近页面"
          />
          <span>
            {filtered.length}/{items.length}
          </span>
        </div>

        <div
          ref={listRef}
          id="recent-pages-list"
          className="recent-pages-list"
          role="listbox"
          aria-label="最近打开的页面"
        >
          {!filtered.length ? (
            <div className="recent-pages-empty" role="status">
              <strong>没有匹配的最近页面</strong>
              <span>换一个关键词，或清空筛选。</span>
            </div>
          ) : (
            filtered.map((item, index) => {
              const active = index === activeIndex;
              return (
                <button
                  key={item.tabId}
                  id={`recent-page-${index}`}
                  data-recent-index={index}
                  type="button"
                  className={`recent-page-item ${active ? "is-active" : ""}`}
                  role="option"
                  aria-selected={active}
                  onMouseEnter={() => {
                    if (!active) setSelectedIndex(index);
                  }}
                  onClick={() => selectItem(item)}
                >
                  <span className="recent-page-order">{index + 1}</span>
                  <span className="recent-page-icon" aria-hidden="true">
                    <Icon name={iconByView[item.view]} size={16} />
                  </span>
                  <span className="recent-page-copy">
                    <strong>{item.title}</strong>
                    <small>
                      {labelByView[item.view]} ·{" "}
                      {item.isActive
                        ? "当前页面"
                        : item.isOpen
                          ? "已打开"
                          : "已关闭"}
                    </small>
                  </span>
                  <span className="recent-page-side">
                    {item.isActive && (
                      <span className="recent-page-badge is-current">当前</span>
                    )}
                    {!item.isOpen && (
                      <span className="recent-page-badge is-closed">已关闭</span>
                    )}
                    {active && <span className="recent-page-enter">↵</span>}
                  </span>
                </button>
              );
            })
          )}
        </div>

        <footer className="recent-pages-foot">
          <span className="recent-pages-keys">
            <span>
              <kbd>↑</kbd>
              <kbd>↓</kbd> 选择
            </span>
            <span>
              <kbd>↵</kbd> 打开
            </span>
            <span>
              <kbd>esc</kbd> 关闭
            </span>
          </span>
          <span className="recent-pages-foot-tip">
            <kbd>{mod}</kbd>
            <kbd>E</kbd> 唤起
          </span>
        </footer>
      </section>
    </div>
  );
}
