# Architektur

**Kurzfassung:** Jausi ist eine Client-Server-Web-App mit Konten (V3). Ein Programm liefert Oberfläche und API aus, dazu kommt eine Datenbank. Das Matching rechnet in der Web-App; eine lokale Kopie hält Vorrat und Rezepte offline lesbar. Technik: Spring Boot, Vue/TypeScript, PostgreSQL, Spring Security. Mit AI erarbeitet; Details in [Datenmodell](datenmodell.md), [API-Design](api.md), [Hosting](hosting.md) und den [ADRs](adr/README.md).

**Begründung:** Mehrere Geräte greifen mit geringem Umbau auf dieselben Daten zu. Ohne Verbindung bleiben Vorrat und Rezepte lesbar; ändern lässt sich nur online. ([ADR-0002](adr/0002-architekturstil-client-server.md), [ADR-0003](adr/0003-technologie-stack.md), [ADR-0005](adr/0005-offline-lesen-und-matching-im-client.md))

Aktuelle Diagramme: [Systemmodell](team/systemmodell.md).

## Leitlinie: bewusst einfach

- **Ein Programm** (modularer Monolith) mit Modulen für Konto, Zutatenkatalog, Vorrat, Rezepte, Einkauf, Audit und Funktionsfreigaben.
- **Eine App-Datenbank**, ein Repository, ein App-Deployment. Identity separat ([ADR-0009](adr/0009-keycloak-identitaet.md)).
- **Anmeldung über die Bausteine des Frameworks**, nicht selbst gebaut.
- **Matching als reine Logik** in der Web-App, ohne Oberfläche, Netz oder Speicher: testbar und offline (NFR-05).
- **Entwicklung zuerst lokal**, Hosting parallel.
- **Keine zusätzlichen Dienste** (Queues, Caches, Microservices) ohne Anforderung.

## Komponenten und Verantwortlichkeiten

```mermaid
flowchart LR
    U(["👤 Nutzer<br/>Smartphone-Browser"])
    subgraph Jausi["Jausi · ein Deployment"]
        subgraph W["📱 Web-App im Browser"]
            direction TB
            O["Oberfläche"]
            M["🍳 Matching<br/>reine Logik"]
            L[("💾 Lokale Kopie<br/>Vorrat · Rezepte")]
            O --> M
            O -- "liest offline" --> L
        end
        subgraph API["⚙️ Backend-API · modularer Monolith"]
            direction TB
            K["🔐 Konto"]
            V["🧺 Vorrat"]
            R["📖 Rezepte"]
            Z["🥕 Zutatenkatalog"]
            S["Einkaufsplanung (Beta)"]
            F["Audit und Funktionsfreigabe"]
            S --> V
            V -- "liest" --> Z
            R -- "liest" --> Z
        end
        DB[("🗄️ Datenbank<br/>eigener Container, EU")]
    end
    E["✉️ SMTP-Relay<br/>optionale Beta-Mail"]
    I["Keycloak · getrennte Identity-DB"]
    K --> I
    U --> W
    W -- "HTTPS · JSON<br/>Cookie" --> API
    API -- "liest, schreibt" --> DB
    API -. "optional außerhalb des MVP" .-> E
    classDef optional stroke-dasharray: 5 5
    class E optional
```

