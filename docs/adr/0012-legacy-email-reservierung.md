---
status: "vorgeschlagen"
datum: "2026-12-23"
entscheidende: []
einbezogen: [Manuel]
informiert: []
---

# ADR-0012: Alte E-Mail-Adressen bei Kontomigration reservieren

Konten mit nicht erreichbarer Adresse sollen zu Keycloak wechseln können, ohne ihre Daten zu verlieren. Die produktive Freigabe erfordert einen Beschluss zur Aufbewahrung und eine stabile Offline-Kontoidentität.

## Kontext und Fragestellung

Bei US-23 und US-24 ist die E-Mail-Adresse bisher der lokale Anmeldename. Eine alte, nicht erreichbare Adresse lässt sich nicht verifizieren. Eine neue Adresse allein beweist jedoch nicht, wem ein bestehendes Konto gehört.

## Entscheidungskriterien

- Eigentum des alten Kontos mit dessen Passwort und Eigentum der neuen Adresse durch den Identity Provider nachweisen.
- Konto-ID und fachliche Daten unverändert erhalten; parallele Registrierung der alten Adresse ausschließen.
- N-1-kompatible Datenbankänderung und keine unbemerkte Zuordnung alter Offline-Daten zu einem anderen Konto.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Nur bisherige Adresse zulassen | Keine Änderung der E-Mail-Identität | Nicht erreichbare Adresse blockiert den Wechsel |
| Alte Adresse sofort freigeben | Weniger gespeicherte Daten | Alte Clients können Daten dem falschen Konto zuordnen |
| Alte Adresse als Hash reservieren | Verhindert Wiederbelegung auch bei N-1 | Aufbewahrung und Datenschutz müssen entschieden werden |

## Entscheidung und Begründung

Vorschlag für Staging: Die alte Anmeldung muss frisch sein. Der Passwortnachweis gilt zwei Minuten und ist einmalig nutzbar. Die anschließende Migration ist auf das Konto und die gewählte Ersatzadresse begrenzt und gilt fünf Minuten.

Der OIDC-Callback vergleicht die verifizierte Adresse. Kontoänderung und Reservierung erfolgen in einer Transaktion. Die Datenbank erzwingt die Reservierung auch bei einer älteren App-Version. Normale Kontolöschungen ohne Adresswechsel geben die aktuelle Adresse weiterhin frei.

## Folgen

- Die Datenbank speichert den SHA-256-Hash der normalisierten Adresse und den Zeitpunkt der Reservierung. Der Hash ist weiterhin ein pseudonymes personenbezogenes Datum und kein anonymes Datum.
- Der Prototyp hat keine Löschfrist für reservierte Altadressen. Vor Produktion sind Rechtsgrundlage, Aufbewahrung und Löschverfahren vom Team zu klären. Keine Produktivaktivierung, solange diese Freigabe fehlt.
- Offline-Daten müssen vor Produktion an eine stabile Konto-ID statt an E-Mail-Adressen gebunden werden. Bestehende Caches und ältere Clients müssen berücksichtigt werden.
- Ein Passwortnachweis wird nur von der ausstellenden App-Instanz akzeptiert. Nach Neustart oder Instanzwechsel ist eine erneute Passworteingabe nötig.
- Backups und Wiederherstellungen müssen die Reservierungstabelle enthalten; Konten dürfen nicht isoliert per TRUNCATE entfernt werden. Die Release-Freigabe für Schemaänderungen bleibt erforderlich.

## Bestätigung

Geplant: Tests für alte und neue Adresse, falschen oder abgelaufenen Passwortnachweis, fremdes OIDC-Konto, konkurrierende Registrierung und N-1-Datenbankzugriffe. Vor Produktion zusätzlich Offline-Cache- und Wiederherstellungstests sowie Teamfreigabe.

## Erneute Prüfung und Referenzen

Bei stabiler Offline-Identität und Auslaufen alter App-Versionen die Aufbewahrung erneut bewerten. Siehe [ADR-0005](0005-offline-lesen-und-matching-im-client.md), [ADR-0009](0009-keycloak-identitaet.md) und [ADR-0011](0011-kompatibilitaet-und-schema-versionierung.md).
