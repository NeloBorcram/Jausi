<p align="center">
  <img src="docs/assets/maskottchen/logo-moehrchen.png" alt="Jausi-Logo: Möhrchen mit zwei Einkaufstaschen" width="220">
</p>

<h1 align="center">Jausi</h1>

<p align="center">
  <strong>Rezepte mit dem, was du daheim hast.</strong>
</p>

> [!TIP]
> **Jausi ausprobieren:** [Webseite](https://jausi.at) · [App](https://app.jausi.at) · [Staging](https://app-staging.jausi.at) (geschützt). Bitte nur Testdaten verwenden.

> [!NOTE]
> **Auf einen Blick**
> - **Was:** App, die einen persönlichen Lebensmittelvorrat mit einem Rezeptarchiv verbindet und zeigt, welche Gerichte mit vorhandenen Zutaten möglich sind.
> - **Für wen:** Menschen, die mit dem kochen wollen, was daheim ist, allen voran Studierende.
> - **Wo:** im Smartphone-Browser, mit Konto auf jedem Gerät; eine eigene App kommt später.
> - **Stand:** [Projektstand und Abnahme](#projektstand).

## Problem

Jausi beantwortet **„Was kann ich heute mit meinem Vorrat kochen?“** und hilft, Lebensmittel zu nutzen und Einkäufe zu vermeiden.

**Warum das relevant ist:**

- In österreichischen Haushalten werden pro Person und Jahr rund **69 kg Lebensmittel** weggeworfen, davon etwa **37 kg vermeidbar** ([BMLUK, Daten 2024](https://www.bmluk.gv.at/themen/abfall-und-kreislaufwirtschaft/abfallvermeidung/lebensmittel/oesterreich/haushalte.html)).
- Rund **ein Drittel** wünschte sich Rezepte zur Resteverwertung ([Verbraucherzentrale NRW](https://www.verbraucherzentrale.nrw/pressemitteilungen/neue-umfrage-fortschritte-bei-vermeidung-von-lebensmittelabfaellen-111819)).
- **Jüngere Menschen** verschwenden mehr Lebensmittel als ältere ([ZHAW](https://www.zhaw.ch/de/medien/medienmitteilungen/detailansicht-medienmitteilung/event-news/frauen-ernaehren-sich-nachhaltiger-aeltere-verschwenden-weniger-nahrungsmittel/)).

Zu Studierenden fehlt eine Erhebung.

## Zielgruppe

Drei fiktive [Personas](docs/personas.md):

| Persona | Motivation |
| --- | --- |
| 🎓 **Lena, 22, Studentin** (primär) | entscheidet schnell, kauft nur das Nötigste |
| 🌱 **Andrea, 38, berufstätig** | will Vorhandenes aufbrauchen |
| 🍳 **Jonas, 19, Lehrling** | kocht neu, nutzt sein kleines Repertoire |

## So funktioniert Jausi

```mermaid
flowchart LR
    K["🧺 Zutatenkatalog<br/>vom Team gepflegt"] --> V["🥕 Vorrat<br/>was ich daheim habe"]
    K --> R["📖 Rezeptarchiv<br/>meine eigenen Rezepte"]
    U["👤 Konto<br/>Daten auf dem Server"] --> V
    U --> R
    V --> M{"Matching"}
    R --> M
    M --> P["✅ Vollständig passend<br/>sofort kochbar"]
    M --> F["🛒 Fehlende Zutaten<br/>je Rezept"]
```

Das Matching prüft Vorhandensein, nicht Mengen. Optional helfen Schnellwahl, Kochvorlieben und Beispielrezepte beim Einstieg.

## Funktionsumfang (MVP)

Der [MVP](docs/mvp.md) umfasst Konto, Vorrat, Archiv und Matching. Offline bleibt der letzte Stand lesbar. Erweiterungen umfassen freiwillige Beispielrezepte mit pflanzlichen Varianten, Suche und Kochvorlieben. Freigaben und Abnahme bleiben getrennt. Keine AI-Funktion, Mengenautomatik oder Einkaufsliste.

## Wegweiser

| Kursvorgabe | Dokument |
| --- | --- |
| Phase 1: Idee, Problem, Zielgruppe, Ziel | dieses README |
| Phase 1: User Stories, Anforderungen, Prioritäten | [requirements.md](docs/requirements.md) |
| Phase 1: MVP-Scope, Demo-Ablauf, Definition of Done | [mvp.md](docs/mvp.md) |
| Alle Phasen: AI-Einsatz und Bewertung | [ai-usage.md](docs/ai-usage.md) |
| Phase 2: Architektur, Varianten, Diagramm | [architecture.md](docs/architecture.md) |
| Phase 2: Hosting und Kosten | [hosting.md](docs/hosting.md) |
| Phase 2: Architekturentscheidungen | [adr/](docs/adr/README.md) |
| Phase 2: Datenmodell | [datenmodell.md](docs/datenmodell.md) |
| Phase 2: API-Design | [api.md](docs/api.md), [openapi.yaml](api/openapi.yaml) |
| Phase 3: Implementierung und Einrichtung | [implementation.md](docs/implementation.md) |
| Phase 4: Tests, Review | [testing.md](docs/testing.md), [ai-code-review.md](docs/ai-code-review.md) |
| Phase 5: Evaluation und Reflexion | [evaluation.md](docs/evaluation.md) |

Ergänzend: [Personas](docs/personas.md), [Branding](docs/branding.md), [Datenschutzerklärung und Impressum](frontend/src/legal/). [Team](docs/team/) · [Entwickler-Wegweiser](docs/team/agent-workflow.md). Backlog: [Issues](https://github.com/NeloBorcram/Jausi/issues).

## Team

Manuela, Alex, Manuel und Roger.

## Mit Docker starten

Für einen schnellen lokalen Test (Docker mit Compose v2):

```bash
docker compose up
```

Dann [localhost:8080](http://localhost:8080) öffnen. Mit Demo-Konto (erfundene Daten):

```bash
docker compose --profile demo up
```

Demo-Login: `demo@jausi.invalid`, `demo-passwort-2026` (nur lokal). Stop: `docker compose --profile demo down` (mit `-v` Daten löschen).

## Privat selbst hosten

Repository forken oder klonen. Für dauerhafte Daten und eigene lokale Konten: [Standalone-Docker-Anleitung](docs/team/selbsthosting.md). Keine Keycloak- oder Jausi.at-Zugangsdaten nötig.

## Lokal starten

Einmalig Java 21, Node 24 und Docker installieren. Im Repository:

```bash
cd frontend
npm ci
node scripts/dev-local.mjs
```

Windows: ggf. `npm.cmd ci`. Der Starthelfer startet PostgreSQL und Vite (Hot Reload); Demo-Konto verfügbar. `Ctrl+C` beendet beide Server und verwirft die Datenbank.

Ohne Backend: `npm run dev:mock`, für die Admin-Oberfläche `npm run dev:mock -- --admin` (nur synthetische Leseansicht, keine echten Rechte). Dauerhafte lokale Datenbank und vollständiger Build: [Einrichtung](docs/implementation.md#einrichtung-für-das-team).

## Projektstand

Phasen und Abgaben: [kursvorgaben.md](docs/team/kursvorgaben.md). Teamentscheidungen: [teamfragen.md](docs/team/teamfragen.md).

- [Staging](docs/team/staging-release.md) · [Produktionsbereitschaft](docs/team/production-readiness.md) · [Statusbericht und Abnahme](docs/team/projektstatus.md).
- Weiterentwicklung: [Identität und Zugriff](https://github.com/NeloBorcram/Jausi/issues/320), [Administration](https://github.com/NeloBorcram/Jausi/issues/368), [Beispielrezepte](https://github.com/NeloBorcram/Jausi/issues/293).
