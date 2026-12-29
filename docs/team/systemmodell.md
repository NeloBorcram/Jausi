# Jausi · Systemmodell v0.7

**Kurzfassung:** Die vier Alltagswege sind Vorrat, Rezepte, Einkauf und Kochen. Sie teilen einen modularen Monolithen. Dieses Modell ergänzt die [Architektur](../architecture.md) und aktualisiert die Entwürfe aus dem UX-Workshop vom 27.12.2026. Gestrichelte Zielpfade sind nicht ausgeliefert; Beta-Code ist keine Produktionsabnahme. Messwerte und konkrete Revisionen stehen im [Projektstatus](projektstatus.md).

## 1 · Systemkontext und Bereitstellung

```mermaid
flowchart LR
    U["Nutzer · PWA"] -->|HTTPS| C[Caddy]
    G["Gast · Freigabelink"] --> C
    subgraph VPS["Netcup · zwei getrennte Umgebungen"]
        C --> A["Staging · Spring Boot + Vue"]
        C --> B["Produktion · Spring Boot + Vue"]
        A --> SDB[(Staging App-DB)]
        B --> PDB[(Produktion App-DB)]
        A --> SK["Staging Keycloak"]
        B --> PK["Produktion Keycloak"]
        SK --> SID[(Staging Identity-DB)]
        PK --> PID[(Produktion Identity-DB)]
        A --> SG["Privater Support Staging"]
        B --> PG["Privater Support Produktion"]
        SG --> SK
        PG --> PK
    end
    SK & PK --> Google["Google · optionaler IdP"]
    A & B -->|optionaler SMTP| Mail["Brevo · noreply"]
    CI["GitHub Actions"] -->|identisches geprüftes JAR| A
    CI -->|Owner-Freigabe| B
```

Staging und Produktion trennen App- und Identity-Daten, Clients, Schlüssel sowie Sitzungen. Keycloak-Admin-Endpunkte bleiben privat. Der Support-Dienst ist ein eng begrenzter Adapter, kein allgemeiner Admin-Proxy. Private Docker-Installationen benutzen alternativ die lokale Anmeldung ohne externen Identity Provider. [Hosting](../hosting.md), [Selbsthosting](selbsthosting.md) und [Identity](identity.md) beschreiben den Betrieb.

## 2 · Nutzerreise und Navigation

```mermaid
flowchart TD
    Start[Anmelden / optionaler Vorlieben-Assistent] --> V[Vorrat]
    Start --> R[Rezepte]
    Start --> E[Einkauf]
    Start --> K[Kochen]
    V -->|Schnellwahl oder Suche| M[Passende Gerichte]
    M --> D
    R --> D[Rezept lesen und planen]
    D -->|Sekundär| X[Eigenes Rezept bearbeiten]
    D -->|Portionen / Alternativen| D
    D -->|Alles oder Fehlendes| Q[Optionale Vorratsprüfung]
    Q --> E
    E -->|Artikel ergänzen / Favoriten| E
    E -->|Teilen| G[Gast- oder Mitgliederansicht]
    G -->|Abhaken| E
    E -->|Erhalt bestätigen| V
    E -->|Vollständig| H[Archiv]
    D -->|Kochen starten| K
    K --> J[Schritte / Timer / Abschluss]
    J -. später: Verbrauch bestätigen .-> V
```

Der dominante Weg öffnet Rezepte zum Lesen. Kein Pflichtformular vor dem Einkauf; eine Liste entsteht sofort. Mengen, Packungen, Sortierung und Freigabe bleiben optionale Details. Ortsfeste Auswahl und kompakte Listen unterstützen die mobile Bedienung. Der Gast sieht nur die delegierte Liste.

## 3 · Fachliches Domänenmodell

```mermaid
classDiagram
    Account "1" --> "*" PantryEntry : besitzt
    Account "1" --> "*" Recipe : besitzt
    Recipe "1" *-- "*" RecipeIngredient
    Ingredient "1" <-- "*" RecipeIngredient
    Ingredient "1" <-- "*" PantryEntry
    Account "1" --> "*" ShoppingList : besitzt
    ShoppingList "1" *-- "*" ShoppingItem
    ShoppingItem "*" --> "0..1" Ingredient : Katalogbezug
    Account "1" --> "*" ShoppingFavorite
    ShoppingList "1" --> "*" ShoppingMember
    Account "1" --> "*" ShoppingMember
    ShoppingList "1" --> "0..1" GuestGrant
    Account "1" --> "*" FeatureTarget
    Account "1" --> "*" BetaMailAttempt
    class ShoppingItem {
      amount optional
      unit optional
      checked
      received
    }
    class ShoppingList {
      archived
    }
    class GuestGrant {
      tokenHash
      expiresAt
    }
```

Konzeptmodell, keine vollständige Abbildung der Tabellen. Öffentliche Beispielrezepte stammen aus versionierten DE/EN-Katalogdaten. Varianten sind geprüfte Alternativen, private Änderungen ergeben separat gespeicherte Rezepte. Kochfortschritt bleibt im selben Browser-Tab. [Datenmodell](../datenmodell.md), [API](../api.md), [OpenAPI](../../api/openapi.yaml) und Migrationen sind für Details maßgeblich.

