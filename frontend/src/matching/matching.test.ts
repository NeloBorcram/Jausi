import { describe, expect, it } from "vitest";
import {
  berechneMatching,
  filtereVollstaendigPassende,
  type MatchingErgebnis,
} from "./matching";
import { ladeTestfaelle, type Testfall } from "./testfaelle";

const testfaelle = ladeTestfaelle();

/** Ergebnis in lesbare, reihenfolgeunabhängige Form bringen (Namen statt IDs). */
function lesbar(ergebnisse: MatchingErgebnis[], fall: Testfall) {
  return ergebnisse
    .map((e) => ({
      name: e.name,
      anzahlFehlend: e.anzahlFehlend,
      fehlendeZutaten: e.fehlendeZutatIds
        .map((id) => fall.zutatName.get(id) ?? `unbekannte ID ${id}`)
        .sort((a, b) => a.localeCompare(b, "de")),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}

function erwartetLesbar(fall: Testfall) {
  return fall.erwartet
    .map((e) => ({
      name: e.name,
      anzahlFehlend: e.fehlendeZutaten.length,
      fehlendeZutaten: [...e.fehlendeZutaten].sort((a, b) =>
        a.localeCompare(b, "de"),
      ),
    }))
    .sort((a, b) => a.name.localeCompare(b.name, "de"));
}

describe("Testfälle aus matching-testfaelle.csv", () => {
  it("enthält alle 13 Fälle", () => {
    expect(testfaelle.map((f) => f.id)).toEqual(
      Array.from(
        { length: 13 },
        (_, i) => `M${String(i + 1).padStart(2, "0")}`,
      ),
    );
  });
});

describe("berechneMatching – Fälle aus matching-testfaelle.csv (US-09, NFR-05)", () => {
  it.each(
    testfaelle
      .filter((f) => !f.nurVollstaendigPassende)
      .map((f) => [`${f.id}: ${f.beschreibung} (${f.bezug})`, f] as const),
  )("%s", (_titel, fall) => {
    const ergebnis = berechneMatching(fall.rezepte, fall.vorrat);

    expect(lesbar(ergebnis, fall)).toEqual(erwartetLesbar(fall));
    for (const e of ergebnis) {
      expect(e.anzahlFehlend).toBe(e.fehlendeZutatIds.length);
      const rezept = fall.rezepte.find((r) => r.name === e.name);
      expect(e.rezeptId).toBe(rezept?.rezeptId);
    }
  });
});

describe("filtereVollstaendigPassende – Filter „nur vollständig passende“ aus matching-testfaelle.csv (US-08)", () => {
  it.each(
    testfaelle
      .filter((f) => f.nurVollstaendigPassende)
      .map((f) => [`${f.id}: ${f.beschreibung} (${f.bezug})`, f] as const),
  )("%s", (_titel, fall) => {
    const ergebnis = filtereVollstaendigPassende(
      berechneMatching(fall.rezepte, fall.vorrat),
    );

    expect(lesbar(ergebnis, fall)).toEqual(erwartetLesbar(fall));
  });
});

describe("berechneMatching – Randfälle aus den Anforderungen", () => {
  it("US-09/fachliche Regeln: doppelte Zutat-ID im Rezept zählt nur einmal als fehlend", () => {
    const ergebnis = berechneMatching(
      [{ rezeptId: 1, name: "Eierreis", zutatIds: [1, 2, 2] }],
      new Set([1]),
    );
    expect(ergebnis).toEqual([
      {
        rezeptId: 1,
        name: "Eierreis",
        anzahlFehlend: 1,
        fehlendeZutatIds: [2],
      },
    ]);
  });

  it("NFR-05/ADR-0005 reine Funktion: Eingaben bleiben unverändert", () => {
    const rezepte = [{ rezeptId: 1, name: "Eierreis", zutatIds: [1, 2] }];
    const vorrat = new Set([1]);
    berechneMatching(rezepte, vorrat);
    expect(rezepte).toEqual([
      { rezeptId: 1, name: "Eierreis", zutatIds: [1, 2] },
    ]);
    expect([...vorrat]).toEqual([1]);
  });
});
