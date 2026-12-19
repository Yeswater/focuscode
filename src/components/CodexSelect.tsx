import {
  Fragment,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Icon } from "./Icon";

export type CodexSelectOption = {
  value: string;
  label: string;
  description?: string;
  disabled?: boolean;
  group?: string;
};

type CodexSelectProps = {
  id?: string;
  value: string;
  options: CodexSelectOption[];
  onChange: (value: string) => void;
  ariaLabel?: string;
  title?: string;
  disabled?: boolean;
  className?: string;
  menuClassName?: string;
  menuMinWidth?: number;
  placeholder?: string;
  compact?: boolean;
  searchable?: boolean;
};

function matchesQuery(option: CodexSelectOption, query: string) {
  if (!query) return true;
  return [option.label, option.description, option.group]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
    .includes(query);
}

export function CodexSelect({
  id,
  value,
  options,
  onChange,
  ariaLabel,
  title,
  disabled = false,
  className = "",
  menuClassName = "",
  menuMinWidth,
  placeholder = "请选择",
  compact = false,
  searchable,
}: CodexSelectProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(-1);
  const [menuStyle, setMenuStyle] = useState<CSSProperties>({});
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const baseId = useId().replace(/:/g, "");
  const listboxId = `${baseId}-listbox`;

  const selectedOption = options.find((option) => option.value === value);
  const selectedIndex = options.findIndex(
    (option) => option.value === value && !option.disabled,
  );
  const showSearch = searchable ?? options.length > 10;
  const hasDescription = options.some((option) => Boolean(option.description));
  const normalizedQuery = query.trim().toLowerCase();
  const filteredOptions = useMemo(
    () => options.filter((option) => matchesQuery(option, normalizedQuery)),
    [normalizedQuery, options],
  );
  const enabledIndexes = useMemo(
    () =>
      filteredOptions.reduce<number[]>((indexes, option, index) => {
        if (!option.disabled) indexes.push(index);
        return indexes;
      }, []),
    [filteredOptions],
  );

  function closeMenu(restoreFocus = false) {
    setOpen(false);
    setQuery("");
    setActiveIndex(-1);
    if (restoreFocus) {
      window.requestAnimationFrame(() => triggerRef.current?.focus());
    }
  }

  function updateMenuPosition() {
    const trigger = triggerRef.current;
    if (!trigger) return;
    const rect = trigger.getBoundingClientRect();
    const viewportPadding = 8;
    const gap = 6;
    const minimumWidth = menuMinWidth ?? (hasDescription ? 250 : 176);
    const width = Math.min(
      Math.max(rect.width, minimumWidth),
      window.innerWidth - viewportPadding * 2,
      360,
    );
    let left = rect.left;
    if (left + width > window.innerWidth - viewportPadding) {
      left = Math.max(viewportPadding, window.innerWidth - viewportPadding - width);
    }
    const estimatedRows = Math.max(filteredOptions.length, 1);
    const estimatedHeight = Math.min(
      320,
      (showSearch ? 42 : 10) +
        (hasDescription ? 54 : 36) * estimatedRows +
        (normalizedQuery ? 0 : 0),
    );
    const below = window.innerHeight - rect.bottom - gap - viewportPadding;
    const above = rect.top - gap - viewportPadding;
    const openAbove =
      below < Math.min(estimatedHeight, 220) && above > below;
    const maxHeight = Math.max(
      150,
      Math.min(320, openAbove ? above : below),
    );
    setMenuStyle({
      left,
      width,
      maxHeight,
      ...(openAbove
        ? { bottom: window.innerHeight - rect.top + gap }
        : { top: rect.bottom + gap }),
    });
  }

  function openMenu(direction: 1 | -1 = 1) {
    if (disabled) return;
    setQuery("");
    const fallback =
      direction === -1
        ? [...options]
            .map((option, index) => ({ option, index }))
            .reverse()
            .find((item) => !item.option.disabled)?.index ?? -1
        : options.findIndex((option) => !option.disabled);
    setActiveIndex(selectedIndex >= 0 ? selectedIndex : fallback);
    setOpen(true);
  }

  function commit(nextValue: string) {
    onChange(nextValue);
    closeMenu(true);
  }

  function moveActive(direction: 1 | -1) {
    if (!enabledIndexes.length) return;
    const currentPosition = enabledIndexes.indexOf(activeIndex);
    const nextPosition =
      currentPosition < 0
        ? direction === 1
          ? 0
          : enabledIndexes.length - 1
        : (currentPosition + direction + enabledIndexes.length) %
          enabledIndexes.length;
    setActiveIndex(enabledIndexes[nextPosition]);
  }

  function handleMenuKeyDown(event: ReactKeyboardEvent<HTMLElement>) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (event.key === "ArrowDown") {
      event.preventDefault();
      moveActive(1);
      return;
    }
    if (event.key === "ArrowUp") {
      event.preventDefault();
      moveActive(-1);
      return;
    }
    if (event.key === "Home") {
      event.preventDefault();
      if (enabledIndexes.length) setActiveIndex(enabledIndexes[0]);
      return;
    }
    if (event.key === "End") {
      event.preventDefault();
      if (enabledIndexes.length) {
        setActiveIndex(enabledIndexes[enabledIndexes.length - 1]);
      }
      return;
    }
    if (event.key === "Enter" && activeIndex >= 0) {
      const option = filteredOptions[activeIndex];
      if (option && !option.disabled) {
        event.preventDefault();
        commit(option.value);
      }
      return;
    }
    if (event.key === "Tab") {
      closeMenu(true);
    }
  }

  function handleTriggerKeyDown(event: ReactKeyboardEvent<HTMLButtonElement>) {
    if (open) {
      handleMenuKeyDown(event);
      return;
    }
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      openMenu(event.key === "ArrowUp" ? -1 : 1);
      return;
    }
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      openMenu(1);
    }
  }

  useLayoutEffect(() => {
    if (!open) return;
    updateMenuPosition();
    // The menu depends on the rendered trigger and filtered list height.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, filteredOptions.length, showSearch]);

  useEffect(() => {
    if (!open) return;
    const onViewportChange = () => updateMenuPosition();
    window.addEventListener("resize", onViewportChange);
    window.addEventListener("scroll", onViewportChange, true);
    return () => {
      window.removeEventListener("resize", onViewportChange);
      window.removeEventListener("scroll", onViewportChange, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, filteredOptions.length, showSearch]);

  useEffect(() => {
    if (!open) return;
    function handleOutsidePointer(event: PointerEvent) {
      const target = event.target as Node | null;
      if (
        target &&
        (triggerRef.current?.contains(target) || menuRef.current?.contains(target))
      ) {
        return;
      }
      closeMenu();
    }
    document.addEventListener("pointerdown", handleOutsidePointer, true);
    return () =>
      document.removeEventListener("pointerdown", handleOutsidePointer, true);
  }, [open]);

  useEffect(() => {
    if (!open || !showSearch) return;
    const frame = window.requestAnimationFrame(() => {
      searchRef.current?.focus();
    });
    return () => window.cancelAnimationFrame(frame);
  }, [open, showSearch]);

  useEffect(() => {
    if (!open || activeIndex < 0) return;
    const active = menuRef.current?.querySelector<HTMLElement>(
      `[data-option-index="${activeIndex}"]`,
    );
    active?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  useEffect(() => {
    if (disabled && open) closeMenu();
  }, [disabled, open]);

  let previousGroup: string | undefined;
  const menu =
    open && typeof document !== "undefined"
      ? createPortal(
          <div
            ref={menuRef}
            id={listboxId}
            className={`fc-select-menu ${hasDescription ? "has-description" : ""} ${menuClassName}`.trim()}
            role="listbox"
            aria-label={ariaLabel}
            aria-activedescendant={
              activeIndex >= 0 ? `${baseId}-option-${activeIndex}` : undefined
            }
            style={menuStyle}
            onKeyDown={handleMenuKeyDown}
          >
            {showSearch && (
              <div className="fc-select-search">
                <Icon name="search" size={14} />
                <input
                  ref={searchRef}
                  value={query}
                  onChange={(event) => {
                    setQuery(event.target.value);
                    setActiveIndex(-1);
                  }}
                  placeholder="搜索选项..."
                  aria-label="搜索选项"
                  spellCheck={false}
                  autoComplete="off"
                />
              </div>
            )}
            <div className="fc-select-options">
              {filteredOptions.map((option, index) => {
                const showGroup =
                  Boolean(option.group) && option.group !== previousGroup;
                previousGroup = option.group;
                const selected = option.value === value;
                return (
                  <Fragment key={option.value}>
                    {showGroup && (
                      <div className="fc-select-group">{option.group}</div>
                    )}
                    <button
                      type="button"
                      id={`${baseId}-option-${index}`}
                      role="option"
                      aria-selected={selected}
                      aria-disabled={option.disabled || undefined}
                      tabIndex={-1}
                      disabled={option.disabled}
                      data-option-index={index}
                      data-active={index === activeIndex || undefined}
                      className={`fc-select-option ${
                        selected ? "is-selected" : ""
                      } ${index === activeIndex ? "is-active" : ""}`}
                      onMouseEnter={() => {
                        if (!option.disabled) setActiveIndex(index);
                      }}
                      onClick={() => commit(option.value)}
                    >
                      <span className="fc-select-check" aria-hidden="true">
                        {selected && <Icon name="check" size={13} />}
                      </span>
                      <span className="fc-select-option-copy">
                        <span className="fc-select-option-label">
                          {option.label}
                        </span>
                        {option.description && (
                          <small>{option.description}</small>
                        )}
                      </span>
                    </button>
                  </Fragment>
                );
              })}
              {!filteredOptions.length && (
                <div className="fc-select-empty">没有匹配项</div>
              )}
            </div>
          </div>,
          document.body,
        )
      : null;

  return (
    <div
      className={`fc-select ${compact ? "is-compact" : ""} ${className}`.trim()}
    >
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className="fc-select-trigger"
        role="combobox"
        aria-label={ariaLabel}
        aria-haspopup="listbox"
        aria-controls={open ? listboxId : undefined}
        aria-expanded={open}
        aria-activedescendant={
          open && activeIndex >= 0
            ? `${baseId}-option-${activeIndex}`
            : undefined
        }
        title={title}
        disabled={disabled}
        onClick={() => {
          if (open) closeMenu();
          else openMenu(1);
        }}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className="fc-select-value">
          {selectedOption?.label ?? placeholder}
        </span>
        <Icon name="chevron" size={14} className="fc-select-chevron" />
      </button>
      {menu}
    </div>
  );
}
