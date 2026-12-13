/**
 * Privacy policy and imprint, one Markdown file per language in this folder
 * (`privacy.de.md`, `imprint.de.md`, later `privacy.en.md`, ...; ADR-0006).
 * The files are loaded via Vite `?raw`; the current i18n locale selects the
 * file, German is the fallback.
 */
export type LegalKind = "privacy" | "imprint";

/** Markdown files by file name, e.g. `{ "privacy.de.md": "# ..." }`. */
export type LegalFiles = Record<string, string>;

const fallbackLocale = "de";

const bundledFiles: LegalFiles = Object.fromEntries(
  Object.entries(
    import.meta.glob<string>("./*.md", {
      query: "?raw",
      import: "default",
      eager: true,
    }),
  ).map(([path, content]) => [path.replace(/^\.\//, ""), content]),
);

/**
 * Markdown of the legal text `kind` for `locale`; falls back to German.
 * `files` defaults to the Markdown files in this folder.
 */
export function legalText(
  kind: LegalKind,
  locale: string,
  files: LegalFiles = bundledFiles,
): string {
  const candidates = [locale, locale.split("-")[0], fallbackLocale];
  for (const candidate of candidates) {
    const text = files[`${kind}.${candidate}.md`];
    if (text !== undefined) return text;
  }
  return "";
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

/** Escaped text with `**bold**`. */
function formatText(text: string): string {
  return escapeHtml(text).replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
}

const linkPattern = /\[([^\]]+)\]\(([^)\s]+)\)/g;
const safeUrl = /^(https?:|mailto:)/i;

/** Escaped inline text with bold and links; unsafe links stay plain text. */
function renderInline(text: string): string {
  let html = "";
  let last = 0;
  for (const match of text.matchAll(linkPattern)) {
    const [whole, label, url] = match as unknown as [string, string, string];
    html += formatText(text.slice(last, match.index));
    html += safeUrl.test(url)
      ? `<a href="${escapeHtml(url)}">${formatText(label)}</a>`
      : formatText(label);
    last = match.index! + whole.length;
  }
  return html + formatText(text.slice(last));
}

/**
 * Safe HTML for a small Markdown subset: headings, paragraphs, lists, bold and
 * links. Any raw HTML in the input is escaped; only http(s) and mailto links.
 * Line breaks inside a paragraph are kept (e.g. for an address).
 */
export function renderLegal(markdown: string): string {
  const blocks: string[] = [];
  let paragraph: string[] = [];
  let list: { tag: "ul" | "ol"; items: string[] } | undefined;

  const flush = () => {
    if (paragraph.length > 0) {
      blocks.push(`<p>${paragraph.map(renderInline).join("<br>\n")}</p>`);
      paragraph = [];
    }
    if (list) {
      const items = list.items.map((item) => `<li>${renderInline(item)}</li>`);
      blocks.push(`<${list.tag}>${items.join("")}</${list.tag}>`);
      list = undefined;
    }
  };

  for (const line of markdown.split(/\r?\n/)) {
    const heading = /^(#{1,4})\s+(.+)$/.exec(line);
    const item = /^\s*(?:([-*])|\d+\.)\s+(.+)$/.exec(line);
    if (heading) {
      flush();
      const level = heading[1]!.length;
      blocks.push(`<h${level}>${renderInline(heading[2]!.trim())}</h${level}>`);
    } else if (item) {
      const tag = item[1] ? "ul" : "ol";
      if (paragraph.length > 0 || (list && list.tag !== tag)) flush();
      list ??= { tag, items: [] };
      list.items.push(item[2]!);
    } else if (line.trim() === "") {
      flush();
    } else {
      if (list) flush();
      paragraph.push(line.trim());
    }
  }
  flush();
  return blocks.join("\n");
}

/** A legal text split into the lead-in, the "Stand" date and one entry per `##` section. */
export interface LegalDocument {
  /** Markdown before the first `##` section, without the "Stand:" line. */
  preamble: string;
  /** Date of the "Stand:" / "As of:" line at the top, if there is one. */
  stand: string | null;
  sections: { title: string; markdown: string }[];
}

const standLine = /^(?:Stand|As of):\s*(.+)$/;

/**
 * Splits the Markdown of a legal text at its `##` headings. A leading "Stand:" line is
 * returned as `stand` (the page shows it as a chip); all other text is kept as is.
 */
export function splitLegal(markdown: string): LegalDocument {
  const lines = markdown.split(/\r?\n/);
  let stand: string | null = null;
  const preamble: string[] = [];
  const sections: { title: string; lines: string[] }[] = [];
  for (const line of lines) {
    const heading = /^##\s+(.+)$/.exec(line);
    if (heading) {
      sections.push({ title: heading[1]!.trim(), lines: [] });
    } else if (sections.length > 0) {
      sections[sections.length - 1]!.lines.push(line);
    } else {
      const match = standLine.exec(line.trim());
      if (match && stand === null) stand = match[1]!.trim();
      else preamble.push(line);
    }
  }
  return {
    preamble: preamble.join("\n").trim(),
    stand,
    sections: sections.map((s) => ({
      title: s.title.replace(/\*\*/g, ""),
      markdown: s.lines.join("\n").trim(),
    })),
  };
}
