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
> - **Stand:** siehe [Projektstand](#projektstand).

## Problem

Jausi beantwortet **„Was kann ich heute mit meinem Vorrat kochen?“** und hilft, Lebensmittel zu nutzen und Einkäufe zu vermeiden.

**Warum das relevant ist:**

- In österreichischen Haushalten werden pro Person und Jahr rund **69 kg Lebensmittel** weggeworfen, davon etwa **37 kg vermeidbar** ([BMLUK, Daten 2024](https://www.bmluk.gv.at/themen/abfall-und-kreislaufwirtschaft/abfallvermeidung/lebensmittel/oesterreich/haushalte.html)).
- In einer Umfrage der Verbraucherzentrale NRW wünschte sich rund **ein Drittel** der Befragten Rezepte zur Resteverwertung ([Verbraucherzentrale NRW](https://www.verbraucherzentrale.nrw/pressemitteilungen/neue-umfrage-fortschritte-bei-vermeidung-von-lebensmittelabfaellen-111819)).
- Laut einer Studie der ZHAW verschwenden **jüngere Menschen** mehr Lebensmittel als ältere ([ZHAW](https://www.zhaw.ch/de/medien/medienmitteilungen/detailansicht-medienmitteilung/event-news/frauen-ernaehren-sich-nachhaltiger-aeltere-verschwenden-weniger-nahrungsmittel/)).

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

Der Zutatenkatalog wird vom Team gepflegt. Das Matching prüft nur das Vorhandensein, nicht die Menge.

## Funktionsumfang (MVP)

Der MVP umfasst Konto, Vorrat, Rezeptarchiv und Matching mit fehlenden Zutaten. Er läuft im Smartphone-Browser, ist offline lesbar und speichert Daten in der EU. Die Abnahme für echte Nutzerdaten steht noch aus. Mengenvergleich, eigene Zutaten, Einkaufsliste und eigene App kommen später; keine AI-Funktion in der App. Details: [MVP-Scope](docs/mvp.md).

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

Ergänzend: [Personas](docs/personas.md), [Branding](docs/branding.md), [Datenschutzerklärung und Impressum](frontend/src/legal/). Team-interne Dokumente: [docs/team/](docs/team/). Backlog: [Issues](https://github.com/NeloBorcram/Jausi/issues).

## Team

Manuela, Alex, Manuel und Roger.

## Mit Docker starten

Nötig ist Docker.

```bash
docker compose up
```

Dann [localhost:8080](http://localhost:8080) öffnen. Mit Demo-Konto (erfundene Daten):

```bash
docker compose --profile demo up
```

Demo-Login: `demo@jausi.invalid`, `demo-passwort-2026` (nur lokal). Stop: `docker compose down` (`--profile demo` räumt auch den Demo-Dienst auf, `-v` setzt Daten zurück). Port 8080 belegt? In `compose.yml` bei `app` `127.0.0.1:8080:8080` in `127.0.0.1:8081:8080` ändern (erste Zahl: Rechner-Port), dann localhost:8081 öffnen.

## Lokal starten

Nötig: Java 21, Node 24, Docker (auch beim Bauen); `POSTGRES_PASSWORD` frei wählen.
Node per [nvm](https://github.com/nvm-sh/nvm#installing-and-updating) oder [nvm-windows](https://github.com/nvm-windows/nvm/releases); mit Node 24 entfallen die `nvm`-Zeilen.

Windows (PowerShell, mit nvm-windows):

```powershell
$nodeVersion = (Get-Content .nvmrc -Raw).Trim()
nvm install $nodeVersion
nvm use $nodeVersion
$env:POSTGRES_PASSWORD = '<selbst gewählt>'
docker compose --profile database up -d postgres
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build.ps1
$env:SPRING_PROFILES_ACTIVE = 'dev'
java -jar .\backend\target\jausi-0.0.1-SNAPSHOT.jar
```

macOS/Linux (bash):

```bash
nvm install
nvm use
export POSTGRES_PASSWORD='<selbst gewählt>'
docker compose --profile database up -d postgres
bash scripts/build.sh
export SPRING_PROFILES_ACTIVE=dev
java -jar backend/target/jausi-0.0.1-SNAPSHOT.jar
```

`dev` legt Testrezepte in einem nicht anmeldbaren Konto an; ein eigenes Konto anlegen. Dann [localhost:8080](http://localhost:8080) öffnen. Stop: `Ctrl+C`, `docker compose --profile database down`. [Einrichtung](docs/implementation.md#einrichtung-für-das-team).

## Projektstand

Phasen und Abgaben: [kursvorgaben.md](docs/team/kursvorgaben.md). Teamentscheidungen: [teamfragen.md](docs/team/teamfragen.md).

- Auslieferung: [Staging und Release-Promotion](docs/team/staging-release.md).
- Weiterentwicklung: [Identität und Zugriff](https://github.com/NeloBorcram/Jausi/issues/320), [Administration](https://github.com/NeloBorcram/Jausi/issues/368), [Beispielrezepte](https://github.com/NeloBorcram/Jausi/issues/293).
