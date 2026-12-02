import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { anfrage, offline, setzeBeiNichtAngemeldet } from "./client";

function antwort(status: number, body?: unknown): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: body === undefined ? {} : { "Content-Type": "application/json" },
  });
}

const fetchMock = vi.fn<typeof fetch>();

function gesendeteHeader(): Headers {
  const init = fetchMock.mock.calls[0]?.[1];
  return new Headers(init?.headers);
}

beforeEach(() => {
  fetchMock.mockReset();
  vi.stubGlobal("fetch", fetchMock);
  vi.stubGlobal("document", { cookie: "andere=1; XSRF-TOKEN=abc%3D123" });
  setzeBeiNichtAngemeldet(() => {});
  offline.value = false;
});

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("API-Client: CSRF-Schutz", () => {
  it("sendet bei GET keinen CSRF-Header, aber Cookies der eigenen Herkunft", async () => {
    fetchMock.mockResolvedValue(antwort(200, []));
    await anfrage("get", "/vorrat");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("/api/vorrat");
    expect(init?.method).toBe("GET");
    expect(init?.credentials).toBe("same-origin");
    expect(gesendeteHeader().has("X-XSRF-TOKEN")).toBe(false);
  });

  it.each([
    ["post", "/rezepte"],
    ["put", "/vorrat/{zutatId}"],
    ["delete", "/rezepte/{id}"],
  ] as const)(
    "sendet bei %s den CSRF-Header aus dem Cookie XSRF-TOKEN",
    async (methode, pfad) => {
      fetchMock.mockResolvedValue(antwort(204));
      await anfrage(methode, pfad, {
        params: { zutatId: 3, id: 3 },
        body: methode === "post" ? { name: "x" } : undefined,
      } as never);
      expect(gesendeteHeader().get("X-XSRF-TOKEN")).toBe("abc=123");
    },
  );

  it("setzt Pfadparameter ein und sendet den Körper als JSON", async () => {
    fetchMock.mockResolvedValue(antwort(200, { zutatId: 3, name: "Reis" }));
    const ergebnis = await anfrage("put", "/vorrat/{zutatId}", {
      params: { zutatId: 3 },
    });
    expect(fetchMock.mock.calls[0]![0]).toBe("/api/vorrat/3");
    expect(ergebnis).toEqual({ ok: true, daten: { zutatId: 3, name: "Reis" } });

    fetchMock.mockClear();
    fetchMock.mockResolvedValue(antwort(201, { id: 1 }));
    const eingabe = {
      name: "Tomatenreis",
      zutaten: [{ zutatId: 3 }],
      zubereitung: "Kochen.",
    };
    await anfrage("post", "/rezepte", { body: eingabe });
    const init = fetchMock.mock.calls[0]![1]!;
    expect(JSON.parse(init.body as string)).toEqual(eingabe);
    expect(gesendeteHeader().get("Content-Type")).toBe("application/json");
  });
});

describe("API-Client: Fehlerformat", () => {
  it("liefert Code, Meldung und Felder aus dem einheitlichen Fehlerformat", async () => {
    const fehler = {
      code: "VALIDIERUNG",
      meldung: "Das Rezept konnte nicht gespeichert werden.",
      felder: [{ feld: "zutaten", grund: "Mindestens eine Zutat angeben." }],
    };
    fetchMock.mockResolvedValue(antwort(400, { fehler }));
    const ergebnis = await anfrage("post", "/rezepte", {
      body: { name: "", zutaten: [], zubereitung: "" },
    });
    expect(ergebnis).toEqual({ ok: false, art: "fehler", status: 400, fehler });
  });

  it("erzeugt einen lesbaren Fehler, wenn der Körper nicht dem Format entspricht", async () => {
    fetchMock.mockResolvedValue(
      new Response("<html>Fehler</html>", { status: 500 }),
    );
    const ergebnis = await anfrage("get", "/rezepte");
    expect(ergebnis.ok).toBe(false);
    if (ergebnis.ok || ergebnis.art !== "fehler") throw new Error("Fehler");
    expect(ergebnis.status).toBe(500);
    expect(ergebnis.fehler.code).toBe("UNBEKANNT");
    expect(ergebnis.fehler.meldung).not.toBe("");
  });
});

describe("API-Client: 401", () => {
  it("ruft bei 401 den Hook zur Anmeldung auf, auch ohne Fehlerkörper", async () => {
    const zurAnmeldung = vi.fn();
    setzeBeiNichtAngemeldet(zurAnmeldung);
    fetchMock.mockResolvedValue(antwort(401));
    const ergebnis = await anfrage("get", "/vorrat");
    expect(zurAnmeldung).toHaveBeenCalledOnce();
    expect(ergebnis).toMatchObject({
      ok: false,
      art: "fehler",
      status: 401,
      fehler: { code: "NICHT_ANGEMELDET" },
    });
  });

  it("leitet bei falschen Zugangsdaten nicht um, damit die Anmeldeseite den Fehler zeigt", async () => {
    const zurAnmeldung = vi.fn();
    setzeBeiNichtAngemeldet(zurAnmeldung);
    fetchMock.mockResolvedValue(
      antwort(401, {
        fehler: {
          code: "ANMELDUNG_FEHLGESCHLAGEN",
          meldung: "E-Mail oder Passwort falsch.",
        },
      }),
    );
    const ergebnis = await anfrage("post", "/sitzung", {
      body: { email: "lena@example.org", passwort: "falsch123" },
    });
    expect(zurAnmeldung).not.toHaveBeenCalled();
    expect(ergebnis).toMatchObject({
      fehler: { code: "ANMELDUNG_FEHLGESCHLAGEN" },
    });
  });
});

describe("API-Client: keine Verbindung", () => {
  it("meldet „Keine Internetverbindung“, wenn der Server nicht erreichbar ist", async () => {
    fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
    const ergebnis = await anfrage("get", "/vorrat");
    expect(ergebnis).toEqual({
      ok: false,
      art: "offline",
      meldung: "Keine Internetverbindung",
    });
    expect(offline.value).toBe(true);
  });

  it("hebt den Offline-Zustand nach der nächsten erfolgreichen Antwort auf", async () => {
    offline.value = true;
    fetchMock.mockResolvedValue(antwort(200, []));
    await anfrage("get", "/vorrat");
    expect(offline.value).toBe(false);
  });
});
