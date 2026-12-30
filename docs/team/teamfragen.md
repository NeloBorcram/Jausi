# Offene Teamfragen

Alle Fragen, die das Team gemeinsam entscheiden muss, stehen nur hier; die anderen Dokumente verlinken auf die Nummer. Nach der Teamsitzung die Entscheidung eintragen, das betroffene Dokument anpassen und die Zeile nach unten zu „Entschieden“ verschieben.

## Offen

| # | Frage | Zuständig | Frist |
| --- | --- | --- | --- |
| T18 | Eigenständige netcup-Instanz unter app.jausi.at und Betrieb der Sicherungen freigeben? | Manuel und Team | Vor öffentlicher Freigabe |
| T19 | Keycloak-Entwurf ([ADR-0009](../adr/0009-keycloak-identitaet.md)) und produktiven Identitätswechsel freigeben? | Manuel und Team | Vor Produktivumschaltung |
| T20 | Eingerichtetes Staging und Release-Promotion ([ADR-0010](../adr/0010-staging-promotion.md)) freigeben? | Manuel und Team | Vor erster Produktions-Promotion |
| T21 | N−1-Kompatibilitätsregel und Schema-Major-Grenzen ([ADR-0011](../adr/0011-kompatibilitaet-und-schema-versionierung.md)) freigeben? | Manuel und Team | Vor Umstellung des Rollback-Schutzes |
| T22 | Löschauftrag für verknüpfte Konten mit frischer OIDC-Bestätigung statt lokalem Passwort freigeben, Aufbewahrung und Wiederherstellung festlegen ([ADR-0015](../adr/0015-verknuepftes-konto-loeschen.md))? | Manuel und Team | Vor Produktivumschaltung |
| T23 | Auftrags-/Audit-Aufbewahrung und Aktivierung freigeben ([ADR-0017](../adr/0017-private-verwaltungsaktionen.md))? | Manuel und Team | Vor Aktivierung der Verwaltungsaktionen |
| T24 | Stabile Kontozuordnung bei Adresswechsel und zusätzliche Anmeldemethoden ([ADR-0018](../adr/0018-stabile-kontozuordnung.md)) freigeben? | Manuel und Team | Vor Adresswechsel und produktiver Verknüpfung |
| T25b | Produktivfreigabe, Aufbewahrung und Datenschutzhinweise zu Profilvorlieben ([ADR-0019](../adr/0019-freiwillige-profilvorlieben.md)) festlegen? | Manuel und Team | Vor Produktivaktivierung |
| T28 | Separate Redaktionsrolle und redaktionelle Rezept- und Zutatenpflege ([ADR-0022](../adr/0022-redaktionelle-kataloge.md)) einschließlich Staging-Umsetzung freigeben? | Manuel und Team | Vor Implementierung der Rolle |

| T30 | Erweiterung außerhalb des Kurs-MVP für Einkaufsplanung, Kochmodus und später Haushalte und Gastfreigaben ([ADR-0033](../adr/0033-einkaufsplanung-beta.md)) freigeben? | Manuel und Team | Vor Produktivfreigabe |
| T31 | Freiwillige transaktionale Beta-Willkommensmail und Relay-Nutzung ([ADR-0034](../adr/0034-beta-willkommensmail.md)) freigeben? | Manuel und Team | Vor Beta-Produktivfreigabe |

| T32 | Optionale gemessene Vorräte und explizite Erhaltsbuchung ([ADR-0042](../adr/0042-vorratsmengen-und-erhaltsbuchung.md)): Mengenmodell, Korrektur, Aufbewahrung und N−1-Schutz freigeben? | Manuel und Team | Vor Implementierung der Vorratsbuchung |

| T33 | Zusätzliche Host-Monitoring-Dienste und Alarme ([ADR-0043](../adr/0043-betriebsmonitoring.md)) freigeben? | Manuel und Team | Vor Installation zusätzlicher Host-Dienste |


Neue Fragen mit der nächsten freien Nummer eintragen.

| T35 | Adaptive Kochansicht und Rezeptvarianten ([ADR-0045](../adr/0045-adaptives-kochen.md)) außerhalb des Kurs-MVP freigeben? | Manuel und Team | Vor Produktivfreigabe |

## Entschieden

