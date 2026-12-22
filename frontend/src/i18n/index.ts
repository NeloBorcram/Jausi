import { createI18n } from "vue-i18n";
import type { ApiError, ErrorCode, FieldError } from "../api/client";
import de from "./locales/de.json";

/**
 * UI texts come only from the language files in ./locales (ADR-0006).
 * German is the default; a new language is a new file `<locale>.json`.
 */
export type MessageSchema = typeof de;

const files = import.meta.glob<MessageSchema>("./locales/*.json", {
  eager: true,
  import: "default",
});
const messages: Record<string, MessageSchema> = Object.fromEntries(
  Object.entries(files).map(([path, content]) => [
    path.replace(/^.*\/(.+)\.json$/, "$1"),
    content,
  ]),
);

export const defaultLocale: Locale = "de";
/** Available locales, derived from the language files. */
export const locales = Object.keys(messages).sort();

// Compile-time check: every API error code and reason has a German text.
void (de.errors.code satisfies Record<ErrorCode, string>);
void (de.errors.reason satisfies Record<FieldError["reason"], string>);

export type Locale = "de" | "en";
/** Key in localStorage for the language the user chose (#180). */
export const localeStorageKey = "jausi.locale";

function supported(locale: string | null | undefined): Locale | undefined {
  return locale && locales.includes(locale) ? (locale as Locale) : undefined;
}

/**
 * Language to start with: a valid stored choice wins; otherwise the first supported browser
 * language (e.g. "en-GB" -> "en"); otherwise German.
 */
export function detectLocale(
  stored: string | null,
  languages: readonly string[],
): Locale {
  const chosen = supported(stored);
  if (chosen) return chosen;
  for (const language of languages) {
    const found = supported(language.toLowerCase().split("-")[0]);
    if (found) return found;
  }
  return defaultLocale;
}

function storedLocale(): string | null {
  try {
    return globalThis.localStorage?.getItem(localeStorageKey) ?? null;
  } catch {
    return null; // storage blocked, e.g. in a private window
  }
}

/** Language from the stored choice or the browser settings. */
export function initialLocale(): Locale {
  const nav = globalThis.navigator;
  const languages = nav?.languages?.length
    ? nav.languages
    : nav?.language
      ? [nav.language]
      : [];
  return detectLocale(storedLocale(), languages);
}

/** Switches the UI language, remembers it and sets <html lang> for screen readers. */
export function setLocale(locale: Locale): void {
  i18n.global.locale.value = locale;
  try {
    globalThis.localStorage?.setItem(localeStorageKey, locale);
  } catch {
    // The choice then only lasts until the next reload.
  }
  if (typeof document !== "undefined") document.documentElement.lang = locale;
}

export const i18n = createI18n<[MessageSchema], string, false>({
  legacy: false,
  locale: defaultLocale,
  fallbackLocale: defaultLocale,
  messages,
});

type FailedResult = { kind: "offline" } | { kind: "error"; error: ApiError };

/** Translated text for a failed API result. */
export function errorText(result: FailedResult): string {
  const { t, te } = i18n.global;
  if (result.kind === "offline") return t("status.offline");
  const key = `errors.code.${result.error.code}`;
  return te(key) ? t(key) : t("errors.code.UNKNOWN");
}

/** A change that can fail without a connection. */
export type WriteAction =
  "save" | "add" | "delete" | "restore" | "change" | "login" | "register";

/**
 * Text for the alert of a failed request, or null for none. Without a connection only a
 * change gets one (name its action); loads are covered by the offline badge (US-30).
 */
export function alertText(
  failure: FailedResult | null | undefined,
  action?: WriteAction,
): string | null {
  if (!failure) return null;
  if (failure.kind !== "offline") return errorText(failure);
  return action ? i18n.global.t(`offline.notDone.${action}`) : null;
}

/** Translated "field: reason" for one input error (NFR-04). */
export function fieldErrorText(error: FieldError): string {
  const { t, te } = i18n.global;
  const fieldKey = `errors.field.${error.field}`;
  const reasonKey = `errors.reason.${error.reason}`;
  return t("errors.fieldMessage", {
    field: t(te(fieldKey) ? fieldKey : "errors.field.other"),
    reason: t(te(reasonKey) ? reasonKey : "errors.code.VALIDATION"),
  });
}

/**
 * Date and time as shown in the UI. English uses en-GB ("11 Dec 2026, 01:11"), so the day
 * and month cannot be mixed up; German stays "11.12.2026, 01:11". Both use 24-h time.
 */
export function formatDateTime(
  date: Date,
  locale: Locale,
  timeZone?: string,
): string {
  const options: Intl.DateTimeFormatOptions =
    locale === "en"
      ? { day: "numeric", month: "short", year: "numeric" }
      : { day: "2-digit", month: "2-digit", year: "numeric" };
  return new Intl.DateTimeFormat(locale === "en" ? "en-GB" : "de-DE", {
    ...options,
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
    timeZone,
  }).format(date);
}
