import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type ChangeEvent,
  type KeyboardEvent,
  type UIEvent,
} from "react";
import {
  getJavaCompletions,
  type JavaCompletion,
} from "../lib/java-completions";
import { isJavaCodeContext, tokenizeJava } from "../lib/java-highlight";

type JavaEditorProps = {
  id?: string;
  value: string;
  onChange: (value: string) => void;
  onRun?: () => void;
  fontSize?: number;
  ariaLabel: string;
  className?: string;
};

type CompletionState = {
  start: number;
  end: number;
  items: JavaCompletion[];
  selected: number;
  left: number;
  top: number;
};

const kindLabels: Record<JavaCompletion["kind"], string> = {
  keyword: "K",
  type: "T",
  method: "M",
  snippet: "S",
};

function wordBeforeCaret(value: string, caret: number) {
  let start = caret;
  while (start > 0 && /[A-Za-z0-9_$]/.test(value[start - 1])) start -= 1;
  return { start, word: value.slice(start, caret) };
}

function caretPopupPosition(
  input: HTMLTextAreaElement,
  nextValue: string,
  caret: number,
) {
  const style = window.getComputedStyle(input);
  const fontSize = Number.parseFloat(style.fontSize) || 13;
  const lineHeight =
    Number.parseFloat(style.lineHeight) || Math.round(fontSize * 1.66);
  const paddingLeft = Number.parseFloat(style.paddingLeft) || 16;
  const paddingTop = Number.parseFloat(style.paddingTop) || 14;
  const before = nextValue.slice(0, caret);
  const lines = before.split("\n");
  const lineIndex = lines.length - 1;
  const column = lines[lines.length - 1]?.length ?? 0;
  const rawLeft =
    paddingLeft + column * fontSize * 0.6 - input.scrollLeft;
  const rawTop =
    paddingTop + (lineIndex + 1) * lineHeight - input.scrollTop + 4;
  const maxLeft = Math.max(8, input.clientWidth - 292);
  const maxTop = Math.max(8, input.clientHeight - 218);
  return {
    left: Math.max(8, Math.min(rawLeft, maxLeft)),
    top: Math.max(8, Math.min(rawTop, maxTop)),
  };
}

