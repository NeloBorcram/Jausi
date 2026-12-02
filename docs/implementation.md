# Implementierung

> **Kurzfassung:** Spring Boot und Vue, ausgeliefert als ein JAR. Persistenz, Matching und Frontend-Gerüst stehen; die Must-Stories folgen. Grundlage sind [architecture.md](architecture.md) und der API-Vertrag.

## Einrichtung für das Team

Einmalig installieren: Git, ein JDK (empfohlen Java 21 LTS; `java -version` prüfen) und den Node-Version-Manager. npm kommt mit Node, Maven über den Wrapper. Docker braucht man für Backend-Tests und die lokale Datenbank.

### Windows / PowerShell

[nvm-windows installieren](https://github.com/nvm-windows/nvm/releases), danach das Terminal neu öffnen. Kein zweiter Manager neben einem vorhandenen nvm. Bei direkter Node-Installation die Migrationshinweise des Installers beachten (PATH-Konflikte). Die Symlink-Umschaltung kann Administratorrechte brauchen.

Im geklonten Repository:

```powershell
$nodeVersion = (Get-Content .nvmrc -Raw).Trim()
nvm install $nodeVersion
nvm use $nodeVersion
node --version
npm.cmd --version
java -version
powershell.exe -NoProfile -ExecutionPolicy Bypass -File .\scripts\build.ps1
java -jar .\backend\target\jausi-0.0.1-SNAPSHOT.jar
```

nvm-windows liest `.nvmrc` nicht immer selbst, daher die explizite Version. `npm.cmd` umgeht die Blockade des unsignierten `npm.ps1`. Die Ausnahme für `build.ps1` gilt nur für diesen Prozess.

### macOS / Linux

[nvm-sh installieren](https://github.com/nvm-sh/nvm#installing-and-updating), dann ein neues Terminal öffnen.

```bash
# Im Repository-Verzeichnis:
nvm install
nvm use
node --version
npm --version
java -version
bash scripts/build.sh
java -jar backend/target/jausi-0.0.1-SNAPSHOT.jar
```

### Build und laufende Entwicklung

Nach dem Start [localhost:8080](http://localhost:8080) öffnen; `Ctrl+C` beendet den Server. Der Gesamtbuild führt `npm ci` aus, prüft Formatierung, Frontend-Tests und TypeScript und verpackt Vue mit dem getesteten Backend in ein JAR. Der erste Build braucht Internet. `npm install` nur bei bewusst geänderten Abhängigkeiten, dann mit Lockdatei.

Für schnelle Frontend-Arbeit zwei Terminals nutzen:

- Backend: `cd backend`, dann Windows `./mvnw.cmd spring-boot:run`, macOS/Linux `bash mvnw spring-boot:run`.
- Frontend: im Repo `nvm use` (Windows mit Version wie oben), dann `cd frontend`, `npm ci` und `npm run dev` (Windows `npm.cmd`). Vite leitet API-Anfragen an Port 8080 weiter und lädt die Oberfläche automatisch neu.

| Problem | Lösung |
| --- | --- |
| Falsche Node-Version | `nvm list`, `nvm use`, unter Windows `where.exe node`/`where.exe npm`; Terminal neu öffnen |
| Java-Fehler | `JAVA_HOME` auf ein JDK setzen |
| Port 8080 belegt | alten Server beenden oder `--server.port=8081` an den JAR-Start hängen (dann auch den Vite-Proxy anpassen) |

CI nutzt `.nvmrc`; `.node-version` enthält denselben Wert. Versionsupdates mit `frontend/package.json`, Lockdatei und beiden Dateien prüfen. CI verwendet JDK 21.

### Frontend mit Mock-Server

Ohne Backend: in `frontend/` `npm run dev:mock` starten (Windows `npm.cmd`). Prism liefert Testdaten aus `api/openapi.yaml` auf Port 4010, Vite leitet `/api` dorthin. `Ctrl+C` beendet beide.

Texte der Oberfläche stehen in `frontend/src/i18n/locales/`, Deutsch in `de.json`. Eine neue Sprache ist eine neue Datei; ein Test prüft, dass jeder verwendete Schlüssel und jeder Fehlercode der API eine deutsche Übersetzung hat.

## Struktur und Abhängigkeiten

| Teil | Inhalt |
| --- | --- |
| `frontend/` | Vue 3.5.46, TypeScript 5.9.3, Vite, vue-router, vue-i18n; Typen aus dem API-Vertrag mit openapi-typescript, Mock mit Prism. TypeScript 7 war mit vue-tsc nicht kompatibel. |
| `backend/` | Java-21-Ziel, Spring Boot 4.2.0, Starter: MVC, Security (Sitzung, CSRF), Actuator (nur Health), Validation; Data JPA, Flyway, Session JDBC mit PostgreSQL; Testcontainers. |
| Prüfwerkzeuge | Prettier; Vitest und Spring-Test-Starter prüfen Erreichbarkeit und sichere Standardgrenzen. Tests entstehen vor dem Code. |
| `compose.yml` | PostgreSQL-Container für die Entwicklung (`dev`). Vor `docker compose --profile database up -d` ein lokales `POSTGRES_PASSWORD` setzen. |

Das JAR braucht PostgreSQL (Verbindung über `SPRING_DATASOURCE_*`); es gibt keine Demo-Anmeldung.

CSRF nach SPA-Muster von Spring Security; das Konto liefert `CurrentAccount`.

## Datenbank

- Lokal `POSTGRES_PASSWORD` setzen, `docker compose --profile database up -d`, dann das Backend mit `-Dspring-boot.run.profiles=dev` starten.
- Die Testdaten aus `data/test/` lädt das Backend nur mit `dev`.
- Flyway legt Schema und Zutatenkatalog an; `scripts/generate-ingredient-catalog.py` erzeugt die Katalog-Migration aus `data/seed/ingredients.csv`.
- Backend-Tests starten PostgreSQL per Testcontainers und brauchen ein laufendes Docker.

## Azure und Releases

- **Infrastruktur** in Germany West Central: `infra/app/bootstrap.bicep` legt die Ressourcengruppe an. `main.bicep` beschreibt einen gemeinsamen F1-Plan (kostenlos, Standard) oder B1-Plan (optional), Staging- und Produktions-App und je eine OIDC-Identität.
- **Kosten:** Preisabfrage am 23.11.2026: 0,01802 USD/Stunde für den gemeinsamen Plan, etwa 13,15 USD bei 730 Stunden, ohne weitere Dienste. Keine kostenpflichtige Datenbank. Budget und Wahl: T6/T7 in [teamfragen.md](team/teamfragen.md).

```powershell
az deployment sub what-if --location germanywestcentral --template-file infra/app/bootstrap.bicep
az deployment sub create --location germanywestcentral --template-file infra/app/bootstrap.bicep
```

**Ablauf:** Den ersten Build einmalig manuell als JAR auf die Azure-Dummy-App laden. Danach prüft `App CI` Pull Requests und baut Artefakte. `Azure app release` verteilt nur erfolgreiche Push-Builds von `main`: dasselbe JAR nach Staging, Health-Prüfung, geschützte Freigabe, Produktion. Eine Release-Sperre verhindert Überlappungen; kein Slot-Tausch.

**Vor Aktivierung:**

1. GitHub-Umgebungen `staging` und `production` auf `main` beschränken und Produktionsreviewer setzen.
2. Die Variablen `AZURE_CLIENT_ID`, `AZURE_TENANT_ID`, `AZURE_SUBSCRIPTION_ID`, `AZURE_RESOURCE_GROUP`, `AZURE_APP_NAME` und `APP_URL` aus den Bicep-Ausgaben setzen. Secrets braucht OIDC nicht.
3. Erst dann die Repository-Variable `APP_RELEASE_ENABLED=true` setzen.

Schritte 1 und 2 erledigt nach dem Hosting-Deployment `scripts/configure-release.ps1 -DeploymentName <Name-des-Ressourcengruppen-Deployments> -ReviewerIds <numerische-GitHub-ID>` (braucht Repository-Adminrechte).

**Rollback:** ein geprüftes JAR aus den CI-Artefakten erneut deployen; Nutzerdaten bleiben unverändert. `jausi.at` bleibt bis zu einem DNS-/TLS-Plan bei GitHub Pages.

## Prüfung

- Backend: 48 Tests erfolgreich, alle gegen PostgreSQL per Testcontainers.
- Frontend: 52 Tests (Matching, API-Client, Router, Sprachdateien, Health), TypeScript-Prüfung und Produktionsbuild erfolgreich.
- Lokaler JAR-Smoke-Test: Vue-Seite, Maskottchen und Healthcheck erfolgreich, ohne Fachfunktion.
- Azure: B1 in Germany West Central hat Quote 0; auch F1 hat in allen fünf erlaubten Regionen keine Quote. Es existieren nur `rg-jausi-app` und zwei Managed Identities.

Nächster Schritt: Quotenerhöhung oder anderes Abonnement (T7). F1 kann keine eigene Domain und schläft ein.
