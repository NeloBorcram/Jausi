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

export const defaultLocale = "de";
/** Available locales, derived from the language files. */
export const locales = Object.keys(messages).sort();

// Compile-time check: every API error code and reason has a German text.
void (de.errors.code satisfies Record<ErrorCode, string>);
void (de.errors.reason satisfies Record<FieldError["reason"], string>);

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
  "save" | "add" | "delete" | "restore" | "login" | "register";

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