export function JavaEditor({
  id,
  value,
  onChange,
  onRun,
  fontSize = 13,
  ariaLabel,
  className = "",
}: JavaEditorProps) {
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const highlightRef = useRef<HTMLPreElement>(null);
  const [completion, setCompletion] = useState<CompletionState | null>(null);
  const tokens = useMemo(() => tokenizeJava(value), [value]);

  function syncScroll(input: HTMLTextAreaElement) {
    const highlight = highlightRef.current;
    if (!highlight) return;
    highlight.scrollTop = input.scrollTop;
    highlight.scrollLeft = input.scrollLeft;
  }

  function closeCompletion() {
    setCompletion((current) => (current ? null : current));
  }

  function openCompletion(
    input: HTMLTextAreaElement,
    nextValue: string,
    caret: number,
    explicit: boolean,
  ) {
    if (!isJavaCodeContext(nextValue, caret)) {
      closeCompletion();
      return;
    }
    const { start, word } = wordBeforeCaret(nextValue, caret);
    if (!explicit && (!word || !/^[A-Za-z_$]/.test(word))) {
      closeCompletion();
      return;
    }
    const items = getJavaCompletions(word, explicit ? 14 : 10);
    if (!items.length) {
      closeCompletion();
      return;
    }
    const position = caretPopupPosition(input, nextValue, caret);
    setCompletion({
      start,
      end: caret,
      items,
      selected: 0,
      ...position,
    });
  }

  function handleChange(event: ChangeEvent<HTMLTextAreaElement>) {
    const nextValue = event.target.value;
    const caret = event.target.selectionStart;
    onChange(nextValue);
    openCompletion(event.target, nextValue, caret, false);
  }

  function applyCompletion(item: JavaCompletion) {
    if (!completion) return;
    let insert = item.insert;
    let cursorOffset = insert.length;
    const marker = insert.indexOf("$0");
    if (marker >= 0) {
      cursorOffset = marker;
      insert = insert.replace("$0", "");
    }
    const nextValue =
      value.slice(0, completion.start) + insert + value.slice(completion.end);
    const nextCaret = completion.start + cursorOffset;
    onChange(nextValue);
    setCompletion(null);
    window.requestAnimationFrame(() => {
      const input = inputRef.current;
      if (!input) return;
      input.focus();
      input.setSelectionRange(nextCaret, nextCaret);
      syncScroll(input);
    });
  }

  function handleKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.nativeEvent.isComposing) return;
    if (completion) {
      if (event.key === "ArrowDown" || event.key === "ArrowUp") {
        event.preventDefault();
        const step = event.key === "ArrowDown" ? 1 : -1;
        setCompletion((current) => {
          if (!current) return current;
          const next =
            (current.selected + step + current.items.length) %
            current.items.length;
          return { ...current, selected: next };
        });
        return;
      }
      if (
        (event.key === "Enter" || event.key === "Tab") &&
        !event.shiftKey &&
        !event.metaKey &&
        !event.ctrlKey &&
        !event.altKey
      ) {
        event.preventDefault();
        applyCompletion(completion.items[completion.selected]);
        return;
      }
      if (event.key === "Escape") {
        event.preventDefault();
        setCompletion(null);
        return;
      }
      if (["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) {
        setCompletion(null);
      }
    }

    if (onRun && (event.metaKey || event.ctrlKey) && event.key === "Enter") {
      event.preventDefault();
      onRun();
      return;
    }
    if (
      (event.ctrlKey || event.metaKey) &&
      (event.code === "Space" || event.key === " ")
    ) {
      event.preventDefault();
      openCompletion(event.currentTarget, value, event.currentTarget.selectionStart, true);
      return;
    }
    if (event.altKey && event.key === "/") {
      event.preventDefault();
      openCompletion(event.currentTarget, value, event.currentTarget.selectionStart, true);
    }
  }

  function handleScroll(event: UIEvent<HTMLTextAreaElement>) {
    syncScroll(event.currentTarget);
    if (completion) setCompletion(null);
  }

  useEffect(() => {
    const input = inputRef.current;
    if (input) syncScroll(input);
  }, [fontSize, value]);

  return (
    <div
      className={`java-editor ${className}`.trim()}
      style={{ "--editor-font-size": `${fontSize}px` } as CSSProperties}
    >
      <pre
        ref={highlightRef}
        className="java-editor-highlight"
        aria-hidden="true"
      >
        <code>
          {tokens.map((token, index) =>
            token.type === "plain" ? (
              <span key={`${index}-${token.value.length}`}>{token.value}</span>
            ) : (
              <span
                key={`${index}-${token.type}`}
                className={`java-token-${token.type}`}
              >
                {token.value}
              </span>
            ),
          )}
          {" "}
        </code>
      </pre>
      <textarea
        ref={inputRef}
        id={id}
        className="code-editor java-editor-input"
        value={value}
        onChange={handleChange}
        onKeyDown={handleKeyDown}
        onScroll={handleScroll}
        onBlur={() => setCompletion(null)}
        wrap="off"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        autoComplete="off"
        aria-label={ariaLabel}
      />
      {completion && (
        <div
          className="java-completion"
          role="listbox"
          aria-label="Java 补全建议"
          style={{ left: completion.left, top: completion.top }}
          onMouseDown={(event) => event.preventDefault()}
        >
          {completion.items.map((item, index) => (
            <button
              key={`${item.kind}-${item.label}`}
              type="button"
              role="option"
              tabIndex={-1}
              aria-selected={index === completion.selected}
              className={`java-completion-item ${
                index === completion.selected ? "is-active" : ""
              }`}
              onMouseEnter={() =>
                setCompletion((current) =>
                  current ? { ...current, selected: index } : current,
                )
              }
              onClick={() => applyCompletion(item)}
            >
              <span className={`java-completion-kind kind-${item.kind}`}>
                {kindLabels[item.kind]}
              </span>
              <span className="java-completion-copy">
                <strong>{item.label}</strong>
                <small>{item.detail}</small>
              </span>
              {index === completion.selected && <kbd>Tab</kbd>}
            </button>
          ))}
          <div className="java-completion-foot">
            ↑↓ 选择 · Tab / Enter 插入 · Esc 关闭
          </div>
        </div>
      )}
    </div>
  );
}
