import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createSSRApp, effectScope, h, type Component } from "vue";
import { renderToString } from "vue/server-renderer";
import { createMemoryHistory, createRouter } from "vue-router";
import { isOffline, request } from "../api/client";
import { i18n } from "../i18n";
import { useSession } from "../account/useSession";
import type { useArchiveMatching } from "../matching/useMatching";
import type { usePantry } from "../pantry/usePantry";
import { apiError, EIERREIS, ok, TOMATENREIS } from "../recipes/testData";
import PantryPage from "./pantry/PantryPage.vue";
import ArchivePage from "./recipes/ArchivePage.vue";
import StarterRecipePage from "./recipes/StarterRecipePage.vue";

// Pantry and recipe archive as rendered HTML, from loaded data to what is on the screen.
// The server-side render runs no onMounted, so the state is loaded before the page is rendered
// and handed to it. What needs a click or typing is covered by the E2E tests.

/** The loaded state the page gets instead of a new, empty one. */
const loaded = vi.hoisted(() => ({
  pantry: undefined as unknown,
  paths: {} as Record<string, boolean>,
  archive: undefined as unknown,
  /** Runs when the action bar of the archive is set up; reports a typed text. */
  onBar: undefined as ((type: (text: string) => void) => void) | undefined,
}));

vi.mock("../api/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/client")>()),
  request: vi.fn(),
}));
vi.mock("../account/experiencePaths", () => ({
  useExperiencePathHints: () => ({
    visible: (key: string) =>
      key === "household" || key.startsWith("recipe-")
        ? loaded.paths[key] === true
        : loaded.paths[key] !== false,
  }),
}));
vi.mock("../pantry/usePantry", async (importOriginal) => {
  const original = await importOriginal<typeof import("../pantry/usePantry")>();
  return {
    ...original,
    usePantry: () => loaded.pantry ?? original.usePantry(),
  };
});
vi.mock("../matching/useMatching", async (importOriginal) => {
  const original =
    await importOriginal<typeof import("../matching/useMatching")>();
  return {
    ...original,
    useArchiveMatching: () => loaded.archive ?? original.useArchiveMatching(),
  };
});
// The real bar; it can also stand in for a user who has typed something.
vi.mock("../components/ActionBar.vue", async (importOriginal) => {
  const { default: ActionBar } =
    await importOriginal<typeof import("../components/ActionBar.vue")>();
  return {
    default: {
      inheritAttrs: false,
      setup(_props: unknown, { attrs, slots }: never) {
        const { "onUpdate:modelValue": type } = attrs as {
          "onUpdate:modelValue"?: (text: string) => void;
        };
        if (type) loaded.onBar?.(type);
        return () => h(ActionBar, attrs, slots);
      },
    },
  };
});

const REIS = { ingredientId: 108, name: "Reis" };
const TOMATE = { ingredientId: 1, name: "Tomate" };
const TOMATE_USED = { ...TOMATE, usedUp: true };

/** Answers of the API; "offline" means no connection. */
function server(answers: Record<string, unknown>): void {
  vi.mocked(request).mockImplementation((async (_m: string, path: string) =>
    answers[path] === "offline"
      ? { ok: false, kind: "offline" }
      : answers[path]) as never);
}

async function render(page: Component, url = "/"): Promise<string> {
  const stub = { render: () => null };
  const router = createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: "/", component: stub },
      { path: "/household", name: "household", component: stub },
      { path: "/recipes", name: "archive", component: stub },
      { path: "/recipes/new", name: "recipe-create", component: stub },
      {
        path: "/recipes/integration",
        name: "recipe-integration",
        component: stub,
      },
      { path: "/recipes/starter/:id", name: "starter-recipe", component: stub },
      { path: "/recipes/:id/edit", name: "recipe-edit", component: stub },
      { path: "/recipes/:id", name: "recipe", component: stub },
    ],
  });
  await router.push(url);
  const html = await renderToString(createSSRApp(page).use(router).use(i18n));
  return html.replace(/<!--[\s\S]*?-->/g, "");
}

/** Text of the HTML without tags, in reading order. */
const text = (html: string) =>
  html
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

/** The elements of one tag as HTML, e.g. all <li>. */
const elements = (html: string, tag: string) =>
  html.match(new RegExp(`<${tag}\\b[\\s\\S]*?</${tag}>`, "g")) ?? [];

beforeEach(() => {
  vi.mocked(request).mockReset();
  useSession().state.value = "signedIn";
});
afterEach(() => {
  loaded.paths = {};
  loaded.pantry = undefined;
  loaded.archive = undefined;
  loaded.onBar = undefined;
  isOffline.value = false;
  useSession().state.value = "unknown";
});

