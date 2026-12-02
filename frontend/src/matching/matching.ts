/**
 * Matching: Abgleich der Rezepte mit dem aktuellen Vorrat (docs/api.md#matching).
 *
 * Reine Funktion ohne Netz, Speicher oder Oberfläche (NFR-05, ADR-0005).
 * Fehlend ist jede Zutat eines Rezepts, die nicht im Vorrat steht; Mengen
 * spielen keine Rolle. Jedes übergebene Rezept erscheint genau einmal im Ergebnis.
 */

export interface MatchingRezept {
  rezeptId: number;
  name: string;
  zutatIds: number[];
}

export interface MatchingErgebnis {
  rezeptId: number;
  name: string;
  anzahlFehlend: number;
  fehlendeZutatIds: number[];
}

/**
 * Berechnet je Rezept die fehlenden Zutaten und ihre Anzahl (US-09).
 * `anzahlFehlend` ist gleich `fehlendeZutatIds.length`.
 */
export function berechneMatching(
  rezepte: MatchingRezept[],
  vorrat: Set<number>,
): MatchingErgebnis[] {
  void rezepte;
  void vorrat;
  throw new Error("nicht implementiert");
}

/**
 * Filter „nur vollständig passende Rezepte“ (US-08): behält nur Ergebnisse
 * ohne fehlende Zutat. Ein leeres Ergebnis bedeutet „Keine Rezepte mit allen
 * Zutaten vorhanden“.
 */
export function filtereVollstaendigPassende(
  ergebnisse: MatchingErgebnis[],
): MatchingErgebnis[] {
  void ergebnisse;
  throw new Error("nicht implementiert");
}
