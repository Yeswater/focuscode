import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { hot200Problems } from "../data/hot200";
import { patterns } from "../data/patterns";
import {
  buildCommandEntries,
  searchCommands,
  type CommandAction,
  type CommandEntry,
} from "../lib/command-search";
import type { AppSnapshot, Topic } from "../types";
import { Icon } from "./Icon";

type CommandPaletteProps = {
  topics: Topic[];
  snapshot: AppSnapshot;
  onSelect: (action: CommandAction) => void;
  onClose: () => void;
};

function highlightMatches(text: string, query: string): ReactNode {
  const tokens = query
    .trim()
    .toLowerCase()
    .split(/\s+/)
    .map((token) => token.replace(/^#/, ""))
    .filter(Boolean);
  if (!tokens.length) return text;
  const lower = text.toLowerCase();
  const ranges: Array<[number, number]> = [];
  for (const token of tokens) {
    let from = 0;
    while (from < lower.length) {
      const found = lower.indexOf(token, from);
      if (found < 0) break;
      ranges.push([found, found + token.length]);
      from = found + token.length;
    }
  }
  if (!ranges.length) return text;
  ranges.sort((left, right) => left[0] - right[0]);
  const merged: Array<[number, number]> = [];
  for (const range of ranges) {
    const last = merged[merged.length - 1];
    if (last && range[0] <= last[1]) {
      last[1] = Math.max(last[1], range[1]);
    } else {
      merged.push([range[0], range[1]]);
    }
  }
  const parts: ReactNode[] = [];
  let cursor = 0;
  merged.forEach(([start, end], index) => {
    if (start > cursor) parts.push(text.slice(cursor, start));
    parts.push(<mark key={`match-${index}`}>{text.slice(start, end)}</mark>);
    cursor = end;
  });
  if (cursor < text.length) parts.push(text.slice(cursor));
  return parts;
}

function EntryIcon({ entry }: { entry: CommandEntry }) {
  if (entry.monogram) {
    return (
      <span
        className="command-item-icon"
        style={
          entry.accent && entry.soft
            ? { color: entry.accent, background: entry.soft, borderColor: entry.soft }
            : undefined
        }
        aria-hidden="true"
      >
        {entry.monogram}
      </span>
    );
  }
  if (entry.number !== undefined && !entry.icon) {
    return (
      <span className="command-item-icon command-item-number" aria-hidden="true">
        #{entry.number}
      </span>
    );
  }
  return (
    <span className="command-item-icon" aria-hidden="true">
      <Icon name={entry.icon ?? "spark"} size={17} />
    </span>
  );
}

export function CommandPalette({
  topics,
  snapshot,
  onSelect,
  onClose,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const isMac = /Mac|iPhone|iPad/.test(navigator.platform);
  const mod = isMac ? "⌘" : "Ctrl";

  const entries = useMemo(
    () =>
      buildCommandEntries({
        topics,
        hot200: hot200Problems,
        patterns,
        snapshot,
      }),
    [topics, snapshot],
  );
  const sections = useMemo(
    () => searchCommands(entries, query),
    [entries, query],
  );
  const flatItems = useMemo(
    () => sections.flatMap((section) => section.items),
    [sections],
  );
  const activeIndex = Math.min(
    selectedIndex,
    Math.max(flatItems.length - 1, 0),
  );
  const activeItem = flatItems[activeIndex];
  const trimmedQuery = query.trim();

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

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
      `[data-command-index="${activeIndex}"]`,
    );
    node?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, sections]);

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.nativeEvent.isComposing) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      if (!flatItems.length) return;
      const step = event.key === "ArrowDown" ? 1 : -1;
      const length = flatItems.length;
      setSelectedIndex((current) => {
        const clamped = Math.min(current, length - 1);
        return (clamped + step + length) % length;
      });
      return;
    }
    if (event.key === "Enter") {
      event.preventDefault();
      if (activeItem) onSelect(activeItem.action);
    }
  }

  let itemIndex = 0;

  return (
    <div
      className="command-backdrop"
      role="presentation"
      onMouseDown={() => onClose()}
    >
      <section
        className="command-palette"
        role="dialog"
        aria-modal="true"
        aria-label="搜索 FocusCode"
        onMouseDown={(event) => event.stopPropagation()}
        onKeyDown={handleKeyDown}
      >
        <header className="command-search-row">
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <circle cx="10.5" cy="10.5" r="6.5" />
            <path d="m16 16 5 5" />
          </svg>
          <input
            ref={inputRef}
            id="command-search-input"
            className="command-input"
            type="text"
            role="combobox"
            aria-expanded="true"
            aria-controls="command-results"
            aria-activedescendant={
              activeItem ? `command-option-${activeIndex}` : undefined
            }
            aria-autocomplete="list"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="搜索题目、题型、页面或操作..."
          />
          <button
            className="command-esc"
            type="button"
            onClick={onClose}
            aria-label="关闭搜索"
            title="关闭搜索 (Esc)"
          >
            esc
          </button>
        </header>

        <div
          ref={listRef}
          id="command-results"
          className="command-list"
          role="listbox"
          aria-label="搜索结果"
        >
          {sections.length === 0 ? (
            <div className="command-empty" role="status">
              <strong>没有找到「{trimmedQuery}」</strong>
              <span>
                可以试试题目名、题号（如 #15）、标签、题型，或“设置”等关键词
              </span>
            </div>
          ) : (
            sections.map((section) => (
              <section
                className="command-group"
                key={section.id}
                role="group"
                aria-label={section.label}
              >
                <div className="command-group-head">
                  <span>{section.label}</span>
                  {section.total > section.items.length && (
                    <small>
                      显示 {section.items.length} / {section.total}
                    </small>
                  )}
                </div>
                {section.items.map((entry) => {
                  const index = itemIndex++;
                  const active = index === activeIndex;
                  return (
                    <div
                      key={entry.id}
                      id={`command-option-${index}`}
                      data-command-index={index}
                      className={`command-item ${active ? "is-active" : ""}`}
                      role="option"
                      aria-selected={active}
                      onMouseEnter={() => {
                        if (!active) setSelectedIndex(index);
                      }}
                      onClick={() => onSelect(entry.action)}
                    >
                      <EntryIcon entry={entry} />
                      <span className="command-item-copy">
                        <strong>
                          {highlightMatches(entry.title, trimmedQuery)}
                        </strong>
                        {entry.subtitle && (
                          <small>{entry.subtitle}</small>
                        )}
                      </span>
                      <span className="command-item-side">
                        {entry.statusLabel && (
                          <span className="command-badge status">
                            {entry.statusLabel}
                          </span>
                        )}
                        {entry.badge && (
                          <span
                            className={`command-badge ${entry.badgeTone ?? ""}`}
                          >
                            {entry.badge}
                          </span>
                        )}
                        {active && (
                          <span className="command-enter" aria-hidden="true">
                            ↵
                          </span>
                        )}
                      </span>
                    </div>
                  );
                })}
              </section>
            ))
          )}
        </div>

        <footer className="command-foot">
          <span className="command-foot-keys">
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
            <span className="command-foot-mod">
              <kbd>{mod}</kbd>
              <kbd>K</kbd> 唤起
            </span>
          </span>
          <span>
            {trimmedQuery
              ? `${flatItems.length} 项结果`
              : "FocusCode 命令面板"}
          </span>
        </footer>
      </section>
    </div>
  );
}