describe("pantry page", () => {
  async function pantryPage(answer: unknown): Promise<string> {
    server({ "/pantry": answer });
    const { usePantry: create } = await vi.importActual<{
      usePantry: typeof usePantry;
    }>("../pantry/usePantry");
    const pantry = effectScope().run(create)!;
    await pantry.load();
    loaded.pantry = pantry;
    return render(PantryPage);
  }

  it("US-02 AK 1: lists the items under their letter, one checkbox each", async () => {
    const html = await pantryPage(ok([REIS, TOMATE]));
    expect(elements(html, "h1").map(text)).toEqual(["Vorrat"]);
    expect(elements(html, "h2").map(text)).toEqual(["R", "T"]);
    const rows = elements(html, "li");
    expect(rows.map(text)).toEqual(["Reis", "Tomate"]);
    expect(rows[0]).toMatch(/role="checkbox"[^>]*aria-checked="true"/);
    expect(rows[0]).toContain('aria-label="Reis"');
    expect(text(html)).toContain("2 Zutaten");
  });

  it("US-03 AK 3: a used-up item stays, is named so and only it can be removed", async () => {
    const html = await pantryPage(ok([REIS, TOMATE_USED]));
    const [reis, tomate] = elements(html, "li");
    expect(text(tomate!)).toBe("Tomate aufgebraucht");
    expect(tomate).toContain('aria-checked="false"');
    expect(tomate).toContain('aria-label="Tomate entfernen"');
    expect(reis).not.toContain("entfernen");
    // The count and the filters tell present and missing items apart.
    expect(text(html)).toContain("1 Zutat ");
    expect(text(html)).toContain("Alle 2 Da 1 Fehlt 1");
  });

  it("US-02 AK 2: an empty pantry shows the hint and a way to add", async () => {
    const html = await pantryPage(ok([]));
    expect(text(html)).toContain("Noch keine Zutaten im Vorrat");
    expect(elements(html, "button").map(text)).toContain(
      "Mehrere Zutaten auswählen",
    );
    expect(html).toContain('aria-label="Zutaten schnell auswählen"');
    expect(html).not.toContain("<dialog");
    expect(html).not.toContain("<li");
  });

  it("hides managed empty-pantry shortcuts without removing manual ingredient entry", async () => {
    loaded.paths = { "pantry-quick-start": false, "starter-catalog": false };
    const html = await pantryPage(ok([]));
    expect(text(html)).toContain("Noch keine Zutaten im Vorrat");
    expect(elements(html, "button").map(text)).not.toContain(
      "Mehrere Zutaten auswählen",
    );
    expect(html).toContain('aria-label="Zutaten schnell auswählen"');
    expect(html).not.toContain('class="starter-catalog surface"');
  });

  it("first-time cooking opens pantry-matched suggestions directly", async () => {
    const html = await pantryPage(ok([REIS]));
    const actions = elements(html, "a");
    const cook = actions.find((link) => text(link) === "Was kann ich kochen?");
    expect(cook).toContain('href="/recipes?cook=1"');
  });

  it("keeps the normal archive reachable when matching suggestions are disabled", async () => {
    for (const key of ["starter-catalog", "starter-pantry-matching"]) {
      loaded.paths = { [key]: false };
      const html = await pantryPage(ok([REIS]));
      const cook = elements(html, "a").find(
        (link) => text(link) === "Was kann ich kochen?",
      );
      expect(cook).toContain('href="/recipes"');
    }
  });

  it("US-30 AK 2: without a connection the items are only readable, with the reason", async () => {
    isOffline.value = true;
    const html = await pantryPage(ok([REIS, TOMATE_USED]));
    expect(elements(html, "li").map(text)).toEqual([
      "Reis",
      "Tomate aufgebraucht",
    ]);
    expect(html).not.toContain('role="checkbox"');
    expect(html).not.toContain("Tomate entfernen");
    expect(text(html)).toContain(
      "Offline: Speichern ist gerade nicht möglich.",
    );
  });

  it("offline without a local copy: says so and offers a retry, not an empty pantry", async () => {
    const html = await pantryPage("offline");
    expect(text(html)).toContain("Offline: Hier ist noch nichts gespeichert.");
    expect(elements(html, "button").map(text)).toContain("Erneut versuchen");
    expect(text(html)).not.toContain("Noch keine Zutaten");
  });

  it("a server error is an alert with a retry", async () => {
    const html = await pantryPage(apiError(500, "UNKNOWN"));
    expect(html).toMatch(/<p role="alert"[^>]*>[^<]+<\/p>/);
    expect(elements(html, "button").map(text)).toContain("Erneut versuchen");
  });
});

