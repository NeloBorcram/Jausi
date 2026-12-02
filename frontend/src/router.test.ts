import { describe, expect, it } from "vitest";
import { createMemoryHistory } from "vue-router";
import { erstelleRouter } from "./router";

describe("Router", () => {
  const router = erstelleRouter(createMemoryHistory());

  it.each([
    ["anmelden", "/anmelden"],
    ["registrieren", "/registrieren"],
    ["vorrat", "/vorrat"],
    ["archiv", "/archiv"],
    ["rezept-anlegen", "/rezepte/neu"],
    ["rezept-anzeigen", "/rezepte/7"],
    ["rezept-bearbeiten", "/rezepte/7/bearbeiten"],
    ["konto", "/konto"],
    ["datenschutz", "/datenschutz"],
    ["impressum", "/impressum"],
  ])("enthält die MVP-Route %s unter %s", (name, pfad) => {
    expect(router.resolve(pfad).name).toBe(name);
  });

  it("öffnet ohne Pfad den Vorrat", async () => {
    await router.push("/");
    expect(router.currentRoute.value.name).toBe("vorrat");
  });

  it("macht nur Anmelden, Registrieren und die rechtlichen Seiten öffentlich", () => {
    const oeffentlich = router
      .getRoutes()
      .filter((route) => route.meta.oeffentlich)
      .map((route) => route.name)
      .sort();
    expect(oeffentlich).toEqual([
      "anmelden",
      "datenschutz",
      "impressum",
      "registrieren",
    ]);
  });
});
