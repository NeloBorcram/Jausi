import { computed, ref } from "vue";
import type { components } from "../api/schema";

export const themes = [
  "classic",
  "elegant",
  "light",
  "dark",
  "contrast",
  "system",
] as const;
export type Theme = (typeof themes)[number];
export type ThemePolicy = components["schemas"]["ThemePolicy"];
export const themeStorageKey = "jausi.theme";
export const themePolicyStorageKey = "jausi.theme-policy";
const unsetPolicy: ThemePolicy = { theme: null, mode: "DEFAULT", revision: 0 };
const themePolicy = ref<ThemePolicy>(unsetPolicy);
export const selectedTheme = ref<Theme>("classic");
export const explicitTheme = ref<Theme | null>(null);
export const themeEnforced = computed(
  () => themePolicy.value.mode === "ENFORCED",
);
let policyGeneration = 0;
let pendingRefresh: Promise<void> | null = null;
let lastRequestAt = 0;

export function builtInTheme(): Theme {
  const hostname = globalThis.location?.hostname;
  return hostname === "app.jausi.at" || hostname === "app-staging.jausi.at"
    ? "elegant"
    : "classic";
}

function isTheme(value: unknown): value is Theme {
  return typeof value === "string" && themes.includes(value as Theme);
}

export function normalizeTheme(value: unknown): Theme {
  return isTheme(value) ? value : builtInTheme();
}

export function parseThemePolicy(value: unknown): ThemePolicy | null {
  if (typeof value !== "object" || value === null) return null;
  const { theme, mode, revision } = value as Record<string, unknown>;
  if (
    (theme !== null && !isTheme(theme)) ||
    (mode !== "DEFAULT" && mode !== "ENFORCED") ||
    (mode === "ENFORCED" && theme === null) ||
    typeof revision !== "number" ||
    !Number.isSafeInteger(revision) ||
    revision < 0
  ) {
    return null;
  }
  return { theme, mode, revision };
}

function storedTheme(): Theme | null {
  try {
    const value = globalThis.localStorage?.getItem(themeStorageKey);
    return isTheme(value) ? value : null;
  } catch {
    return null;
  }
}

function storedPolicy(): ThemePolicy | null {
  try {
    const raw = globalThis.localStorage?.getItem(themePolicyStorageKey);
    return raw ? parseThemePolicy(JSON.parse(raw)) : null;
  } catch {
    return null;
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

function applyEffectiveTheme(): void {
  const preferred = themePolicy.value.theme ?? builtInTheme();
  const effective = themeEnforced.value
    ? preferred
    : (explicitTheme.value ?? preferred);
  applyTheme(effective);
}

export function initializeTheme(): boolean {
  const persisted = storedPolicy();
  themePolicy.value = persisted ?? unsetPolicy;
  policyGeneration++;
  explicitTheme.value = storedTheme();
  applyEffectiveTheme();
  return persisted !== null;
}

function acceptPolicy(policy: ThemePolicy): void {
  policyGeneration++;
  themePolicy.value = policy;
  applyEffectiveTheme();
  try {
    globalThis.localStorage?.setItem(
      themePolicyStorageKey,
      JSON.stringify(policy),
    );
  } catch {
    // A storage-restricted browser still applies the current public policy.
  }
}

/** Update only the effective theme; never persist an enforced theme as the personal choice. */
export function setThemePolicy(value: unknown): boolean {
  const policy = parseThemePolicy(value);
  if (!policy || policy.revision < themePolicy.value.revision) return false;
  acceptPolicy(policy);
  return true;
}

/**
 * This public presentation-only request bypasses the authentication redirect handler.
 * An outage or failed fetch leaves the cached policy in place. A missing endpoint
 * on the rollback baseline removes a cached enforcement so preferences remain usable.
 */
export function refreshThemePolicy(force = false): Promise<void> {
  if (pendingRefresh) return pendingRefresh;
  if (!force && Date.now() - lastRequestAt < 30_000) return Promise.resolve();
  lastRequestAt = Date.now();
  const requestGeneration = policyGeneration;
  const abort = new AbortController();
  const timeout = setTimeout(() => abort.abort(), 4_000);
  pendingRefresh = (async () => {
    try {
      const response = await fetch("/api/theme-policy", {
        cache: "no-store",
        signal: abort.signal,
      });
      if (response.status === 404 && policyGeneration === requestGeneration) {
        acceptPolicy(unsetPolicy);
        return;
      }
      if (!response.ok) return;
      const policy = parseThemePolicy(await response.json());
      if (policy && policyGeneration === requestGeneration) {
        // The current server is authoritative, also after a database restore.
        acceptPolicy(policy);
      }
    } catch {
      // The application works offline and against its rollback baseline.
    } finally {
      clearTimeout(timeout);
    }
  })().finally(() => {
    pendingRefresh = null;
  });
  return pendingRefresh;
}

export function setTheme(value: unknown): void {
  if (themeEnforced.value) return;
  if (value !== "default" && !isTheme(value)) return;
  explicitTheme.value = value === "default" ? null : value;
  applyEffectiveTheme();
  try {
    if (explicitTheme.value === null)
      globalThis.localStorage?.removeItem(themeStorageKey);
    else globalThis.localStorage?.setItem(themeStorageKey, explicitTheme.value);
  } catch {
    // Appearance still works for the current page when browser storage is blocked.
  }
}
