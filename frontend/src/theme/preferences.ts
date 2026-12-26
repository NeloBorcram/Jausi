import { ref } from "vue";

export const themes = [
  "classic",
  "elegant",
  "light",
  "dark",
  "contrast",
  "system",
] as const;
export type Theme = (typeof themes)[number];
export const themeStorageKey = "jausi.theme";
export const selectedTheme = ref<Theme>("classic");

function defaultTheme(): Theme {
  const hostname = globalThis.location?.hostname;
  return hostname === "app.jausi.at" || hostname === "app-staging.jausi.at"
    ? "elegant"
    : "classic";
}

export function normalizeTheme(value: unknown): Theme {
  return typeof value === "string" && themes.includes(value as Theme)
    ? (value as Theme)
    : defaultTheme();
}

function storedTheme(): Theme {
  try {
    return normalizeTheme(globalThis.localStorage?.getItem(themeStorageKey));
  } catch {
    return defaultTheme();
  }
}

let stopSystemListener: (() => void) | undefined;

function paintTheme(theme: Exclude<Theme, "system">): void {
  if (typeof document === "undefined") return;
  if (theme === "classic") delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = theme;
}

function applyTheme(theme: Theme): void {
  stopSystemListener?.();
  stopSystemListener = undefined;
  selectedTheme.value = theme;
  if (theme !== "system") {
    paintTheme(theme);
    return;
  }
  try {
    const preference = globalThis.matchMedia("(prefers-color-scheme: dark)");
    const update = (event: MediaQueryList | MediaQueryListEvent) => {
      if (selectedTheme.value === "system")
        paintTheme(event.matches ? "dark" : "light");
    };
    update(preference);
    preference.addEventListener("change", update);
    stopSystemListener = () => preference.removeEventListener("change", update);
  } catch {
    // When the system preference is unavailable, preserve the original look.
    paintTheme("classic");
  }
}

export function initializeTheme(): void {
  applyTheme(storedTheme());
}

export function setTheme(value: unknown): void {
  const theme = normalizeTheme(value);
  applyTheme(theme);
  try {
    if (theme === "classic" && defaultTheme() === "classic")
      globalThis.localStorage?.removeItem(themeStorageKey);
    else globalThis.localStorage?.setItem(themeStorageKey, theme);
  } catch {
    // Appearance still works for the current page when browser storage is blocked.
  }
}
