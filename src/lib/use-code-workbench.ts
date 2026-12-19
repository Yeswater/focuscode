import { useEffect, useState } from "react";
import { peekDocument } from "./persistence";
import { numberCodec, usePersistentValue } from "./persistent-value";

export const EDITOR_FONT_STORAGE_KEY = "focuscode.editor.fontSize";
export const DEFAULT_EDITOR_FONT_SIZE = 13;
export const MIN_EDITOR_FONT_SIZE = 11;
export const MAX_EDITOR_FONT_SIZE = 22;

const LEGACY_FONT_KEYS = [
  "focuscode.lc.editorFontSize",
  "focuscode.nc.editorFontSize",
];

export function clampEditorFontSize(value: number) {
  return Math.min(
    MAX_EDITOR_FONT_SIZE,
    Math.max(MIN_EDITOR_FONT_SIZE, Math.round(value)),
  );
}

function initialFontSize() {
  for (const key of [EDITOR_FONT_STORAGE_KEY, ...LEGACY_FONT_KEYS]) {
    const document = peekDocument("learning", `setting:${key}`);
    if (typeof document?.value === "number" && Number.isFinite(document.value)) {
      return clampEditorFontSize(document.value);
    }
  }
  return DEFAULT_EDITOR_FONT_SIZE;
}

export function useCodeWorkbench(options: {
  active: boolean;
  containerSelector: string;
  editorId: string;
  inputIds?: string[];
  onToggleConsole: () => void;
}) {
  const [fontSize, setFontSize] = usePersistentValue(
    "learning",
    `setting:${EDITOR_FONT_STORAGE_KEY}`,
    initialFontSize(),
    numberCodec(clampEditorFontSize),
    {
      legacyLocalStorage: true,
      legacyKey: EDITOR_FONT_STORAGE_KEY,
    },
  );
  const [maximized, setMaximized] = useState(false);
  const { active, containerSelector, editorId, inputIds, onToggleConsole } =
    options;

  useEffect(() => {
    if (!active) return;
    function handleKeydown(event: KeyboardEvent) {
      if (
        event.defaultPrevented ||
        event.shiftKey ||
        event.altKey ||
        document.querySelector('[aria-modal="true"]')
      ) {
        return;
      }
      const modifier = event.metaKey || event.ctrlKey;
      if (!modifier) return;
      const key = event.key.toLowerCase();
      if (event.code === "KeyJ" || key === "j") {
        event.preventDefault();
        if (!event.repeat) onToggleConsole();
        return;
      }
      const target = event.target;
      const insideWorkbench =
        target instanceof Element &&
        Boolean(target.closest(containerSelector));
      const focusedId = document.activeElement?.id ?? "";
      const focused =
        focusedId === editorId ||
        Boolean(inputIds?.includes(focusedId)) ||
        insideWorkbench;
      if (!focused) return;
      if (
        event.code === "Equal" ||
        event.code === "NumpadAdd" ||
        event.key === "=" ||
        event.key === "+"
      ) {
        event.preventDefault();
        setFontSize((current) => clampEditorFontSize(current + 1));
        return;
      }
      if (
        event.code === "Minus" ||
        event.code === "NumpadSubtract" ||
        event.key === "-"
      ) {
        event.preventDefault();
        setFontSize((current) => clampEditorFontSize(current - 1));
        return;
      }
      if (
        event.code === "Digit0" ||
        event.code === "Numpad0" ||
        event.key === "0"
      ) {
        event.preventDefault();
        setFontSize(DEFAULT_EDITOR_FONT_SIZE);
      }
    }
    window.addEventListener("keydown", handleKeydown);
    return () => window.removeEventListener("keydown", handleKeydown);
  }, [active, containerSelector, editorId, inputIds, onToggleConsole]);

  return {
    fontSize,
    percent: Math.round((fontSize / DEFAULT_EDITOR_FONT_SIZE) * 100),
    decreaseFont: () =>
      setFontSize((current) => clampEditorFontSize(current - 1)),
    increaseFont: () =>
      setFontSize((current) => clampEditorFontSize(current + 1)),
    resetFont: () => setFontSize(DEFAULT_EDITOR_FONT_SIZE),
    maximized,
    toggleMaximized: () => setMaximized((current) => !current),
  };
}
