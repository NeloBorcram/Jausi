<p align="center">
  <img src="docs/assets/maskottchen/logo-moehrchen.png" alt="Jausi-Logo: Möhrchen mit zwei Einkaufstaschen" width="160">
</p>

<h1 align="center">Jausi</h1>

<p align="center"><strong>Rezepte mit dem, was du daheim hast.</strong></p>

[Webseite](https://jausi.at) · [Produktions-App](https://app.jausi.at) · [Staging](https://app-staging.jausi.at) (geschützt, nur Testdaten) · [Live-Status](https://jausi.at/status/) · [Issues](https://github.com/NeloBorcram/Jausi/issues)

**Für Entwickler und Mitwirkende:** Jausi ist eine mobile, deutsch-englische Progressive Web App (PWA). Sie verbindet persönlichen Vorrat, Rezeptarchiv und passendes Kochen. [VERSION](VERSION) bezeichnet die Checkout-Basis; die ausgelieferte Version enthält zusätzlich eine automatische Git-Revision. [Projektstand](docs/team/projektstatus.md) unterscheidet Code, Tests, Auslieferung und Abnahme.

## Produkt und Umfang

| Bereich | Aktueller Codepfad |
| --- | --- |
| Vorrat und Matching | Zutatenkatalog, Schnellauswahl, vorhandene/fehlende Zutaten; kein Mengenvergleich |
| Rezepte | Privates Archiv, Suche, eigene Rezepte, kopierbare Beispiele, Portionen, Kochzeit, kuratierte Varianten |
| Kochen | Geführte Schritte, optionale Detail- und Anfängerhilfen, verfasste vegetarische/vegane Varianten |
| Einkauf und Haushalt | Optionale Listen, Favoriten, Gastlink, Mitglieder, gemeinsame und persönliche Vorräte |
| Konto | Lokale Anmeldung für private Installationen; zentraler Login mit Keycloak/Google im Hosting; Sitzungsverwaltung |
| Verwaltung | Benutzer, Rollen, Funktionsfreigaben, Designstandard, Kochlayout, Audit und lesende Betriebsübersicht |
| Nutzung | Responsive DE/EN-Oberfläche, Offline-Lesen, integrierte Hilfe unter `/help` ab diesem Build |

Der [Kurs-MVP](docs/mvp.md) bleibt bewusst klein: Konto, Vorrat, Archiv, Matching und Offline-Lesen. Erweiterungen sind unabhängig vom Kursumfang und kontobezogen freigebbar. Sichtbare Funktionen hängen von Installation, Zielgruppe und Rolle ab.

**Problem und Zielgruppe:** In Österreich werden pro Person jährlich rund 69 kg Lebensmittel in Haushalten weggeworfen, davon etwa 37 kg vermeidbar ([BMLUK, Daten 2024](https://www.bmluk.gv.at/themen/abfall-und-kreislaufwirtschaft/abfallvermeidung/lebensmittel/oesterreich/haushalte.html)). Rund ein Drittel wünschte sich Resteverwertungsrezepte ([Verbraucherzentrale NRW](https://www.verbraucherzentrale.nrw/pressemitteilungen/neue-umfrage-fortschritte-bei-vermeidung-von-lebensmittelabfaellen-111819)); jüngere Menschen verschwenden mehr ([ZHAW](https://www.zhaw.ch/de/medien/medienmitteilungen/detailansicht-medienmitteilung/event-news/frauen-ernaehren-sich-nachhaltiger-aeltere-verschwenden-weniger-nahrungsmittel/)). Zu Studierenden fehlt eine eigene Erhebung. Jausi hilft, vorhandene Lebensmittel sinnvoll zu nutzen. [Personas](docs/personas.md): Studierende (primär), Berufstätige und Kocheinsteiger.

## Architektur und Integrationen

```mermaid
flowchart LR
    USER[Browser / PWA] --> EDGE[Caddy HTTPS]
    EXT[Externe Clients] --> EDGE
    EDGE --> APP[Spring Boot + Vue]
    EDGE --> IDP[Keycloak]
    IDP --> GOOGLE[Google]
    APP --> IDP
    APP --> DB[(PostgreSQL)]
    IDP --> IDDB[(Identity-DB)]
    CI[GitHub Actions] --> APP
    MON[Unabhängige Statusmessung] --> EDGE
```

| Integration | Zweck / Einstieg |
| --- | --- |
| REST / OpenAPI | [Vertrag](api/openapi.yaml), [API-Design](docs/api.md), geschützte [Swagger UI](docs/team/swagger.md) auf `/swagger` |
| Persönliche API-Zugriffstokens (PAT) | Rollenfreigabe, einzelne Lese-/Schreib-Scopes, Ablauf und sofortiger Widerruf; [Swagger / Proxy](docs/team/swagger.md) |
| Rezept-JSON / MCP | [Model Context Protocol (MCP), Import/Export, Schema 1.0/1.1 und externe Rezept-Tokens](docs/team/recipe-integration.md); optional; OAuth-Entwurf noch nicht gemergt |
| Keycloak / Google | OpenID Connect (OIDC), separate Identity-Datenbank, [Einrichtung und Grenzen](docs/team/identity.md) |
| E-Mail | Identity- und Beta-Einladungsmails mit konfiguriertem SMTP; keine Zustellgarantie |
| CI/CD | GitHub Actions, versionierte Artefakte, N−1-Migration, Staging und explizite Promotion; [Release](docs/team/staging-release.md) |
| Monitoring | Öffentliche Stichproben, private Systemdiagnose, optional ntfy; [Betriebsmonitoring](docs/team/monitoring.md) |

**Stack:** Java 21, Spring Boot, Spring Security, Vue 3, TypeScript, Vite, PostgreSQL, Flyway, Spring Session JDBC, Docker Compose. Modularer Monolith; keine Redis-Abhängigkeit. [Architektur](docs/architecture.md) · [Datenmodell](docs/datenmodell.md) · [ADRs](docs/adr/README.md).

## Schnellstart für Entwickler

Git, Docker Compose v2, Java 21 und Node 24 (Version in [.nvmrc](.nvmrc)).

### Mit Docker starten

```bash
docker compose up
```

[localhost:8080](http://localhost:8080) öffnen. Für lokale Testdaten: `docker compose --profile demo up`. Stoppen: `docker compose --profile demo down` (mit `-v` Daten löschen). Synthetisches Demo-Login: `demo@jausi.invalid`, `demo-passwort-2026`.

### Lokal starten

```bash
cd frontend
npm ci
node scripts/dev-local.mjs
```

Windows: ggf. `npm.cmd ci`. Startet temporäres PostgreSQL und Vite mit Hot Reload. `Ctrl+C` beendet beide Server und verwirft die Testdatenbank. Nur UI: `npm run dev:mock`; mit synthetischer Verwaltungsansicht `npm run dev:mock -- --admin`.

### Tests und Mitwirkung

```bash
cd frontend
npm test
npm run build
cd ../backend
bash mvnw verify
cd ..
python3 scripts/check-docs.py
```

Backend-Tests benötigen Docker für PostgreSQL. [Einrichtung und Build](docs/implementation.md) · [Testpyramide](docs/testing.md) · [GitHub-Ablauf](docs/team/github-workflow.md) · [Entwickler-Wegweiser](docs/team/agent-workflow.md). Änderungen über Issue, Branch, PR und CI. Erst nach Freigabe zusammenführen und ausliefern.

## Installation und Betrieb

### Privat selbst hosten

```bash
git clone https://github.com/NeloBorcram/Jausi.git
cd Jausi
cp .env.example .env
```

Vor dem Start ein langes zufälliges `JAUSI_DB_PASSWORD` in `.env` setzen; Datei geheim halten. Windows: `Copy-Item .env.example .env`. Danach:

```bash
docker compose -f compose.selfhost.yml up -d --build --wait
```

 [localhost:8080](http://localhost:8080) öffnen und registrieren. Ohne Keycloak, Hosting-Secrets und Demo-Konto. Standardmäßig lokal erreichbar. Lokaler Bootstrap-Owner ist [geplant (#579)](https://github.com/NeloBorcram/Jausi/issues/579). [Updates, HTTPS und Grenzen](docs/team/selbsthosting.md).

### Jausi.at auf dem VPS

Netcup, Caddy, getrennte App- und Identity-Datenbanken je Umgebung. [VPS](docs/team/netcup-vps.md) · [Staging/Promotion](docs/team/staging-release.md) · [Produktionsbereitschaft](docs/team/production-readiness.md). Keine Testdaten in Produktion. Kein automatischer Produktionsrollout durch Merge.

## Projektstand und Dokumentation

| Thema | Einstieg |
| --- | --- |
| Anforderungen und Kurs-MVP | [Stories](docs/requirements.md) · [MVP](docs/mvp.md) · [Personas](docs/personas.md) |
| Entwicklung | [Architektur](docs/architecture.md) · [Hosting und Kosten](docs/hosting.md) · [Implementierung](docs/implementation.md) · [Systemmodell](docs/team/systemmodell.md) |
| Qualität | [Tests](docs/testing.md) · [Code-Review](docs/ai-code-review.md) · [Evaluation](docs/evaluation.md) |
| Status | [Release- und Abnahmestand](docs/team/projektstatus.md) · [Story-/Epic-Übersicht](docs/team/backlog-review.md) |
| Kurs und Zusammenarbeit | [Kursvorgaben](docs/team/kursvorgaben.md) · [Teamfragen](docs/team/teamfragen.md) · [AI-Einsatz](docs/ai-usage.md) |

Team: Manuela, Alex, Manuel und Roger.
