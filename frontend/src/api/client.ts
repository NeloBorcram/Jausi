import { ref } from "vue";
import type { components, paths } from "./schema";

/** Dünne Hülle um fetch, typisiert aus api/openapi.yaml (siehe docs/api.md). */

type Methode = "get" | "post" | "put" | "delete";
type Pfad = keyof paths;
type Operation<P extends Pfad, M extends Methode> = NonNullable<paths[P][M]>;
type PfadMit<M extends Methode> = {
  [P in Pfad]: paths[P][M] extends undefined ? never : P;
}[Pfad];

type Erfolg<R> = R extends { 200: infer A }
  ? A
  : R extends { 201: infer A }
    ? A
    : R extends { 204: unknown }
      ? { content?: never }
      : never;
type JsonInhalt<A> = A extends { content: { "application/json": infer J } }
  ? J
  : undefined;

export type Antwortdaten<P extends Pfad, M extends Methode> = JsonInhalt<
  Erfolg<Operation<P, M>["responses"]>
>;

type Parameter<O> = O extends { parameters: { path: infer Pa } }
  ? [Pa] extends [never | undefined]
    ? { params?: never }
    : { params: Pa }
  : { params?: never };
type Abfrage<O> = O extends { parameters: { query?: infer Q } }
  ? [Q] extends [never | undefined]
    ? { query?: never }
    : { query?: Q }
  : { query?: never };
type Koerper<O> = O extends {
  requestBody: { content: { "application/json": infer B } };
}
  ? { body: B }
  : O extends { requestBody?: { content: { "application/json": infer B } } }
    ? { body?: B }
    : { body?: never };

export type Optionen<P extends Pfad, M extends Methode> = Parameter<
  Operation<P, M>
> &
  Abfrage<Operation<P, M>> &
  Koerper<Operation<P, M>>;

type VertragsFehler = components["schemas"]["Fehler"]["fehler"];
export type ApiFehler = Omit<VertragsFehler, "code"> & {
  code: VertragsFehler["code"] | "UNBEKANNT";
};

export type ApiErgebnis<T> =
  | { ok: true; daten: T }
  | { ok: false; art: "fehler"; status: number; fehler: ApiFehler }
  | { ok: false; art: "offline"; meldung: string };

export const KEINE_VERBINDUNG = "Keine Internetverbindung";

/** true, solange der Server zuletzt nicht erreichbar war (NFR-04). */
export const offline = ref(false);

let beiNichtAngemeldet: () => void = () => {};

/** Wird bei 401 aufgerufen, außer bei falschen Zugangsdaten; main.ts leitet zur Anmeldung. */
export function setzeBeiNichtAngemeldet(handler: () => void): void {
  beiNichtAngemeldet = handler;
}

const ERSATZ: Record<number, Pick<ApiFehler, "code" | "meldung">> = {
  401: { code: "NICHT_ANGEMELDET", meldung: "Bitte melde dich an." },
  403: {
    code: "VERBOTEN",
    meldung: "Die Anfrage wurde abgelehnt. Bitte lade die Seite neu.",
  },
  404: { code: "NICHT_GEFUNDEN", meldung: "Das gibt es nicht (mehr)." },
};

function csrfToken(): string | undefined {
  const cookies = globalThis.document?.cookie ?? "";
  for (const teil of cookies.split(";")) {
    const [name, ...wert] = teil.trim().split("=");
    if (name === "XSRF-TOKEN") return decodeURIComponent(wert.join("="));
  }
  return undefined;
}

function baueUrl(
  pfad: string,
  params?: Record<string, unknown>,
  query?: Record<string, unknown>,
): string {
  const ersetzt = pfad.replace(/\{(\w+)\}/g, (_, name: string) =>
    encodeURIComponent(String(params?.[name])),
  );
  const suche = new URLSearchParams();
  for (const [name, wert] of Object.entries(query ?? {})) {
    if (wert !== undefined && wert !== null) suche.set(name, String(wert));
  }
  const text = suche.toString();
  return `/api${ersetzt}${text ? `?${text}` : ""}`;
}

function istVertragsFehler(wert: unknown): wert is { fehler: VertragsFehler } {
  if (typeof wert !== "object" || wert === null || !("fehler" in wert)) {
    return false;
  }
  const fehler = (wert as { fehler: unknown }).fehler;
  return (
    typeof fehler === "object" &&
    fehler !== null &&
    typeof (fehler as VertragsFehler).code === "string" &&
    typeof (fehler as VertragsFehler).meldung === "string"
  );
}

async function leseFehler(antwort: Response): Promise<ApiFehler> {
  try {
    const inhalt: unknown = await antwort.json();
    if (istVertragsFehler(inhalt)) return inhalt.fehler;
  } catch {
    // kein JSON im Vertragsformat, Ersatzmeldung unten
  }
  return (
    ERSATZ[antwort.status] ?? {
      code: "UNBEKANNT",
      meldung: "Etwas ist schiefgelaufen. Bitte versuche es später erneut.",
    }
  );
}

export async function anfrage<P extends PfadMit<M>, M extends Methode>(
  methode: M,
  pfad: P,
  ...[optionen]: {} extends Optionen<P, M>
    ? [optionen?: Optionen<P, M>]
    : [optionen: Optionen<P, M>]
): Promise<ApiErgebnis<Antwortdaten<P, M>>> {
  const { params, query, body } = (optionen ?? {}) as {
    params?: Record<string, unknown>;
    query?: Record<string, unknown>;
    body?: unknown;
  };
  const headers = new Headers({ Accept: "application/json" });
  if (body !== undefined) headers.set("Content-Type", "application/json");
  if (methode !== "get") {
    const token = csrfToken();
    if (token) headers.set("X-XSRF-TOKEN", token);
  }

  let antwort: Response;
  try {
    antwort = await fetch(baueUrl(pfad, params, query), {
      method: methode.toUpperCase(),
      credentials: "same-origin",
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: AbortSignal.timeout(15000),
    });
  } catch {
    offline.value = true;
    return { ok: false, art: "offline", meldung: KEINE_VERBINDUNG };
  }
  offline.value = false;

  if (!antwort.ok) {
    const fehler = await leseFehler(antwort);
    if (antwort.status === 401 && fehler.code !== "ANMELDUNG_FEHLGESCHLAGEN") {
      beiNichtAngemeldet();
    }
    return { ok: false, art: "fehler", status: antwort.status, fehler };
  }
  const daten =
    antwort.status === 204 ? undefined : ((await antwort.json()) as unknown);
  return { ok: true, daten: daten as Antwortdaten<P, M> };
}
