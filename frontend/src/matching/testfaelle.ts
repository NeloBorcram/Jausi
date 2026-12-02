// Nur für Tests: liest data/testdaten/matching-testfaelle.csv und übersetzt
// Zutatennamen in synthetische IDs. Enthält keine Matching-Logik.
import csvText from "../../../data/testdaten/matching-testfaelle.csv?raw";
import type { MatchingRezept } from "./matching";

export interface ErwartetesErgebnis {
  name: string;
  fehlendeZutaten: string[];
}

export interface Testfall {
  id: string;
  beschreibung: string;
  bezug: string;
  /** Fall prüft den Filter „nur vollständig passende Rezepte“ (US-08). */
  nurVollstaendigPassende: boolean;
  rezepte: MatchingRezept[];
  vorrat: Set<number>;
  erwartet: ErwartetesErgebnis[];
  /** Synthetische Zutat-ID → Zutatenname, um Ergebnisse lesbar zu vergleichen. */
  zutatName: Map<number, string>;
}

/** Zerlegt CSV nach RFC 4180 (Anführungszeichen, verdoppelte "" im Feld). */
export function parseCsv(text: string): string[][] {
  const zeilen: string[][] = [];
  let zeile: string[] = [];
  let feld = "";
  let inQuotes = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"' && text[i + 1] === '"') {
        feld += '"';
        i++;
      } else if (c === '"') {
        inQuotes = false;
      } else {
        feld += c;
      }
    } else if (c === '"') {
      inQuotes = true;
    } else if (c === ",") {
      zeile.push(feld);
      feld = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      zeile.push(feld);
      feld = "";
      if (zeile.some((f) => f !== "")) zeilen.push(zeile);
      zeile = [];
    } else {
      feld += c;
    }
  }
  zeile.push(feld);
  if (zeile.some((f) => f !== "")) zeilen.push(zeile);
  return zeilen;
}

/** Teilt an einem Trennzeichen, aber nicht innerhalb von Klammern. */
function teileAusserhalbKlammern(text: string, trenner: string): string[] {
  const teile: string[] = [];
  let tiefe = 0;
  let aktuell = "";
  for (const c of text) {
    if (c === "(") tiefe++;
    if (c === ")") tiefe--;
    if (c === trenner && tiefe === 0) {
      teile.push(aktuell);
      aktuell = "";
    } else {
      aktuell += c;
    }
  }
  teile.push(aktuell);
  return teile.map((t) => t.trim()).filter((t) => t !== "");
}

/** „Reis (500 g)“ → „Reis“: Mengen, Hinweise und Notizen in Klammern zählen nicht. */
function zutatOhneKlammer(text: string): string {
  return text.replace(/\(.*\)/, "").trim();
}

function istLeer(feld: string): boolean {
  const f = feld.trim();
  return f === "" || f === "(leer)" || f === "(keine)";
}

/** „Name: A, B | Name: C“ → [{name, zutaten}] */
function parseRezepte(feld: string): { name: string; zutaten: string[] }[] {
  if (istLeer(feld)) return [];
  return teileAusserhalbKlammern(feld, "|").map((eintrag) => {
    const doppelpunkt = eintrag.indexOf(":");
    return {
      name: eintrag.slice(0, doppelpunkt).trim(),
      zutaten: teileAusserhalbKlammern(eintrag.slice(doppelpunkt + 1), ",").map(
        zutatOhneKlammer,
      ),
    };
  });
}

/** „A; B (Notiz)“ → [A, B] */
function parseVorrat(feld: string): string[] {
  if (istLeer(feld)) return [];
  return teileAusserhalbKlammern(feld, ";").map(zutatOhneKlammer);
}

/** „Name: alles da | Name: 1 fehlt (A) | Name: 3 fehlen (A, B, C)“ */
function parseErwartet(feld: string): ErwartetesErgebnis[] {
  if (istLeer(feld)) return [];
  return teileAusserhalbKlammern(feld, "|").map((eintrag) => {
    const doppelpunkt = eintrag.indexOf(":");
    const name = eintrag.slice(0, doppelpunkt).trim();
    const rest = eintrag.slice(doppelpunkt + 1).trim();
    if (rest === "alles da") return { name, fehlendeZutaten: [] };
    const treffer = /^(\d+) fehl(?:t|en) \((.*)\)$/.exec(rest);
    if (!treffer) throw new Error(`Unbekanntes Format in „erwartet“: ${rest}`);
    const fehlendeZutaten = teileAusserhalbKlammern(treffer[2], ",");
    if (Number(treffer[1]) !== fehlendeZutaten.length) {
      throw new Error(`Anzahl passt nicht zur Liste: ${rest}`);
    }
    return { name, fehlendeZutaten };
  });
}

export function ladeTestfaelle(): Testfall[] {
  const [kopf, ...zeilen] = parseCsv(csvText);
  const spalte = (n: string) => {
    const i = kopf.indexOf(n);
    if (i < 0) throw new Error(`Spalte fehlt: ${n}`);
    return i;
  };
  const s = {
    id: spalte("id"),
    beschreibung: spalte("beschreibung"),
    rezepte: spalte("rezepte"),
    vorrat: spalte("vorrat"),
    erwartet: spalte("erwartet"),
    bezug: spalte("bezug"),
  };

  return zeilen.map((z) => {
    const zutatId = new Map<string, number>();
    const idFuer = (name: string) => {
      if (!zutatId.has(name)) zutatId.set(name, zutatId.size + 1);
      return zutatId.get(name)!;
    };
    const rezepte = parseRezepte(z[s.rezepte]).map((r, i) => ({
      rezeptId: 100 + i,
      name: r.name,
      zutatIds: r.zutaten.map(idFuer),
    }));
    const vorrat = new Set(parseVorrat(z[s.vorrat]).map(idFuer));
    const zutatName = new Map([...zutatId].map(([n, id]) => [id, n]));
    const beschreibung = z[s.beschreibung];
    return {
      id: z[s.id],
      beschreibung,
      bezug: z[s.bezug],
      nurVollstaendigPassende: /nur vollständig passende/i.test(beschreibung),
      rezepte,
      vorrat,
      erwartet: parseErwartet(z[s.erwartet]),
      zutatName,
    };
  });
}
