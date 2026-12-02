/**
 * Privacy policy and imprint, one Markdown file per language in this folder
 * (`privacy.de.md`, `imprint.de.md`, later `privacy.en.md`, ...; ADR-0006).
 * The files are loaded via Vite `?raw`; the current i18n locale selects the
 * file, German is the fallback.
 */
export type LegalKind = "privacy" | "imprint";

/** Markdown files by file name, e.g. `{ "privacy.de.md": "# ..." }`. */
export type LegalFiles = Record<string, string>;

/**
 * Markdown of the legal text `kind` for `locale`; falls back to German.
 * `files` defaults to the Markdown files in this folder.
 */
export function legalText(
  kind: LegalKind,
  locale: string,
  files?: LegalFiles,
): string {
  void kind;
  void locale;
  void files;
  throw new Error("not implemented");
}

/**
 * Safe HTML for a small Markdown subset: headings, paragraphs, lists, bold and
 * links. Any raw HTML in the input is escaped; only http(s) and mailto links.
 */
export function renderLegal(markdown: string): string {
  void markdown;
  throw new Error("not implemented");
}
