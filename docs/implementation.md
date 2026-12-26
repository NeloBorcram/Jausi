# Implementierung

> **Kurzfassung:** Spring Boot und Vue, ausgeliefert als ein JAR. Einrichtung, Aufbau, Datenbank, Releases. Grundlage sind [architecture.md](architecture.md) und der API-Vertrag; Stand in [kursvorgaben.md](team/kursvorgaben.md).

## Einrichtung für das Team

Git, Java 21, Node-Version-Manager, Docker installieren. npm und Maven über Node bzw. Wrapper. [Privates Docker-Hosting](team/selbsthosting.md).

### Schnelle lokale Entwicklung

`node scripts/dev-local.mjs` in `frontend/` nach `npm ci`: temporäres PostgreSQL mit Zufallspasswort, Backend und Vite an 127.0.0.1. Die URL steht im Terminal. Demo-Konto wie im [README](../README.md#mit-docker-starten), ohne Identity. `Ctrl+C` verwirft die Datenbank. Backend-Änderungen brauchen einen Neustart. Kein Prüflauf: vollständigen Build vor dem PR ausführen.

### Windows / PowerShell

[nvm-windows](https://github.com/nvm-windows/nvm/releases) installieren; Terminal neu öffnen. Für Versionswechsel ggf. Administratorrechte.

```powershell
$nodeVersion = (Get-Content .nvmrc -Raw).Trim()
nvm install $nodeVersion
nvm use $nodeVersion
$env:POSTGRES_PASSWORD = '<selbst gewählt>'
docker compose --profile database up -d postgres
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build.ps1
$env:SPRING_PROFILES_ACTIVE = 'dev'
java -jar ".\backend\target\jausi-$((Get-Content VERSION -Raw).Trim()).jar"
```

Ohne Testdaten `SPRING_PROFILES_ACTIVE` weglassen und `SPRING_DATASOURCE_URL` (`jdbc:postgresql://localhost:5432/jausi`), `_USERNAME` (`jausi`) und `_PASSWORD` setzen.

`npm.cmd` umgeht das unsignierte `npm.ps1`; die Ausnahme gilt pro Build-Prozess.

### macOS / Linux

[nvm-sh installieren](https://github.com/nvm-sh/nvm#installing-and-updating), dann ein neues Terminal öffnen.

```bash
# Im Repository-Verzeichnis:
nvm install
nvm use
export POSTGRES_PASSWORD='<selbst gewählt>'
docker compose --profile database up -d postgres
bash scripts/build.sh
export SPRING_PROFILES_ACTIVE=dev
java -jar "backend/target/jausi-$(cat VERSION).jar"
```

### Build und laufende Entwicklung

[localhost:8080](http://localhost:8080); `/actuator/health` meldet `UP`. Stop: `Ctrl+C`, `docker compose --profile database down` (`-v` löscht Daten). Der Build prüft Format, Lint, Tests und Abdeckung, verpackt Vue ins JAR.

Direkter Backend-Start: `cd backend`, `./mvnw.cmd spring-boot:run` (Windows) oder `bash mvnw spring-boot:run`. Separat `npm run dev` in `frontend/` startet Vite mit API-Proxy zu Port 8080.

| Problem | Lösung |
| --- | --- |
| Falsche Node-Version | `nvm list`, `nvm use`, unter Windows `where.exe node`/`where.exe npm`; Terminal neu öffnen |
| Java-Fehler | `JAVA_HOME` auf ein JDK setzen |
| Windows: Start bricht mit „Unable to establish loopback connection“ ab | Ordner `C:\tmp\jdk-uds` anlegen und `$env:JAVA_TOOL_OPTIONS = '-Djdk.net.unixdomain.tmpdir=C:\tmp\jdk-uds'` setzen |
| Datenbank lehnt das Passwort ab | Das Volume behält das erste Passwort; bestehendes Passwort verwenden. `down -v` nur für entbehrliche Testdaten |
| Port 8080 belegt | alten Server beenden oder `--server.port=8081` an den JAR-Start hängen |
| Port 5432 belegt (`up` scheitert) | anderen PostgreSQL beenden |

### Frontend mit Mock-Server

`npm run dev:mock` in `frontend/`: zustandsloser Node-Mock aus API-Vertrag (Loopback: 4010), Vite (5173), keine Authentifizierung/Eingabevalidierung. `npm run dev:mock -- --admin`: synthetische Admin-Leseansicht unter `/admin` aus `data/test/local-admin.json`. Schreibanfragen gesperrt; keine echten Rechte. `Ctrl+C` beendet beide.

## Struktur und Abhängigkeiten

| Teil | Inhalt |
| --- | --- |
| `frontend/` | Vue 3.5.48, TypeScript 5.9.3, Vite, vue-router, vue-i18n; Typen aus dem API-Vertrag mit openapi-typescript, lokaler Vertragsmock (yaml). |
| `backend/` | Java-21-Ziel, Spring Boot 4.2.1, Starter: MVC, Security (Sitzung, CSRF), Actuator (nur Health), Validation; Data JPA, Flyway, Session JDBC mit PostgreSQL; Testcontainers. |
| Prüfwerkzeuge | Prettier, ESLint, Spotless, Vitest, JUnit mit JaCoCo, Playwright mit axe-core ([testing.md](testing.md)). |
| `compose.yml` | Entwicklungsdatenbank (`postgres`) und Start mit Docker (`db`, `app`); optional Demo. |
| `compose.selfhost.yml` | [Private Installation](team/selbsthosting.md), ohne Identity. |

## Datenbank

- PostgreSQL: `dev` nutzt Compose, sonst `SPRING_DATASOURCE_*`.
- `dev` lädt `data/test/` einmalig (gesperrtes Konto), `demo` ein anmeldbares Beispielkonto. Beide verweigern Identity, Azure und sichere Sitzungscookies.
- Flyway-Migrationen für den Katalog erzeugt `scripts/generate-ingredient-catalog.py` aus `data/seed/ingredients.csv`. Neue Zutaten: neuer ID-Bereich, neue Migration.
- Migrationen versionieren wir per Zeitstempel (`V202612131000__name`); kleinere Versionen scheitern.
- Backend-Tests starten PostgreSQL per Testcontainers und brauchen ein laufendes Docker.
- Quelle der Sitzungstabellen in `V1__schema.sql` (Migration wegen Prüfsumme unverändert): [Spring Session](https://github.com/spring-projects/spring-session/blob/main/spring-session-jdbc/src/main/resources/org/springframework/session/jdbc/schema-postgresql.sql).

## Funktionen über den MVP-Umfang hinaus

Umgesetzt, aber nicht im [MVP](mvp.md):

- Portionen und Zubereitungszeit am Rezept.
- Rückgängig nach dem Entfernen aus dem Vorrat.
- Suche im Archiv (US-07), Abfrage bei ungespeicherten Änderungen (US-32).

Avatar im MVP; optionale Kochvorlieben nach [ADR-0019](adr/0019-freiwillige-profilvorlieben.md). Katalog, Varianten und Zielgruppen separat freigeben ([Staging](team/staging-experience.md)).

## Azure und Releases

Betrieb: [netcup](team/netcup-vps.md). [App-Version](adr/0029-app-versionierung.md). Azure nur vorbereitet.

- **Infrastruktur** in Germany West Central: `infra/app/bootstrap.bicep` legt die Ressourcengruppe an. `main.bicep` beschreibt einen gemeinsamen F1-Plan (kostenlos, Standard) oder B1-Plan (optional), Staging- und Produktions-App und je eine OIDC-Identität.
- **Kosten:** Preisabfrage am 23.11.2026: 0,01802 USD/Stunde für den gemeinsamen Plan, etwa 13,15 USD bei 730 Stunden, ohne weitere Dienste. Budget und Wahl: T6/T7 in [teamfragen.md](team/teamfragen.md).

```powershell
az deployment sub what-if --location germanywestcentral --template-file infra/app/bootstrap.bicep
az deployment sub create --location germanywestcentral --template-file infra/app/bootstrap.bicep
```

**Ablauf:** Azure hat keinen aktiven Release-Workflow. Bei einem beschlossenen Hostingwechsel muss die Auslieferung separat geprüft und neu eingerichtet werden. Für netcup gilt der [Release-Test](team/github-workflow.md#release-test).

**Vor Aktivierung:**

1. GitHub-Umgebungen `staging` und `production` auf `main` beschränken und Produktionsreviewer setzen.
2. Die Variablen `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_RESOURCE_GROUP`, `AZURE_APP_NAME` und `APP_URL` aus den Bicep-Ausgaben setzen. Secrets braucht OIDC nicht.
3. Nur bei einem beschlossenen Wechsel Azure-Deployment mit geprüftem Artefakt, Health-Prüfung und eigener Produktionsfreigabe einrichten.

Schritte 1 und 2 erledigt nach dem Hosting-Deployment `scripts/configure-release.ps1 -DeploymentName <Name-des-Ressourcengruppen-Deployments> -ReviewerIds <numerische-GitHub-ID>` (braucht Repository-Adminrechte).

**Vor Veröffentlichung:** Rechtstexte (deutsch, englisch) zwingend von Rechtsexpertin oder -experten freigeben lassen.

**Rollback im aktuellen Betrieb:** siehe [Staging und Promotion](team/staging-release.md). Projektwebseite und App-Betrieb bleiben getrennt.

**Stand in Azure:** B1 in Germany West Central hat Quote 0; auch F1 hat in allen fünf erlaubten Regionen keine Quote. Es existieren nur `rg-jausi-app` und zwei Managed Identities.