Containersicht nach C4. **Modulregel:** Jedes Modul schreibt nur seine eigenen Tabellen; den Zutatenkatalog dürfen alle lesen. Einzige Ausnahme ist die Kaskade beim Löschen eines Kontos ([datenmodell.md](datenmodell.md#entitäten)). Prüfung: `ArchitectureRulesTest`. Endpunkte je Modul: [api.md](api.md).

| Baustein | Verantwortung | Daten | Bezug |
| --- | --- | --- | --- |
| **Web-App** | Mobile Oberfläche; Hinweise, Sicherheitsabfragen, Offline-Hinweis; Datenschutzerklärung, Impressum; Service Worker | lokale Kopie von Vorrat und Rezepten, gelöscht beim Abmelden | NFR-01, NFR-04, NFR-09, NFR-10, US-30/FR-21, US-31/FR-22, US-32 |
| **Konto** | Registrieren, an- und abmelden, Konto löschen; liefert jeder Anfrage das angemeldete Konto | Konto (E-Mail-Adresse, Passwort-Hash), Sitzung | US-23, US-24, US-26, FR-16; später US-25, FR-17 |
| **Zutatenkatalog** | Katalog, Vorschläge beim Tippen | Zutat, für alle gleich, vom Team gepflegt | US-13, FR-01; später US-14, US-15, US-17, US-18 |
| **Vorrat** | Zutaten hinzufügen, anzeigen, entfernen; jede höchstens einmal | Vorratseintrag je Konto und Zutat | US-01–03, FR-02 |
| **Rezepte** | Rezepte verwalten; Regeln für gültige Rezepte | Rezept, Rezeptzutat mit Menge als Freitext, je Konto | US-04–06, US-07, US-19, FR-03; später US-11, US-16 |
| **Matching** (in der Web-App) | Fehlende Zutaten je Rezept, Anzahl, Filter „vollständig passend“; online und offline gleich | keine eigenen | US-08, US-09, FR-05, NFR-05; später US-10 |
| **Einkaufsplanung** | Listenzugriff, Artikel, Favoriten, Empfang | Liste und Artikel | [Beta](team/einkaufsplanung.md) |
| **Audit und Freigaben** | Zielgruppen und kontrollierte Verwaltung | Regeln, Audit, Mailversuche | [Systemmodell](team/systemmodell.md) |
| **Datenbank** | Daten speichern und sichern | alle oben genannten | FR-06, NFR-03, NFR-06 |

## Qualitätsanforderungen in der Architektur

| Baustein | Security (NFR-06) | Performance (NFR-02, NFR-07, NFR-08) | Maintainability (NFR-05) |
| --- | --- | --- | --- |
| **Konto** | Passwort-Hash über das Framework; Löschen nur mit Passwort; Anmeldesperre (ADR-0007) | – | eigenes Modul |
| **Backend-Module** | Konto nur aus der Sitzung ([api.md](api.md#grundregeln)) | – | Module nach den [Begriffen](requirements.md#begriffe); Backend prüft Regeln; Test aller kontobezogenen Endpunkte mit zweitem Konto |
| **Web-App** | keine fremden Skripte, kein Tracking; lokale Kopie nur des eigenen Kontos, gelöscht bei Abmeldung | Matching im Browser ohne Serveranfrage; Archiv mit einer Anfrage | Matching als reine Funktion mit Unit-Tests ([api.md](api.md#matching)) |
| **Zutatenkatalog** | – | klein; notfalls filtert die Web-App den einmal geladenen Katalog | – |
| **Hosting, System** | nur HTTPS, eine EU-Region, kein AI-Dienst im Datenfluss | Gratistarif schläft ein, erste Antwort zu langsam ([hosting.md](hosting.md)); Messung, falls Zeit bleibt | ein Repository, ein Deployment, Reviews ([github-workflow.md](team/github-workflow.md)) |

## Risiken und Schwachstellen (AI-Review)

AI hat die Architektur kritisch geprüft; Zuständigkeit nach Bereich ([T8](team/teamfragen.md#entschieden)).

| Risiko | Auswirkung | Gegenmaßnahme | Bereich |
| --- | --- | --- | --- |
| **Nur lesend offline**, auch im Supermarkt | Ohne Netz kein Ändern des Vorrats (AF-4) | Lokale Kopie zum Lesen; Offline-Hinweis, Eingabe bleibt im Formular (US-30, NFR-04) | Offline |
| **Lokale Kopie auf geteilten Geräten** oder vom Browser gelöscht | Andere lesen mit; iPhone löscht sie ohne Installation nach sieben Tagen | Löschen bei Abmeldung, neuer Anmeldung, Ablauf; höchstens 7 Tage; Restrisiko in ADR-0005 | Offline |
| **Zugriff auf fremde Konten** durch vergessene Konto-Prüfung | Fremde Daten offen; Verstoß gegen NFR-06 und DSGVO | Konto nur aus der Sitzung; Test mit zweitem Konto; Punkt im Review | Sicherheit |
| **Ein Server, eine Datenbank, ein Abonnement** | Ausfall trifft alle Konten; endet das Guthaben, steht Jausi | Sicherung, Wiederherstellen üben; zweite Person mit Zugriff | Hosting |
| **Infrastruktur-Aufwand** (Bicep, zwei Umgebungen, Freigabe) | Bindet Zeit für Must-Stories; Azure-Quote blockierte, daher netcup | Zuerst lokal entwickeln (T7, T9) | Infrastruktur |
| **Neuer Stack** | Lernen kostet Tage | Kleine Stories, Reviews zu zweit (ADR-0003) | Stack |
| **Zutatenkatalog zu klein** für den Referenzdatensatz | NFR-02/NFR-07 brauchen mindestens 200 Zutaten | Katalogumfang danach ausrichten | Katalog |
| **E-Mail-Adresse ungeprüft, kein Zurücksetzen im MVP** | Passwort vergessen heißt Konto verloren; fremde Adressen registrierbar | Für den Kurs hinnehmen; E-Mail-Dienst mit US-25 | E-Mail |
| **Modulgrenzen verwässern** unter Zeitdruck | NFR-05 nicht mehr erfüllbar | Matching mit Tests zuerst; Abhängigkeiten im Review prüfen | Modulgrenzen |

## Ebene 1 · Architekturstil

```mermaid
flowchart LR
    subgraph V1["V1 · Rein lokal"]
        direction TB
        A1["📱 Gerät<br/>Oberfläche · Logik<br/>Daten · Katalog"]
        S1["🌐 Webserver<br/>nur App-Dateien"]
        A1 -. "einmal laden" .- S1
    end
    subgraph V2["V2 · Local-first mit Backend"]
        direction TB
        A2["📱 Gerät<br/>Oberfläche · Logik<br/>Daten"]
        B2["⚙️ Backend-API<br/>Zutatenkatalog<br/>später Sicherung"]
        A2 -- "Katalog laden" --> B2
    end
    subgraph V3["✅ V3 · Client-Server"]
        direction TB
        A3["📱 Gerät<br/>Web-App<br/>nur Oberfläche"]
        B3["⚙️ Backend-API<br/>Logik · Matching<br/>Konten"]
        D3[("🗄️ Datenbank<br/>Vorrat · Rezepte<br/>Konten")]
        A3 <-- "jede Aktion" --> B3
        B3 --- D3
    end
    V1 ~~~ V2 ~~~ V3
    classDef chosen stroke:#43a047,stroke-width:3px
    class V3 chosen
```

Von links nach rechts wandern Logik und Daten auf den Server.

| Kriterium | V1 · Rein lokal | V2 · Local-first mit Backend | V3 · Client-Server |
| --- | --- | --- | --- |
| Idee | Alles auf dem Gerät | Daten auf dem Gerät; API für Katalog, später Sicherung | Daten auf dem Server |
| Daten auf mehreren Geräten | ❌ | ❌ erst mit Synchronisierung | ✅ |
| Ohne Internet | ✅ | ✅ | ⚠️ nur lesen (US-30); Einkaufsliste später (US-28) |
| Datenverlust bei Geräteverlust | ⚠️ ja | ⚠️ ja | ✅ nein; dafür Server sichern |
| Konten und personenbezogene Daten | keine | keine im MVP | nötig, DSGVO (NFR-06) |
| Matching testbar (NFR-05) | ✅ | ✅ | ✅ |
| Bauteile und Betrieb | 1, kein Betrieb | 2, kleines Backend | 3, Backend und Datenbank |
| API-Design für den Kurs | nur Modulschnittstellen | Katalog-API | vollständige API |
| Weg zur eigenen App mit Konten | großer Umbau | Synchronisierung nötig, aufwendig | gleiche API, kein Umbau |

Maßstab: [requirements.md](requirements.md), [mvp.md](mvp.md#entscheidungen-der-teamprüfung).

## Ebene 2 · Plattform

Zielgeräte: Android und iPhone.

| Option | Speicherung auf dem Gerät | Verteilung | Passt zum Team |
| --- | --- | --- | --- |
| **Web-App im Browser** ✅ MVP | nur die lokale Kopie; der Browser kann sie löschen | Link, kein Store | ✅ Web |
| **Web-App in App-Hülle** (z. B. Capacitor) | verlässlicher über ein natives Plugin | Store oder Testkanal; iPhone braucht ein kostenpflichtiges Apple-Konto | ✅ Web-Code weiterverwendbar |
| **Plattformübergreifende App** (z. B. React Native, Flutter) | native Datenbank | wie App-Hülle | React Native ja; Flutter: neue Sprache |

Beide App-Varianten nutzen nach dem MVP dieselbe Server-API.

## Kritische Bewertung der AI-Beiträge

Der erste AI-Entwurf verglich nur Plattformen und ließ eine Server-Variante weg. Er empfahl die PWA, bevor die Kenntnisse des Teams bekannt waren. Der Nutzer hat ihn zurückgewiesen. Daraus entstanden der gleichwertige Vergleich von V1 bis V3 und die Option App-Hülle. Der Nutzer wählte V3.

## Quellen

- [Ink & Switch: Local-first software](https://inkandswitch.com/local-first/)
- [RxDB: Grenzen von Local-first](https://rxdb.info/articles/local-first-future.html)
- [PowerSync: SQLite-Speicherung im Browser](https://powersync.com/blog/sqlite-persistence-on-the-web)
- [Vergleich React Native, Expo und Capacitor](https://www.pkgpulse.com/guides/react-native-vs-expo-vs-capacitor-cross-platform-mobile-2026)
- [Apple Developer Forums: Datenerhalt von Web-Apps unter iOS](https://developer.apple.com/forums/thread/710157)
