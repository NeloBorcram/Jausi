<p align="center">
  <img src="docs/assets/maskottchen/logo-moehrchen.png" alt="Jausi-Logo: Möhrchen mit zwei Einkaufstaschen" width="220">
</p>

<h1 align="center">Jausi</h1>

<p align="center">
  <strong>Rezepte mit dem, was du daheim hast.</strong>
</p>

> [!TIP]
> **Jausi ausprobieren:** [Webseite](https://jausi.at) · [App](https://app.jausi.at) · [Staging](https://app-staging.jausi.at) (geschützt). Nur Testdaten.

> [!NOTE]
> **Auf einen Blick**
> - **Was:** Persönlicher Vorrat, Rezeptarchiv und passende Gerichte; Einkaufs- und Koch-Beta; [optionale Rezeptintegration](docs/team/recipe-integration.md).
> - **Für wen:** Menschen, die mit dem kochen wollen, was daheim ist, allen voran Studierende.
> - **Wo:** Smartphone-Browser, mit Konto auf jedem Gerät.
> - **Stand:** [Checkout-Version](VERSION) · [Abnahme](#projektstand). Die App zeigt ihre Build-Version inklusive automatisch gezählter Git-Revision.

## Problem

Jausi beantwortet **„Was kann ich heute mit meinem Vorrat kochen?“** und hilft, Lebensmittel zu nutzen.

**Warum:**

- In österreichischen Haushalten werden pro Person und Jahr rund **69 kg Lebensmittel** weggeworfen, davon etwa **37 kg vermeidbar** ([BMLUK, Daten 2024](https://www.bmluk.gv.at/themen/abfall-und-kreislaufwirtschaft/abfallvermeidung/lebensmittel/oesterreich/haushalte.html)).
- Rund **ein Drittel** wünschte sich Rezepte zur Resteverwertung ([Verbraucherzentrale NRW](https://www.verbraucherzentrale.nrw/pressemitteilungen/neue-umfrage-fortschritte-bei-vermeidung-von-lebensmittelabfaellen-111819)).
- **Jüngere Menschen** verschwenden mehr Lebensmittel als ältere ([ZHAW](https://www.zhaw.ch/de/medien/medienmitteilungen/detailansicht-medienmitteilung/event-news/frauen-ernaehren-sich-nachhaltiger-aeltere-verschwenden-weniger-nahrungsmittel/)).

Zu Studierenden fehlt eine Erhebung.

## Zielgruppe

[Personas](docs/personas.md):

| Persona | Motivation |
| --- | --- |
| 🎓 **Lena, 22, Studentin** (primär) | entscheidet schnell, kauft nur das Nötigste |
| 🌱 **Andrea, 38, berufstätig** | will Vorhandenes aufbrauchen |
| 🍳 **Jonas, 19, Lehrling** | kocht neu, nutzt sein kleines Repertoire |

## So funktioniert Jausi

```mermaid
flowchart LR
    K["🧺 Zutatenkatalog<br/>vom Team gepflegt"] --> V["🥕 Vorrat<br/>was ich daheim habe"]
    K --> R["📖 Rezeptarchiv<br/>eigene und Beispielrezepte"]
    U["👤 Konto<br/>Daten auf dem Server"] --> V
    U --> R
    V --> M{"Matching"}
    R --> M
    M --> P["✅ Vollständig passend<br/>sofort kochbar"]
    M --> F["🛒 Fehlende Zutaten<br/>je Rezept"]
```

Matching prüft Vorhandensein, nicht Mengen. Optional: Schnellwahl, Kochzeitbereich, Beispielrezepte (private Kopien) und vegetarische oder vegane Varianten. Eigene Rezepte zuerst.

## Funktionsumfang (MVP)

Der [Kurs-MVP](docs/mvp.md) umfasst Konto, Vorrat, Archiv, Matching und Offline-Lesen. AI, Mengenautomatik und Einkaufslisten liegen außerhalb. [Beta: Einkaufsplanung, Kochmodus und Freigaben](docs/team/einkaufsplanung.md). Produktionsfreigabe separat.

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

## Installation und Betrieb

| Variante | Anmeldung | Betrieb |
| --- | --- | --- |
| [Schneller Entwicklungstest](#mit-docker-starten) | Lokal, optional Demo-Konto | Docker auf dem eigenen Rechner |
| [Private Neuinstallation](#privat-selbst-hosten) | Eigene lokale Konten | Docker und private Datenbank, ohne Jausi.at |
| [Jausi.at auf dem VPS](#jausiat-auf-dem-vps) | Zentral über Keycloak, abhängig von der Freigabe | netcup, HTTPS, getrennte Staging-/Produktionsumgebungen |

## Mit Docker starten

Für einen schnellen lokalen Test (Docker mit Compose v2), nicht für öffentliche Instanzen:

```bash
docker compose up
```

Dann [localhost:8080](http://localhost:8080) öffnen. Mit Demo-Konto (erfundene Daten):

```bash
docker compose --profile demo up
```

Demo-Login: `demo@jausi.invalid`, `demo-passwort-2026` (nur lokal). Stop: `docker compose --profile demo down` (mit `-v` Daten löschen).

## Privat selbst hosten

Git und Docker Compose v2 genügen. [Fork](https://github.com/NeloBorcram/Jausi/fork) oder Original klonen:

```bash
git clone https://github.com/NeloBorcram/Jausi.git
cd Jausi
cp .env.example .env
```

Windows PowerShell: `Copy-Item .env.example .env`. Im Fork die eigene Clone-URL nutzen. In `.env` ein langes zufälliges `JAUSI_DB_PASSWORD` setzen; Datei geheim halten.

```bash
docker compose -f compose.selfhost.yml up -d --build --wait
```

[localhost:8080](http://localhost:8080) öffnen, ein Konto registrieren und loslegen. Stoppen: `docker compose -f compose.selfhost.yml down`. Daten bleiben erhalten; `-v` löscht das Volume.

Kein Keycloak, keine Hosting-Secrets, kein Demo-Konto. Standardmäßig nur lokal erreichbar. Lokale Verwaltungsrechte und einmaliger Bootstrap-Owner sind [geplant (#579)](https://github.com/NeloBorcram/Jausi/issues/579), noch nicht verfügbar. [Updates, HTTPS und Grenzen](docs/team/selbsthosting.md).

## Jausi.at auf dem VPS

Geprüftes App-Artefakt, PostgreSQL, Caddy und getrennte Keycloak-Integration. Keine privaten Compose- oder Demo-Zugangsdaten verwenden. [VPS-Einrichtung](docs/team/netcup-vps.md) · [Identity](docs/team/identity.md) · [Staging und Promotion](docs/team/staging-release.md). Release, Funktionsfreigaben und Betriebsabnahme bleiben getrennt.

## Lokal starten

Einmalig Java 21, Node 24 und Docker installieren. Im Repository:

```bash
cd frontend
npm ci
node scripts/dev-local.mjs
```

Windows: ggf. `npm.cmd ci`. Startet PostgreSQL und Vite (Hot Reload), mit Demo-Konto. `Ctrl+C` beendet beide Server und verwirft die Datenbank.

Ohne Backend: `npm run dev:mock`, für die Admin-Oberfläche `npm run dev:mock -- --admin` (nur synthetische Leseansicht, keine echten Rechte). Dauerhafte lokale Datenbank und vollständiger Build: [Einrichtung](docs/implementation.md#einrichtung-für-das-team).

## Projektstand

[Kursvorgaben](docs/team/kursvorgaben.md) · [Teamfragen](docs/team/teamfragen.md).

- [Staging](docs/team/staging-release.md) · [Produktionsbereitschaft](docs/team/production-readiness.md) · [Statusbericht und Abnahme](docs/team/projektstatus.md) · [Systemmodell und UML](docs/team/systemmodell.md).
- Weiterentwicklung: [Identität und Zugriff](https://github.com/NeloBorcram/Jausi/issues/320), [Administration](https://github.com/NeloBorcram/Jausi/issues/368), [Beispielkatalog](https://github.com/NeloBorcram/Jausi/issues/547) · [Private Installation](https://github.com/NeloBorcram/Jausi/issues/579) · [Einkauf und Kochen](https://github.com/NeloBorcram/Jausi/issues/591).