## 4 · Einkauf: Zustände und Mengen

```mermaid
stateDiagram-v2
    [*] --> Offen
    Offen --> Gekauft: abhaken
    Gekauft --> Offen: wieder öffnen
    Gekauft --> Erhalten: Eigentümer bestätigt
    Erhalten --> Erhalten: erneuter Abschluss ohne doppelte Buchung
```

```mermaid
sequenceDiagram
    participant U as Nutzer
    participant W as Vue
    participant S as Shopping-API
    participant P as Pantry-Modul
    U->>W: Fehlende oder alle Zutaten
    W->>S: Bedarf aggregieren und Liste speichern
    S-->>W: Liste und optionale Packungsanzahl
    U->>W: Einkauf abschließen
    W->>S: finish
    S->>P: bestätigte Katalogzutaten als vorhanden
    Note over S,P: gemeinsame lokale Transaktion
    S-->>W: Rest offen oder vollständig archiviert
```

Bedarf, Packungszahl, tatsächlich gekaufte Menge und Vorratsmenge sind verschiedene Fakten. Bei 250 g und 500 g Mehl genügt rechnerisch eine 1-kg-Packung. Die derzeitige Matching- und Empfangslogik bestätigt Präsenz, nicht tatsächliche Gramm. Gemessene Mengen und bestätigter Verbrauch sind spätere Erweiterungen.

## 5 · Identität und Rechte

```mermaid
sequenceDiagram
    participant U as Sitzung
    participant A as Jausi API
    participant K as Keycloak
    participant L as Auftragsledger
    U->>A: Rolle ändern
    A->>K: Aktuelle Rolle und Identität prüfen
    A->>L: Auftrag reservieren und auditieren
    A->>K: Akteur und Ziel erneut prüfen
    A->>K: Eng erlaubte Rollenzuordnung
    A->>K: Zustand prüfen und Sitzungen widerrufen
    A->>L: Ergebnis bestätigen
    A-->>U: COMPLETE oder explizit PENDING
```

| Ebene | Zuständigkeit |
| --- | --- |
| Keycloak-Rolle | OWNER, ADMIN, MODERATOR, DEV und USER; aktuelle serverseitige Prüfung |
| Applikationsfreigabe | ALL, NONE, NEW, BETA und SELECTED; keine Verwaltungsrechte |
| Listen-Zugriff | Eigentümer, eingeladene Mitglieder, befristete Gastfähigkeit; keine Kontorechte |
| Redaktion | Eigene Katalogverwaltung und Freigabe von Vorschlägen sind ein Zielbild |

Rollenmatrix und Abgrenzung siehe [ADR-0035](../adr/0035-delegierte-moderatorenverwaltung.md). Beta-Mail wird nach Commit und neuer Empfängerprüfung übergeben. SMTP-Annahme ist keine Zustellbestätigung.

## 6 · CI/CD und Qualität

```mermaid
flowchart TD
    PR[PR] --> F[Frontend: Typen, Lint, Unit]
    PR --> B[Backend: API- und Integrationstests]
    PR --> D[Dokumente, OpenAPI, Sicherheit]
    F & B & D --> Q[Quality gate]
    Q --> M[Merge nach Review]
    M --> R[Manueller main-Release]
    R --> N[N-1 Kompatibilität und Artefakt]
    N --> S[Staging Deploy + Smoke]
    S --> A[Geräte- und verwaltete Live-Abnahme]
    A --> O[Owner entscheidet Produktion]
    O --> P[Geprüfte Promotion + Health]
    P -->|bei Fehler| X[Rückweg nach Release-Plan]
```

Schnelle PR-Prüfungen benutzen Fakes, Stubs und gezielte Browser-Fixtures. Vollständige Browser-Suites bleiben optional für vertiefte Abnahme. Release-Build und Staging-Artefakt sind per Revision und Prüfsumme verbunden. Keine SMTP-Zugangsdaten oder privaten Konten in CI-Testdaten.

## 7 · Nächste Iterationen

| Reihenfolge | Ziel | Noch nicht zugesichert |
| --- | --- | --- |
| P0 | Rollen, Mail und Release nachweisen | Authentifizierte Staging-Prüfung, echtes Postfach |
| P0 | Android Firefox, iPhone, Offline testen | Reale Geräteabnahme und sporadischer Nav-Fehler |
| P1 | Einkauf und Kochmodus polieren | Mengenbestand, bestätigte Verbrauchsbuchung |
| P1 | Moderation der Beispielrezepte | Entwürfe, Revisionen, Veröffentlichungsfreigabe |
| P1 | Schnelle Ansicht und Synchronisation | Polling entkoppeln, messen ([#612](https://github.com/NeloBorcram/Jausi/issues/612)) |
| P2 | Opt-in Push und Haushalte | [#613](https://github.com/NeloBorcram/Jausi/issues/613), gemeinsame Vorräte |

Der Projektstatus unterscheidet automatisierte Tests, Live-Nachweise und Abnahme. Dieses Modell erweitert nicht den [Kurs-MVP](../mvp.md).
