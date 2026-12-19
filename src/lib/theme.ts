export const THEME_STORAGE_KEY = "focuscode.theme";
export const THEME_CACHE_KEY = "focuscode.theme.preview";

export type ThemeId = "green" | "dark" | "white" | "deepseek" | "claude";

export type ThemeDefinition = {
  id: ThemeId;
  label: string;
  description: string;
  metaColor: string;
  swatches: [string, string, string, string];
};

export const THEMES: ThemeDefinition[] = [
  {
    id: "green",
    label: "绿色",
    description: "默认 · 专注护眼",
    metaColor: "#0e3b2f",
    swatches: ["#f3f4ef", "#ffffff", "#176951", "#13251f"],
  },
  {
    id: "dark",
    label: "暗色",
    description: "低亮度 · 夜间训练",
    metaColor: "#0f1110",
    swatches: ["#0f1110", "#171a18", "#56c99e", "#e6efe9"],
  },
  {
    id: "white",
    label: "白色",
    description: "黑白 · 极简理性",
    metaColor: "#ffffff",
    swatches: ["#f6f6f6", "#ffffff", "#18181b", "#e4e4e7"],
  },
  {
    id: "deepseek",
    label: "DeepSeek 蓝",
    description: "冷静 · 长时推理",
    metaColor: "#3154e8",
    swatches: ["#f4f7ff", "#ffffff", "#4d6bfe", "#1b2440"],
  },
  {
    id: "claude",
    label: "Claude 橙",
    description: "温暖 · 纸感阅读",
    metaColor: "#b85f3e",
    swatches: ["#faf7f2", "#fffdf9", "#d97757", "#3c2a20"],
  },
];

export const DEFAULT_THEME: ThemeId = "green";

export function normalizeTheme(value: unknown): ThemeId {
  return THEMES.some((theme) => theme.id === value)
    ? (value as ThemeId)
    : DEFAULT_THEME;
}

export function readCachedTheme(): ThemeId {
  if (typeof window === "undefined") return DEFAULT_THEME;
  try {
    return normalizeTheme(window.localStorage.getItem(THEME_CACHE_KEY));
  } catch {
    return DEFAULT_THEME;
  }
}

export function applyTheme(theme: ThemeId) {
  if (typeof document === "undefined") return;
  const normalized = normalizeTheme(theme);
  document.documentElement.dataset.theme = normalized;
  document.documentElement.style.colorScheme =
    normalized === "dark" ? "dark" : "light";
  const meta = THEMES.find((item) => item.id === normalized);
  const themeColor = document.querySelector<HTMLMetaElement>(
    'meta[name="theme-color"]',
  );
  if (meta && themeColor) themeColor.content = meta.metaColor;
}

export function cacheTheme(theme: ThemeId) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(THEME_CACHE_KEY, normalizeTheme(theme));
  } catch {
    // Theme persistence also lives in IndexedDB; a blocked paint cache is harmless.
  }
}
