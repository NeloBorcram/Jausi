<p align="center">
  <img src="docs/assets/maskottchen/logo-moehrchen.png" alt="Jausi-Logo: Möhrchen mit zwei Einkaufstaschen" width="220">
</p>

<h1 align="center">Jausi</h1>

<p align="center">
  <strong>Rezepte mit dem, was du daheim hast.</strong>
</p>

> [!NOTE]
> **Auf einen Blick**
> - **Was:** App, die einen persönlichen Lebensmittelvorrat mit einem Rezeptarchiv verbindet und zeigt, welche Gerichte mit vorhandenen Zutaten möglich sind.
> - **Für wen:** Menschen, die mit dem kochen wollen, was daheim ist, allen voran Studierende.
> - **Wo:** im Smartphone-Browser, mit Konto auf jedem Gerät; eine eigene App kommt später.
> - **Stand:** siehe [Projektstand](#projektstand).

## Problem

Menschen, die unkompliziert kochen möchten, allen voran Studierende, verlieren leicht den Überblick über ihre Lebensmittel. Jausi beantwortet die Frage **„Was kann ich heute mit meinem Vorrat kochen?“** und hilft, Zutaten zu nutzen und Einkäufe zu vermeiden.

**Warum das relevant ist:**

- In österreichischen Haushalten werden pro Person und Jahr rund **69 kg Lebensmittel** weggeworfen, davon etwa **37 kg vermeidbar** ([BMLUK, Daten 2024](https://www.bmluk.gv.at/themen/abfall-und-kreislaufwirtschaft/abfallvermeidung/lebensmittel/oesterreich/haushalte.html)).
- In einer Umfrage der Verbraucherzentrale NRW wünschte sich rund **ein Drittel** der Befragten Rezepte zur Resteverwertung ([Verbraucherzentrale NRW](https://www.verbraucherzentrale.nrw/pressemitteilungen/neue-umfrage-fortschritte-bei-vermeidung-von-lebensmittelabfaellen-111819)).
- Laut einer Studie der ZHAW verschwenden **jüngere Menschen** mehr Lebensmittel als ältere ([ZHAW](https://www.zhaw.ch/de/medien/medienmitteilungen/detailansicht-medienmitteilung/event-news/frauen-ernaehren-sich-nachhaltiger-aeltere-verschwenden-weniger-nahrungsmittel/)).

Zu Studierenden liegt keine Erhebung vor.

## Zielgruppe

Alle Nutzer wollen drei Dinge wissen: **Was habe ich da? Was kann ich damit kochen? Was muss ich nachkaufen?** Drei fiktive [Personas](docs/personas.md) zeigen unterschiedliche Motivationen:

| Persona | Motivation |
| --- | --- |
| 🎓 **Lena, 22, Studentin** (primär) | will schnell entscheiden, was es heute gibt, und nur das Nötigste kaufen |
| 🌱 **Andrea, 38, berufstätig** | will vorhandene Lebensmittel aufbrauchen statt sie wegzuwerfen |
| 🍳 **Jonas, 19, Lehrling** | kocht erst seit Kurzem und will sein kleines Repertoire nutzen |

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

Zutaten kommen aus einem vom Team gepflegten Katalog; eigene Zutaten folgen später. Das Matching prüft nur, **ob** eine Zutat vorhanden ist, nicht die Menge.

## Funktionsumfang (MVP)

Der MVP umfasst Konto, Vorrat, Rezeptarchiv und Matching mit fehlenden Zutaten. Er läuft im Smartphone-Browser, ist offline lesbar und speichert Daten DSGVO-konform auf einem EU-Server. Mengenvergleich, eigene Zutaten, Einkaufsliste und eine eigene App kommen später. AI unterstützt die Projektarbeit; eine AI-Funktion in der App ist nicht vorgesehen. Details: [MVP-Scope](docs/mvp.md).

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
| Phase 3: Implementierung, Einrichtung, Azure | [implementation.md](docs/implementation.md) |
| Phase 4: Tests, Review | [testing.md](docs/testing.md), [ai-code-review.md](docs/ai-code-review.md) |

Ergänzend: [Personas](docs/personas.md), [Branding](docs/branding.md), [Datenschutzerklärung und Impressum](frontend/src/legal/). Team-interne Dokumente: [docs/team/](docs/team/). Backlog: [Issues](https://github.com/NeloBorcram/Jausi/issues).

## Team

Manuela, Alex, Manuel und Roger.

In der Projektdokumentation verwenden wir ausschließlich Vornamen. Das Team verantwortet die Anforderungen; AI liefert Vorschläge.

## Mit Docker starten

Nötig ist nur Docker. Der erste Start baut die App (einige Minuten).

```bash
docker compose up
```

Dann [localhost:8080](http://localhost:8080) öffnen. Mit Demo-Konto (erfundene Daten):

```bash
docker compose --profile demo up
```

Anmeldung `demo@jausi.invalid`, Passwort `demo-passwort-2026` (nur lokal). Stop: `docker compose down`.

## Lokal starten

Nötig: Java 21, Node 24, Docker (auch beim Bauen); `POSTGRES_PASSWORD` frei wählen.
Node am einfachsten mit [nvm](https://github.com/nvm-sh/nvm#installing-and-updating) oder [nvm-windows](https://github.com/nvm-windows/nvm/releases); mit vorhandenem Node 24 entfallen die `nvm`-Zeilen.

Windows (PowerShell, mit nvm-windows):

```powershell
$nodeVersion = (Get-Content .nvmrc -Raw).Trim()
nvm install $nodeVersion
nvm use $nodeVersion
$env:POSTGRES_PASSWORD = '<selbst gewählt>'
docker compose --profile database up -d
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build.ps1
$env:SPRING_PROFILES_ACTIVE = 'dev'
java -jar .\backend\target\jausi-0.0.1-SNAPSHOT.jar
```

macOS/Linux (bash):

```bash
nvm install
nvm use
export POSTGRES_PASSWORD='<selbst gewählt>'
docker compose --profile database up -d
bash scripts/build.sh
export SPRING_PROFILES_ACTIVE=dev
java -jar backend/target/jausi-0.0.1-SNAPSHOT.jar
```

`dev` legt Testrezepte in einem nicht anmeldbaren Konto an; ein eigenes Konto anlegen. Der Build dauert einige Minuten. Dann [localhost:8080](http://localhost:8080) öffnen. Stop: `Ctrl+C`, `docker compose --profile database down`. [Einrichtung](docs/implementation.md#einrichtung-für-das-team).

## Projektstand

Stand je Phase und Abgaben: [kursvorgaben.md](docs/team/kursvorgaben.md). Teamentscheidungen: [teamfragen.md](docs/team/teamfragen.md).
