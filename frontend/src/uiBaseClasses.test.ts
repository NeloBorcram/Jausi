import { describe, expect, it } from "vitest";
import css from "./style.css?raw";

// Layout is not measurable without a page, so the CSS text of the base classes is guarded.
// Names: .card and .tile are taken by scoped page styles (ArchivePage, AvatarPage),
// so the card and tile classes carry the prefix ui-.

function tokens(): Map<string, string> {
  const root = /:root\s*\{([\s\S]*?)\n\}/.exec(css)?.[1] ?? "";
  const map = new Map<string, string>();
  for (const m of root.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) {
    map.set(m[1], m[2]);
  }
  return map;
}

/** Rule body with var(--x) resolved, whitespace removed, lower case. */
function rule(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\:]/g, "\\$&");
  const match = new RegExp(`(?:^|[}/])\\s*${escaped}\\s*\\{([^}]*)\\}`).exec(
    css,
  );
  let body = match?.[1] ?? "";
  const map = tokens();
  for (let i = 0; i < 4; i++) {
    body = body.replace(
      /var\((--[\w-]+)\)/g,
      (all, name: string) => map.get(name) ?? all,
    );
  }
  return body.replace(/\s+/g, "").toLowerCase();
}

describe(".ui-card", () => {
  const body = rule(".ui-card");
  it("is white with a 1 px border and radius 16", () => {
    expect(body).toContain("background:#fff");
    expect(body).toContain("border:1pxsolid#e3d9ee");
    expect(body).toContain("border-radius:16px");
  });
  it("has the card shadow", () => {
    expect(body).toContain("box-shadow:02px10pxrgba(107,76,154,.14)");
  });
});

describe("buttons", () => {
  it("primary: 48 px pill, violet gradient, white 800 text", () => {
    const body = rule(".btn-primary");
    expect(body).toContain("min-height:48px");
    expect(body).toContain("border-radius:999px");
    expect(body).toMatch(/linear-gradient\([^)]*#6b4c9a[^)]*#4a3270/);
    expect(body).toContain("color:#fff");
    expect(body).toContain("font-weight:800");
  });
  it("secondary: white, 1.5 px violet border", () => {
    const body = rule(".btn-secondary");
    expect(body).toContain("min-height:48px");
    expect(body).toContain("border-radius:999px");
    expect(body).toContain("background:#fff");
    expect(body).toContain("border:1.5pxsolid#6b4c9a");
    expect(body).toContain("color:#4a3270");
  });
  it("danger: red border and text, never filled", () => {
    const body = rule(".btn-danger");
    expect(body).toContain("min-height:48px");
    expect(body).toContain("border:1.5pxsolid#b42318");
    expect(body).toContain("color:#b42318");
    expect(body).toContain("background:#fff");
  });
  it("icon button: 44x44, radius 12, light violet", () => {
    const body = rule(".btn-icon");
    expect(body).toContain("width:44px");
    expect(body).toContain("height:44px");
    expect(body).toContain("border-radius:12px");
    expect(body).toContain("background:#f1e9f7");
    expect(body).toContain("color:#6b4c9a");
  });
});

describe(".ui-tile", () => {
  it("is 40x40 with radius 12 and does not shrink", () => {
    const body = rule(".ui-tile");
    expect(body).toContain("width:40px");
    expect(body).toContain("height:40px");
    expect(body).toContain("border-radius:12px");
    expect(body).toContain("flex:none");
  });
  it("small variant is 32x32 with radius 10", () => {
    const body = rule(".ui-tile--sm");
    expect(body).toContain("width:32px");
    expect(body).toContain("height:32px");
    expect(body).toContain("border-radius:10px");
  });
  it.each([
    ["violet", "#f1e9f7", "#6b4c9a"],
    ["green", "#eaf3dc", "#3f6b12"],
    ["orange", "#fff0e4", "#8a3f0c"],
    ["red", "#fdecea", "#b42318"],
  ])("tone %s uses %s on %s", (tone, bg, fg) => {
    const body = rule(`.ui-tile--${tone}`);
    expect(body).toContain(`background:${bg}`);
    expect(body).toContain(`color:${fg}`);
  });
});

describe(".state-card", () => {
  it("is a card layout with a centred 96 px figure", () => {
    const body = rule(".state-card");
    expect(body).toContain("border-radius:16px");
    expect(body).toContain("text-align:center");
    expect(rule(".state-card__figure")).toMatch(/width:96px/);
    expect(rule(".state-card__figure")).toMatch(/height:96px/);
  });
});

describe("rule 10: no horizontal scrolling", () => {
  it.each([
    ".ui-card",
    ".btn-primary",
    ".btn-secondary",
    ".btn-danger",
    ".btn-icon",
    ".ui-tile",
    ".state-card",
    ".filter-pills",
  ])("%s sets no overflow-x auto/scroll", (selector) => {
    expect(rule(selector)).not.toMatch(/overflow(-x)?:(auto|scroll)/);
  });
});

describe(".filter-pills", () => {
  it("wraps instead of scrolling", () => {
    const body = rule(".filter-pills");
    expect(body).toContain("display:flex");
    expect(body).toContain("flex-wrap:wrap");
    expect(body).toContain("gap:8px");
  });
  it("has pills 44 px high", () => {
    expect(rule(".filter-pills__pill")).toMatch(/min-height:44px/);
  });
});

describe("button layout utilities", () => {
  it(".ui-actions stacks with 12 px gap", () => {
    const body = rule(".ui-actions");
    expect(body).toContain("display:flex");
    expect(body).toContain("gap:12px");
  });
  it(".ui-btn--block is full width under 480 px only", () => {
    expect(rule(".ui-btn--block")).toContain("width:100%");
    expect(css.replace(/\s+/g, "")).toMatch(
      /@media\(min-width:480px\)\{[^@]*\.ui-btn--block\{[^}]*width:auto/,
    );
  });
});
