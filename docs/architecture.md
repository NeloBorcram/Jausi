# Architektur

> [!NOTE]
> **Phase 2, Stand 02.12.2026**, mit AI erarbeitet; Stand der ADRs in der [Übersicht](adr/README.md). Offline-Lesen und Matching in der Web-App seit [ADR-0005](adr/0005-offline-lesen-und-matching-im-client.md). Dazu gehören [Datenmodell](datenmodell.md), [API-Design](api.md), [Hosting](hosting.md) und die [ADRs](adr/README.md); Stand der Deliverables und offene Teamentscheidungen in [kursvorgaben.md](kursvorgaben.md#phase-2--architecture--design).

## Ergebnis auf einen Blick

Die Entscheidung fällt in drei Ebenen, jede engt die nächste ein:

| Ebene | Frage | Vorschlag |
| --- | --- | --- |
| 1 · Architekturstil | Wo liegen Daten und Logik? | **Client-Server mit Konten** (V3, [ADR-0002](adr/0002-architekturstil-client-server.md)); lokale Kopie zum Lesen und Matching in der Web-App ([ADR-0005](adr/0005-offline-lesen-und-matching-im-client.md)) |
| 2 · Plattform | Wie kommt Jausi aufs Smartphone? | **Web-App im Browser** mit Service Worker für den MVP; Installation und eigene App danach |
| 3 · Technologien | Sprachen, Frameworks, Datenbank, Anmeldung | Spring Boot, Vue/TypeScript, PostgreSQL und Spring Security ([ADR-0003](adr/0003-technologie-stack.md)) |

**Begründung:** Jausi soll langfristig auf mehreren Geräten mit denselben Daten laufen, zuerst im Browser, später als eigene App. Client-Server erreicht das mit dem geringsten Umbau, passt zu den Kenntnissen des Teams (Stand in [ADR-0003](adr/0003-technologie-stack.md)) und liefert ein vollständiges API-Design. Ohne Verbindung bleiben Vorrat und Rezepte lesbar (US-30, ADR-0005); ändern lässt sich nur online. Für die Zeit nach dem Kurs ist ein Export aller Daten (US-29) vorgemerkt, damit die Daten nicht nur bei uns liegen.

## Leitlinie: bewusst einfach

Der Kurs empfiehlt die einfachste Architektur, die die Anforderungen erfüllt. Für Jausi heißt das:

- **Ein Programm** liefert Oberfläche und API aus (modularer Monolith), mit klar getrennten Modulen für Konto, Zutatenkatalog, Vorrat und Rezepte; das Matching liegt in der Web-App.
- **Eine Datenbank**, ein Repository, ein Deployment.
- **Anmeldung über die Bausteine des Frameworks**, nicht selbst gebaut; das Konto dient nur der Anmeldung.
- **Matching als reine Logik** in der Web-App, ohne Zugriff auf Oberfläche, Netz oder Speicher, damit es automatisiert testbar ist (NFR-05) und offline rechnet.
- **Die Entwicklung der App wartet nicht auf die Infrastruktur.** Gebaut und getestet wird zuerst lokal; Hosting und Deployment kommen parallel dazu und dürfen die Umsetzung der Stories nicht blockieren.
- **Keine zusätzlichen Dienste** wie Message Queues, Caches oder eigene Microservices, solange keine Anforderung sie verlangt.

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
            V -- "liest" --> Z
            R -- "liest" --> Z
        end
        DB[("🗄️ Datenbank<br/>eigener Container, EU")]
    end
    E["✉️ E-Mail-Dienst<br/>nicht im MVP"]
    U --> W
    W -- "HTTPS · JSON<br/>Cookie" --> API
    API -- "liest, schreibt" --> DB
    API -. "nach dem MVP (US-25)" .-> E
    classDef optional stroke-dasharray: 5 5
    class E optional
```

Containersicht nach C4: ein Programm (Web-App und API) und die Datenbank. **Modulregel:** Jedes Modul schreibt nur seine eigenen Tabellen; den Zutatenkatalog dürfen alle lesen. Einzige Ausnahme ist die Kaskade beim Löschen eines Kontos ([datenmodell.md](datenmodell.md#entitäten)). Das Matching in der Web-App rechnet auf Vorrat und Rezepten, die sie über die API lädt und als lokale Kopie hält; alle Backend-Module erhalten das angemeldete Konto vom Modul Konto. Endpunkte je Modul: [api.md](api.md).

| Baustein | Verantwortung | Daten | Bezug |
| --- | --- | --- | --- |
| **Web-App** | Anzeige und Eingabe, mobil bedienbar; Hinweise am Feld, Sicherheitsabfragen, „Keine Internetverbindung“; Datenschutzerklärung und Impressum; Service Worker für die App-Dateien | lokale Kopie von Vorrat und Rezepten, gelöscht beim Abmelden | NFR-01, NFR-04, NFR-09, NFR-10, US-30/FR-21, US-31/FR-22, US-32 |
| **Konto** | Registrieren, an- und abmelden, Konto löschen; liefert jeder Anfrage das angemeldete Konto; über den Baustein des Frameworks | Konto (E-Mail-Adresse, Passwort-Hash), Sitzung | US-23, US-24, US-26, FR-16; nach dem MVP US-25, FR-17 |
| **Zutatenkatalog** | Katalog bereitstellen, Zutatenvorschläge beim Tippen | Zutat, für alle Konten gleich, vom Team von Hand gepflegt | US-13, FR-01; nach dem MVP US-14, US-15, US-17, US-18 |
| **Vorrat** | Zutaten hinzufügen, anzeigen und entfernen; jede Zutat höchstens einmal | Vorratseintrag je Konto und Zutat | US-01–03, FR-02 |
| **Rezepte** | Rezepte anlegen, anzeigen, bearbeiten und löschen; Regeln für gültige Rezepte | Rezept, Rezeptzutat mit Menge als Freitext, je Konto | US-04–06, US-19, FR-03; nach dem MVP US-07, US-11, US-16 |
| **Matching** (in der Web-App) | Fehlende Zutaten je Rezept, Anzahl, Filter „vollständig passend“; online und offline gleich | keine eigenen | US-08, US-09, FR-05, NFR-05; nach dem MVP US-10 |
| **Datenbank** | Alle Daten dauerhaft speichern und sichern | alle oben genannten | FR-06, NFR-03, NFR-06 |

Nach dem MVP bekäme die Einkaufsliste (Could) ein eigenes Modul; Kategorien gehören zu Katalog und Rezepten ([datenmodell.md](datenmodell.md#nach-dem-mvp-shouldcould)).

## Qualitätsanforderungen in der Architektur

**Security (NFR-06).**
- *Konto:* Passwörter nur als Hash über den Baustein des Frameworks; Sperre nach Fehlversuchen nur, wenn Zeit bleibt; Löschen des Kontos nur mit Passwort.
- *Alle Module:* Das Konto kommt nur aus der Sitzung; Cookies und Kontotrennung regelt [api.md](api.md#grundregeln).
- *Web-App:* Keine Schriften oder Skripte von fremden Servern, kein Tracking.
- *Hosting:* Nur HTTPS, alles in einer EU-Region ([hosting.md](hosting.md)); kein AI-Dienst im Datenfluss.
- *Lokale Kopie:* Nur Daten des angemeldeten Kontos; beim Abmelden und beim Ablauf der Anmeldung gelöscht (US-30 AK 3).

**Performance (NFR-02, NFR-07; NFR-08 nur, falls die Suche umgesetzt wird).**
- *Matching:* Rechnet im Browser auf geladenen Daten, ohne Anfrage an den Server; das Archiv kommt mit einer Anfrage.
- *Zutatenkatalog:* Klein; wird die Suche je Eingabe zu langsam, filtert die Web-App einen einmal geladenen Katalog.
- *Hosting:* Ein schlafender Gratistarif verfehlt die Sekunde bei der ersten Antwort ([hosting.md](hosting.md)). Gemessen wird nur, wenn Zeit bleibt ([mvp.md](mvp.md)).

**Maintainability (NFR-05).**
- *Backend-API:* Module nach den [Begriffen](requirements.md#begriffe), jedes mit eigener Schnittstelle (Modulregel oben).
- *Matching:* Reine Funktion mit Unit-Tests ([api.md](api.md#matching)).
- *Rezepte, Vorrat:* Regeln prüft das Backend; ein parametrisierter Test ruft alle kontobezogenen Endpunkte mit einem zweiten Konto auf.
- *Ganzes System:* Ein Repository, ein Deployment, Reviews nach [github-workflow.md](github-workflow.md).

## Risiken und Schwachstellen (AI-Review)

Kritische Prüfung der Architektur durch AI am 13.11.2026, ergänzt am 02.12.2026 (ADR-0005). Verantwortliche nach Rolle verteilt ([T8](teamfragen.md#entschieden)).

| Risiko | Auswirkung | Gegenmaßnahme | Verantwortlich |
| --- | --- | --- | --- |
| **Nur lesend offline**, obwohl Jausi im Supermarkt genutzt wird | Ohne Netz kein Ändern des Vorrats (AF-4) | Lokale Kopie zum Lesen (US-30); Hinweis „Keine Internetverbindung“, Eingabe bleibt im Formular (NFR-04) | Manuel |
| **Lokale Kopie auf geteilten Geräten** oder vom Browser gelöscht | Andere lesen mit; auf dem iPhone ohne Installation nach sieben Tagen weg | Löschen beim Abmelden und Ablauf der Anmeldung; Installation später ([ADR-0005](adr/0005-offline-lesen-und-matching-im-client.md)) | Manuel |
| **Zugriff auf fremde Konten** durch eine vergessene Konto-Prüfung | Fremde Daten offen; Verstoß gegen NFR-06 und DSGVO | Konto nur aus der Sitzung; Test mit zweitem Konto; Punkt im Review | Roger |
| **Ein Server, eine Datenbank, ein Abonnement** | Ausfall trifft alle Konten; endet das Guthaben, steht Jausi | Sicherung nutzen, Wiederherstellen einmal üben; zweite Person mit Zugriff | Manuel |
| **Infrastruktur-Aufwand laut ADR-0001** (Bicep, mehrere Umgebungen, Freigabe-Ablauf) | Bindet Zeit für Must-Stories; Azure-Quote blockiert (T7) | Zuerst lokal entwickeln; die Entwicklung wartet nicht auf die Infrastruktur (T9) | Manuel |
| **Wenig Erfahrung mit dem Stack** | Lernen kostet Tage der Umsetzung | Kenntnisse in [ADR-0003](adr/0003-technologie-stack.md); kleine Stories, Reviews zu zweit | Roger |
| **Zutatenkatalog zu klein** für den Referenzdatensatz | NFR-02/NFR-07 brauchen mindestens 200 Zutaten im Katalog | Katalogumfang danach ausrichten | Manuela |
| **E-Mail-Adresse ungeprüft, kein Zurücksetzen im MVP** | Vergessenes Passwort heißt Konto verloren; fremde Adressen registrierbar | Für den Kurs hinnehmen; E-Mail-Dienst erst mit US-25 | Alex |
| **Modulgrenzen verwässern** unter Zeitdruck | NFR-05 nicht mehr erfüllbar | Matching mit Tests zuerst bauen; Abhängigkeiten im Review prüfen | Roger |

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

Gleiches Raster in allen Spalten: oben das Gerät, darunter der Server, unten die Datenbank. Von links nach rechts wandern Logik und Daten vom Gerät auf den Server.

| Kriterium | V1 · Rein lokal | V2 · Local-first mit Backend | V3 · Client-Server |
| --- | --- | --- | --- |
| Idee | Alles auf dem Gerät; ein Server liefert höchstens die App aus | Daten auf dem Gerät; eine kleine API liefert den Katalog, später Sicherung | Daten und Matching auf dem Server; die App ist die Oberfläche |
| Daten auf mehreren Geräten | ❌ | ❌ erst mit Synchronisierung | ✅ |
| Ohne Internet | ✅ | ✅ | ⚠️ nur lesen (US-30, ADR-0005); Einkaufsliste später (US-28) |
| Datenverlust bei Geräteverlust | ⚠️ ja | ⚠️ ja | ✅ nein; dafür Server sichern |
| Konten und personenbezogene Daten | keine | keine im MVP | nötig, DSGVO (NFR-06) |
| Matching testbar (NFR-05) | ✅ | ✅ | ✅ |
| Bauteile und Betrieb | 1, kein Betrieb | 2, kleines Backend | 3, Backend und Datenbank |
| API-Design für den Kurs | nur Modulschnittstellen | Katalog-API | vollständige API |
| Späterer Weg zur eigenen App mit Konten | großer Umbau | Synchronisierung nötig, aufwendig | gleiche API, kein Umbau |

Verglichen wurde gegen die Anforderungen aus Phase 1. V3 widersprach dort der Offline-Nutzung als Must und dem MVP ohne Konten; die Scope-Änderung mit ADR-0002 löst das auf (Details in [requirements.md](requirements.md) und [mvp.md](mvp.md#entscheidungen-der-teamprüfung)).

## Ebene 2 · Plattform

Getestet wird auf Android und iPhone; eine reine Android- oder iPhone-App scheidet daher aus.

| Option | Speicherung auf dem Gerät | Verteilung | Passt zum Team |
| --- | --- | --- | --- |
| **Web-App im Browser** ✅ MVP | nur für die lokale Kopie (US-30); der Browser kann sie löschen, Installation auf dem Startbildschirm später | Link, kein Store | ✅ Web |
| **Web-App in App-Hülle** (z. B. Capacitor) | verlässlicher über ein natives Plugin | Store oder Testkanal; iPhone braucht ein kostenpflichtiges Apple-Konto | ✅ Web |
| **Plattformübergreifende App** (z. B. React Native, Flutter) | native Datenbank | wie App-Hülle | React Native: Web-Kenntnisse helfen; Flutter: neue Sprache |

Für die eigene App nach dem MVP kommen App-Hülle oder plattformübergreifende App in Frage; beide nutzen dieselbe Server-API. Mit der App-Hülle lässt sich der Web-Code weiterverwenden.

## Kritische Bewertung der AI-Beiträge

Der erste AI-Entwurf verglich nur Plattformen (PWA, App, Android-App), ließ eine Server-Variante weg und empfahl die PWA, bevor die Kenntnisse des Teams bekannt waren. Der Nutzer hat ihn zurückgewiesen. Daraus entstanden die drei Ebenen, der gleichwertige Vergleich von V1 bis V3 und die Option App-Hülle. Die Entscheidung für V3 kam vom Nutzer, nicht von der AI.

## Quellen

- [Ink & Switch: Local-first software](https://inkandswitch.com/local-first/)
- [RxDB: Grenzen von Local-first](https://rxdb.info/articles/local-first-future.html)
- [PowerSync: SQLite-Speicherung im Browser](https://powersync.com/blog/sqlite-persistence-on-the-web)
- [Vergleich React Native, Expo und Capacitor](https://www.pkgpulse.com/guides/react-native-vs-expo-vs-capacitor-cross-platform-mobile-2026)
- [Apple Developer Forums: Datenerhalt von Web-Apps unter iOS](https://developer.apple.com/forums/thread/710157)