| # | Entscheidung | Von, Datum |
| --- | --- | --- |
| T1 | Kein Einwand gegen Client-Server mit Konten; [ADR-0002](../adr/0002-architekturstil-client-server.md) gilt seit 15.11.2026. | Roger, 02.12.2026 |
| T2 | Manuels Vorschlag gilt ohne Installation auf dem Startbildschirm: Vorrat und Rezepte sind ohne Verbindung lesbar (US-30 wird Must), das Matching läuft nur in der Web-App, Ändern nur online ([ADR-0005](../adr/0005-offline-lesen-und-matching-im-client.md)). Infrastruktur und Releases regelt [ADR-0004](../adr/0004-ausfuehrbare-basis.md). | Roger, 02.12.2026 |
| T3 | Selbsteinschätzungen aller vier liegen vor ([ADR-0003](../adr/0003-technologie-stack.md#kenntnisse-im-team)). | Roger, 02.12.2026 |
| T4 | Stack: Spring Boot, Vue mit TypeScript, PostgreSQL und Spring Security; nur ein Backend ([ADR-0003](../adr/0003-technologie-stack.md)). | Roger, 02.12.2026 |
| T5 | Node 22 auf `develop` war keine Vorentscheidung für den Stack. | Roger, 13.11.2026 |
| T6 | Hosting auf Azure mit Studierenden-Guthaben; Staging-Prüfung mit manueller Produktionsfreigabe, ohne Slot-Tausch ([ADR-0004](../adr/0004-ausfuehrbare-basis.md) ersetzt damit [ADR-0001](../adr/0001-infrastruktur-und-release.md); [hosting.md](../hosting.md)). | Roger, 02.12.2026 |
| T7 | Die Azure-Quote (App Service B1/F1 mit Quote 0) und der Gratistarif für PostgreSQL werden beim ersten Deployment in [#27](https://github.com/NeloBorcram/Jausi/issues/27) geklärt; bis dahin wird lokal entwickelt (T9). | Roger, 02.12.2026 |
| T8 | Zuständigkeiten für die Risiken nach Bereich: Infrastruktur, Hosting und Offline; Sicherheit, Stack und Modulgrenzen; Zutatenkatalog; E-Mail ([architecture.md](../architecture.md#risiken-und-schwachstellen-ai-review)). | Roger, 02.12.2026 |
| T9 | Bestätigt: Die Entwicklung der App wartet nicht auf die Infrastruktur. | Roger, 02.12.2026 |
| T10 | Eine Anmeldung bleibt 30 Minuten nach der letzten Nutzung gültig, auch wenn der Browser geschlossen wird (US-24 AK 4 angepasst). | Roger, 13.11.2026 |
| T11 | Vorläufig: Die Sperre nach fehlgeschlagenen Anmeldungen bleibt als Sicherheitsmaßnahme (OWASP) im MVP ([ADR-0007](../adr/0007-login-sperre.md)); das Team hat in T17 bestätigt. | Roger, 03.12.2026 |
| T12 | Ein Konto lässt sich nur mit dem Passwort löschen (US-26 AK 1 und AK 3). | Roger, 13.11.2026 |
| T13 | [Datenschutzerklärung](../../frontend/src/legal/privacy.de.md) und [Impressum](../../frontend/src/legal/imprint.de.md) nennen eine erfundene Firma „Jausi“, klar als fiktiv gekennzeichnet, ohne Namen von Personen oder der Hochschule. Vor einem öffentlichen Betrieb stehen dort echte Angaben samt Sicherungen, Server-Protokollen und Hoster-Vertrag ([#36](https://github.com/NeloBorcram/Jausi/issues/36), blockiert #27). | Roger, 03.12.2026 |
| T13a | Das Impressum enthielt im MVP nur fiktive Angaben. Seit dem Betrieb auf app.jausi.at nennen beide Texte Manuel als Betreiber. | Roger, 03.12.2026; Manuel und Roger, 22.12.2026 |
| T14 | Reihenfolge der Zutaten im Rezept und Längengrenzen für Name, Zubereitung und Menge legt fest, wer US-04 umsetzt ([#5](https://github.com/NeloBorcram/Jausi/issues/5)); Ergebnis in [datenmodell.md](../datenmodell.md#entitäten). | Roger, 02.12.2026 |
| T15 | Der AI-Entwurf des Zutatenkatalogs (218 Zutaten) wird bei der Katalog-Migration in [#16](https://github.com/NeloBorcram/Jausi/issues/16) durchgesehen; Pflege nach T8. | Roger, 02.12.2026 |
| T15a | Zutatenkatalog: Bezeichnungen nach österreichischem Alltagsgebrauch, grob unterteilt ([datenmodell.md](../datenmodell.md#entitäten)). | Roger, 13.11.2026 |
| T16 | Roger fiel auf, dass der Code deutsche Bezeichner enthält, obwohl das nie beschlossen war. Code und Kommentare sind englisch, die Doku bleibt deutsch, die Oberfläche ist über Sprachdateien für weitere Sprachen vorbereitet ([ADR-0006](../adr/0006-sprache-im-code-und-mehrsprachigkeit.md)). | Roger, 02.12.2026 |
| T17 | Das Team bestätigt, dass die Login-Sperre zum MVP gehört, ohne Einspruch ([ADR-0007](../adr/0007-login-sperre.md)). | Manuela, 13.12.2026 |
| T23a | Rollenmatrix und private Verwaltungs-Dienstclients nach [ADR-0017](../adr/0017-private-verwaltungsaktionen.md) für Staging-Implementierung freigegeben. Keine Aktivierung oder Produktionsfreigabe. | Manuel (Teamentscheidung bestätigt), 24.12.2026 |
| T25 | Nichtmedizinische Profilvorlieben ([ADR-0019](../adr/0019-freiwillige-profilvorlieben.md)) nur für geschütztes Staging freigegeben. Keine Gesundheitsdaten oder Produktivaktivierung. | Manuel (Teamentscheidung bestätigt), 24.12.2026 |
| T29 | Freigabestufen und persönliche Schalter nach [ADR-0023](../adr/0023-funktionsfreigabe.md) für die geschützte Staging-Umsetzung freigegeben. Keine Privilegienänderung oder Produktivaktivierung. | Manuel (Teamentscheidung bestätigt), 24.12.2026 |
| T34 | Erweiterte OAuth-Delegation nach [ADR-0044](../adr/0044-oauth-rezeptintegration.md), rotierende persönliche Refresh-Tokens, Katalogentwürfe und kontrollierte Produktionsaktivierung freigegeben. Staging-Abnahme und separate Betriebsfreigaben bleiben Pflicht. | Manuel (Teamentscheidung bestätigt), 30.12.2026 |
