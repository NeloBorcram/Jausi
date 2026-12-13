import type { Locator, Page } from "@playwright/test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Contract of the redesigned legal pages (/privacy, /imprint), mockup 175:
 *  - `.legal-hero`: full-width gradient with the h1, optional `.legal-stand` chip and
 *    `.legal-medallion` (img with alt="").
 *  - `.legal-glance`: card "Auf einen Blick" (privacy only) with `.legal-glance-row` rows.
 *  - `details.legal-section`: one card per Markdown h2; `summary` holds `.legal-icon` and
 *    the h2, `.legal-body` holds the text.
 *  - `.legal-icon`: 40x40 tile with a white line icon, aria-hidden.
 */
export const PAGES = [
  { path: "/privacy", kind: "privacy" },
  { path: "/imprint", kind: "imprint" },
] as const;

export const hero = (page: Page): Locator => page.locator(".legal-hero");
export const sections = (page: Page): Locator =>
  page.locator("details.legal-section");
/** Every card of the page: the glance card plus one card per section. */
export const cards = (page: Page): Locator =>
  page.locator(".legal-glance, details.legal-section");

export const GLANCE = {
  de: [
    "Wir speichern nur deine E-Mail, deinen Vorrat und deine Rezepte.",
    "Keine Weitergabe, kein Tracking.",
    "Du kannst dein Konto jederzeit selbst löschen.",
    "Studienprojekt: Alle Angaben zum Verantwortlichen sind fiktiv.",
  ],
  en: [
    "We only store your email, your pantry and your recipes.",
    "No sharing, no tracking.",
    "You can delete your account yourself at any time.",
    "Student project: All details about the controller are fictitious.",
  ],
} as const;
export const GLANCE_TITLE = { de: "Auf einen Blick", en: "At a glance" };
export const STAND = { de: "Stand 03.12.2026", en: "As of 03.12.2026" };
export const TILE_COLORS = [
  "rgb(107, 76, 154)",
  "rgb(63, 107, 18)",
  "rgb(194, 94, 0)",
  "rgb(122, 111, 130)",
];

/** Markdown of the real legal text, read from the sources. */
export function legalMarkdown(kind: string, lang: "de" | "en"): string {
  return readFileSync(
    join(
      dirname(fileURLToPath(import.meta.url)),
      "..",
      "src",
      "legal",
      `${kind}.${lang}.md`,
    ),
    "utf8",
  );
}

const plain = (s: string) =>
  s
    .replace(/\*\*/g, "")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/\s+/g, " ")
    .trim();

/** Headings and text blocks of the Markdown as plain text. */
export function legalParts(md: string): {
  headings: string[];
  texts: string[];
} {
  const headings: string[] = [];
  const texts: string[] = [];
  for (const block of md.split(/\n{2,}/)) {
    let paragraph: string[] = [];
    const flush = () => {
      if (paragraph.length) texts.push(plain(paragraph.join(" ")));
      paragraph = [];
    };
    for (const line of block.split("\n")) {
      if (line.startsWith("## ")) {
        flush();
        headings.push(plain(line.slice(3)));
      } else if (line.startsWith("- ")) {
        flush();
        texts.push(plain(line.slice(2)));
      } else paragraph.push(line);
    }
    flush();
  }
  return { headings, texts };
}

export const num = (v: string) => parseFloat(v);
