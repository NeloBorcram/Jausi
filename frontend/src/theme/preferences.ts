import { ref } from "vue";

export const themes = [
  "classic",
  "elegant",
  "light",
  "dark",
  "contrast",
] as const;
export type Theme = (typeof themes)[number];
export const themeStorageKey = "jausi.theme";
export const selectedTheme = ref<Theme>("classic");

export function normalizeTheme(value: unknown): Theme {
  return typeof value === "string" && themes.includes(value as Theme)
    ? (value as Theme)
    : "classic";
}

function storedTheme(): Theme {
  try {
    return normalizeTheme(globalThis.localStorage?.getItem(themeStorageKey));
  } catch {
    return "classic";
  }
}

function applyTheme(theme: Theme): void {
  selectedTheme.value = theme;
  if (typeof document === "undefined") return;
  if (theme === "classic") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

export function initializeTheme(): void {
  applyTheme(storedTheme());
}

export function setTheme(value: unknown): void {
  const theme = normalizeTheme(value);
  applyTheme(theme);
  try {
    if (theme === "classic")
      globalThis.localStorage?.removeItem(themeStorageKey);
    else globalThis.localStorage?.setItem(themeStorageKey, theme);
  } catch {
    // Appearance still works for the current page when browser storage is blocked.
  }
}
