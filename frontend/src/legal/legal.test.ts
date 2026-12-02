import { describe, expect, it } from "vitest";
import { legalText, renderLegal, type LegalFiles } from ".";

// US-31 and ADR-0006: legal texts as one Markdown file per language.

const files = import.meta.glob<string>("./*.md", {
  query: "?raw",
  import: "default",
  eager: true,
});

function file(name: string): string {
  const content = files[`./${name}`];
  expect(content, `src/legal/${name} exists`).toBeTypeOf("string");
  return content!;
}

/** Opening tags with their attribute names, e.g. ["a", ["href"]]. */
function tags(html: string): [string, string[]][] {
  return [
    ...html.matchAll(
      /<([a-zA-Z][\w-]*)((?:\s+[^\s=>]+(?:="[^"]*")?)*)\s*\/?>/g,
    ),
  ].map((match) => [
    match[1]!.toLowerCase(),
    [...match[2]!.matchAll(/\s+([^\s=>]+)/g)].map((a) => a[1]!.toLowerCase()),
  ]);
}

function hrefs(html: string): string[] {
  return [...html.matchAll(/<a\s[^>]*href="([^"]*)"/g)].map((m) => m[1]!);
}

describe("privacy policy text (AK 3)", () => {
  const privacy = () => file("privacy.de.md");

  it.each([
    ["purpose", /zweck|wofür/i],
    ["e-mail address", /E-Mail-Adresse/],
    ["pantry", /Vorrat/],
    ["recipes", /Rezept/],
    ["storage location in the EU", /\bEU\b|Europäische/],
    ["storage period", /wie lange|Speicherdauer/i],
    ["right of access", /Auskunft/],
    ["right to rectification", /Berichtigung/],
    ["right to erasure", /Löschung/],
    ["right to data portability", /Datenübertragbarkeit/],
    ["right to lodge a complaint", /Beschwerde/],
    ["contact", /\[Kontakt-E-Mail\]|[\w.+-]+@[\w-]+\.[\w.]+/],
  ])("mentions %s", (_topic, pattern) => {
    expect(privacy()).toMatch(pattern);
  });

  it("mentions the local copy in the browser (US-30, ADR-0005)", () => {
    expect(privacy()).toMatch(/Browser/);
    expect(privacy()).toMatch(/lokal|Kopie/i);
  });

  it("has headings so that each topic can be found", () => {
    expect(privacy().match(/^#{1,3} \S/gm)?.length ?? 0).toBeGreaterThan(1);
  });

  it("contains no draft note for the team", () => {
    expect(privacy()).not.toMatch(/Entwurf|\[!NOTE\]/);
  });
});

describe("imprint text", () => {
  it("names the operator and a contact", () => {
    const imprint = file("imprint.de.md");
    expect(imprint).toMatch(/Impressum/);
    expect(imprint).toMatch(/Medieninhaber|Betreiber/);
    expect(imprint).toMatch(/\[Kontakt-E-Mail\]|[\w.+-]+@[\w-]+\.[\w.]+/);
    expect(imprint).not.toMatch(/Entwurf|\[!NOTE\]/);
  });
});

describe("legalText (ADR-0006)", () => {
  const injected: LegalFiles = {
    "privacy.de.md": "# Datenschutz",
    "imprint.de.md": "# Impressum",
  };

  it("selects the file of the locale", () => {
    expect(legalText("privacy", "de", injected)).toBe("# Datenschutz");
    expect(legalText("imprint", "de", injected)).toBe("# Impressum");
  });

  it("falls back to German for a locale without its own file", () => {
    expect(legalText("privacy", "en", injected)).toBe("# Datenschutz");
    expect(legalText("imprint", "fr", injected)).toBe("# Impressum");
  });

  it("picks a new language file without code changes", () => {
    const withEnglish = { ...injected, "privacy.en.md": "# Privacy" };
    expect(legalText("privacy", "en", withEnglish)).toBe("# Privacy");
    expect(legalText("imprint", "en", withEnglish)).toBe("# Impressum");
    expect(legalText("privacy", "de", withEnglish)).toBe("# Datenschutz");
  });

  it("uses the Markdown files in src/legal by default", () => {
    expect(legalText("privacy", "de")).toBe(file("privacy.de.md"));
    expect(legalText("imprint", "de")).toBe(file("imprint.de.md"));
    expect(legalText("privacy", "xx")).toBe(file("privacy.de.md"));
  });
});

describe("renderLegal", () => {
  it("renders headings, paragraphs, lists, bold text and links", () => {
    const html = renderLegal(
      [
        "## Deine Rechte",
        "",
        "Du hast das Recht auf **Auskunft**.",
        "",
        "- Löschung",
        "- Beschwerde bei der [Datenschutzbehörde](https://www.dsb.gv.at)",
      ].join("\n"),
    );
    expect(html).toMatch(/<h2[^>]*>Deine Rechte<\/h2>/);
    expect(html).toMatch(
      /<p[^>]*>Du hast das Recht auf <strong>Auskunft<\/strong>\.<\/p>/,
    );
    expect(html).toMatch(/<ul[^>]*>\s*<li[^>]*>Löschung<\/li>/);
    expect(html).toMatch(
      /<a [^>]*href="https:\/\/www\.dsb\.gv\.at"[^>]*>Datenschutzbehörde<\/a>/,
    );
  });

  it("keeps mailto links", () => {
    expect(hrefs(renderLegal("[Mail](mailto:team@example.org)"))).toEqual([
      "mailto:team@example.org",
    ]);
  });

  it("escapes raw HTML instead of emitting it", () => {
    const html = renderLegal(
      'Text <script>alert(1)</script> und <img src=x onerror="alert(2)">',
    );
    expect(html).not.toMatch(/<script/i);
    expect(html).not.toMatch(/<img/i);
    expect(html).toContain("&lt;script&gt;");
  });

  it.each([
    "javascript:alert(1)",
    "JavaScript:alert(1)",
    " javascript:alert(1)",
    "data:text/html,<script>alert(1)</script>",
    "vbscript:msgbox(1)",
  ])("emits no live link for %s", (url) => {
    const html = renderLegal(`[Klick](${url})`);
    for (const href of hrefs(html)) {
      expect(href).toMatch(/^(https?:|mailto:)/);
    }
    expect(html).not.toMatch(/<script/i);
  });

  it("allows no extra attributes through a link URL", () => {
    const html = renderLegal(
      '[Klick](https://example.org/" onclick="alert(1))',
    );
    for (const [, attributes] of tags(html)) {
      expect(attributes.filter((name) => name.startsWith("on"))).toEqual([]);
    }
  });

  it("emits only the tags of the supported subset", () => {
    const html = renderLegal(
      "# A\n\n<iframe src=x></iframe> **b** [c](https://example.org)\n\n- d",
    );
    const allowed = [
      "h1",
      "h2",
      "h3",
      "h4",
      "p",
      "ul",
      "ol",
      "li",
      "strong",
      "a",
      "br",
    ];
    for (const [tag] of tags(html)) expect(allowed).toContain(tag);
  });
});