describe("archive page", () => {
  const recipes = [
    { ...EIERREIS, ingredients: [REIS, { ingredientId: 55, name: "Ei" }] },
    TOMATENREIS,
  ];

  async function archivePage(
    answers: Record<string, unknown>,
    {
      search,
      filter,
      url,
    }: { search?: string; filter?: boolean; url?: string } = {},
  ): Promise<string> {
    server(answers);
    const { useArchiveMatching: create } = await vi.importActual<{
      useArchiveMatching: typeof useArchiveMatching;
    }>("../matching/useMatching");
    const archive = create();
    await archive.load();
    loaded.archive = archive;
    loaded.onBar = (type) => {
      if (search) type(search);
      if (filter) archive.fullyMatchingOnly.value = true;
    };
    return render(ArchivePage, url);
  }

  it("US-09 AK 3: each recipe is a link with 'alles da' or what is missing", async () => {
    const html = await archivePage({
      "/recipes": ok(recipes),
      "/pantry": ok([REIS, TOMATE]),
    });
    expect(elements(html, "h1").map(text)).toEqual(["Rezeptarchiv"]);
    const cards = elements(html, "li");
    expect(cards.map(text)).toEqual([
      "Eierreis 1 fehlt Es fehlt: Ei",
      "Tomatenreis ✓ alles da",
    ]);
    expect(cards[0]).toContain('href="/recipes/8"');
    expect(text(html)).toContain("2 Rezepte");
    expect(text(html)).toContain("Alle 2 Alles da 1");
  });

  it("US-05 AK 3: an empty archive shows the hint and a way to the first recipe", async () => {
    const html = await archivePage({ "/recipes": ok([]), "/pantry": ok([]) });
    expect(text(html)).toContain("Noch keine Rezepte");
    expect(html).toMatch(
      /<a href="\/recipes\/new"[^>]*>Erstes Rezept schreiben<\/a>/,
    );
  });

  it("puts the example catalogue before the empty archive and after an existing personal archive", async () => {
    const empty = await archivePage({ "/recipes": ok([]), "/pantry": ok([]) });
    expect(empty.indexOf('class="starter-catalog surface"')).toBeLessThan(
      empty.indexOf("Noch keine Rezepte"),
    );
    const populated = await archivePage({
      "/recipes": ok(recipes),
      "/pantry": ok([]),
    });
    expect(populated.indexOf('href="/recipes/8"')).toBeLessThan(
      populated.indexOf('class="starter-catalog surface"'),
    );
  });

  it("hides a managed starter catalogue while retaining the personal recipe entry", async () => {
    loaded.paths = { "starter-catalog": false };
    const html = await archivePage({ "/recipes": ok([]), "/pantry": ok([]) });
    expect(text(html)).toContain("Schreibe dein erstes eigenes Rezept.");
    expect(html).toContain('href="/recipes/new"');
    expect(html).not.toContain('class="starter-catalog surface"');
  });

  it("opens pantry-matched example suggestions for the explicit cooking journey", async () => {
    const pantry = [
      { ingredientId: 118, name: "Haferflocken" },
      { ingredientId: 90, name: "Pflanzendrink" },
      { ingredientId: 49, name: "Apfel" },
      { ingredientId: 201, name: "Zimt" },
    ];
    const html = await archivePage(
      { "/recipes": ok([]), "/pantry": ok(pantry) },
      { url: "/recipes?cook=1" },
    );
    const catalog = html.match(
      /<details[^>]*class="starter-catalog surface"[^>]*>/,
    )?.[0];
    expect(catalog).toMatch(/\sopen(?:[\s=>])/);
    expect(html).toMatch(/<option[^>]*value="pantry"[^>]*selected/);
    const firstSuggestion = elements(html, "article")[0];
    expect(text(firstSuggestion!)).toContain("Apfel-Zimt-Porridge");
    expect(text(firstSuggestion!)).toContain(
      "Alle angegebenen Zutaten im Vorrat",
    );
    expect(html).toContain('href="/recipes/new"');
  });

  it("never claims a pantry match when opening cooking suggestions with unavailable pantry data", async () => {
    const html = await archivePage(
      { "/recipes": ok([]), "/pantry": apiError(500, "UNKNOWN") },
      { url: "/recipes?cook=1" },
    );
    expect(text(html)).toContain("Vorrat derzeit nicht verfügbar");
    expect(text(html)).not.toContain("Alle angegebenen Zutaten im Vorrat");
    expect(html).not.toMatch(/<option[^>]*value="pantry"[^>]*selected/);
  });

  it("does not bypass a managed pantry-matching flag via a cooking URL", async () => {
    loaded.paths = { "starter-pantry-matching": false };
    const html = await archivePage(
      { "/recipes": ok([]), "/pantry": ok([REIS]) },
      { url: "/recipes?cook=1" },
    );
    const catalog = html.match(
      /<details[^>]*class="starter-catalog surface"[^>]*>/,
    )?.[0];
    expect(catalog).toMatch(/\sopen(?:[\s=>])/);
    expect(html).not.toContain('value="pantry"');
  });

  it("US-08 AK 3: the filter without a full match shows the hint", async () => {
    const html = await archivePage(
      { "/recipes": ok(recipes), "/pantry": ok([]) },
      { filter: true },
    );
    expect(text(html)).toContain("Keine Rezepte mit allen Zutaten vorhanden");
    expect(html).not.toContain("<li");
  });

  it("US-07 AK 1: a search shows the matching recipes and announces their number", async () => {
    const html = await archivePage(
      { "/recipes": ok(recipes), "/pantry": ok([REIS]) },
      { search: "TOMATENR" },
    );
    expect(elements(html, "li")).toHaveLength(1);
    expect(html).toContain(">Tomatenr</mark>");
    expect(html).toMatch(/<p role="status"[^>]*>(?:(?!<\/p>).)*Treffer/);
    expect(text(html)).toContain("1 Treffer für „TOMATENR“");
  });

  it("US-07 AK 2: a search without a match says so and can be reset", async () => {
    const html = await archivePage(
      { "/recipes": ok(recipes), "/pantry": ok([REIS]) },
      { search: "Pizza" },
    );
    expect(text(html)).toContain(
      "Kein Rezept gefunden. Zu „Pizza“ gibt es kein Rezept.",
    );
    expect(elements(html, "button").map(text)).toContain("Suche zurücksetzen");
    expect(html).not.toContain("<li");
  });

  it("guides the user when the combination of search and full-match filter has no results", async () => {
    // Tomatenreis is fully matched, but Eierreis is not. The search for Eierreis
    // must not silently show an empty list after selecting the full-match filter.
    const html = await archivePage(
      { "/recipes": ok(recipes), "/pantry": ok([REIS, TOMATE]) },
      { search: "Eierreis", filter: true },
    );
    expect(elements(html, "li")).toHaveLength(0);
    expect(elements(html, "button").map(text)).toContain("Filter aufheben");
    expect(text(html)).not.toContain("Kein Rezept gefunden.");
  });

  it("offers a retry instead of a dead-end after a server error loading the archive", async () => {
    const html = await archivePage({
      "/recipes": apiError(500, "UNKNOWN"),
      "/pantry": ok([REIS]),
    });
    expect(html).toContain('role="alert"');
    expect(elements(html, "button").map(text)).toContain("Erneut versuchen");
    expect(text(html)).not.toContain("Noch keine Rezepte");
  });

  it("without the pantry nothing is claimed as missing and the filter is off", async () => {
    const html = await archivePage({
      "/recipes": ok(recipes),
      "/pantry": apiError(500, "UNKNOWN"),
    });
    expect(elements(html, "li").map(text)).toEqual([
      "Eierreis 2 Zutaten",
      "Tomatenreis 2 Zutaten",
    ]);
    const filter = elements(html, "button").find((b) => text(b) === "Alles da");
    expect(filter).toMatch(/\sdisabled/);
    expect(html).toContain('role="alert"');
  });

  it("US-30 AK 2: without a connection a hint replaces the button for a new recipe", async () => {
    isOffline.value = true;
    const html = await archivePage({
      "/recipes": ok(recipes),
      "/pantry": ok([]),
    });
    expect(elements(html, "li").map(text)).toEqual([
      "Eierreis 2 fehlen Es fehlt: Reis , Ei",
      "Tomatenreis 2 fehlen Es fehlt: Reis , Tomate",
    ]);
    expect(html).not.toContain('href="/recipes/new"');
    expect(text(html)).toContain(
      "Offline: Neue Rezepte anlegen ist gerade nicht möglich.",
    );
  });
});

describe("starter recipe meal view", () => {
  it("shows a recipe and its preparation, with copy editing secondary and no create form", async () => {
    loaded.paths = { "shopping-list": false };
    const html = await render(StarterRecipePage, "/recipes/starter/apple-oats");
    expect(elements(html, "h1").map(text)).toEqual(["Apfel-Zimt-Porridge"]);
    expect(elements(html, "h2").map(text)).toEqual(["Zutaten", "Zubereitung"]);
    expect(text(html)).toContain("Haferflocken");
    expect(text(html)).toContain("In meine Rezepte übernehmen");
    expect(text(html)).toContain("Kopie bearbeiten");
    expect(html).not.toContain("<form");
    expect(text(html)).not.toContain("Jetzt kochen");
  });
  it("keeps a disabled catalogue hidden even on a direct recipe URL", async () => {
    loaded.paths = { "starter-catalog": false };
    const html = await render(StarterRecipePage, "/recipes/starter/apple-oats");
    expect(text(html)).toContain("Rezept nicht gefunden");
    expect(text(html)).not.toContain("Kopie bearbeiten");
  });
});
