# Architekturentscheidungen (ADRs)

Ein ADR hält eine folgenreiche Entscheidung, ihre Alternativen und ihre Begründung fest. Vor der Umsetzung einer solchen Entscheidung wird ein ADR nach der [Jausi-Vorlage](adr-template.md) angelegt. Das gilt insbesondere für Plattform, Datenspeicherung, externe Abhängigkeiten, Infrastruktur und Deployment.

1. Die Vorlage nach `docs/adr/NNNN-kurztitel.md` kopieren und die nächste freie Nummer wählen. Pro ADR eine Entscheidung oder eine eng zusammengehörige Gruppe von Entscheidungen dokumentieren.
2. Als `vorgeschlagen` einreichen. Betroffene Anforderungen, Alternativen, Risiken und überprüfbare Bestätigung nennen. Die Umsetzung wartet auf die Teamentscheidung.
3. Nach der Prüfung Status, Datum und tatsächliche Entscheidende eintragen. Bei einer späteren Änderung einen neuen ADR anlegen und den alten als `ersetzt` kennzeichnen; beide miteinander verlinken.

| ADR | Entscheidung | Status |
| --- | --- | --- |
| [0001](0001-infrastruktur-und-release.md) | Infrastruktur als Code und kontrollierte Releases | Ersetzt durch 0004 (02.12.2026); Grundsätze gelten weiter |
| [0002](0002-architekturstil-client-server.md) | Client-Server-Web-App mit Konten statt rein lokaler App | Angenommen (seit 15.11.2026, bestätigt 02.12.2026); ergänzt durch 0005 |
| [0003](0003-technologie-stack.md) | Technologie-Stack: Spring Boot mit Vue, Spring Security, PostgreSQL | Angenommen (02.12.2026) |
| [0004](0004-ausfuehrbare-basis.md) | Ausführbare Spring-/Vue-Basis und Azure-Dummy | Angenommen (02.12.2026) |
| [0005](0005-offline-lesen-und-matching-im-client.md) | Offline lesen und Matching in der Web-App | Angenommen (02.12.2026) |
| [0006](0006-sprache-im-code-und-mehrsprachigkeit.md) | Englisch im Code, Oberfläche mehrsprachig vorbereitet | Angenommen (03.12.2026) |
| [0007](0007-login-sperre.md) | Login-Sperre gegen das Erraten von Passwörtern | Angenommen (Roger, 03.12.2026; Team bestätigt 13.12.2026, T17) |
| [0008](0008-netcup-hosting.md) | Eigene Jausi-Instanz auf einem netcup-VPS | Vorgeschlagen; in Betrieb seit 22.12.2026, Teamfreigabe offen (T18) |
| [0009](0009-keycloak-identitaet.md) | Keycloak als zentraler Identity Provider | Vorgeschlagen (22.12.2026), Produktivfreigabe offen |
| [0010](0010-staging-promotion.md) | Staging und kontrollierte Release-Promotion | Vorgeschlagen |
| [0011](0011-kompatibilitaet-und-schema-versionierung.md) | Kompatible Releases und Schema-Versionierung | Vorgeschlagen |
| [0012](0012-legacy-email-reservierung.md) | Alte E-Mail-Adressen bei Kontomigration reservieren | Vorgeschlagen |
| [0013](0013-privilegierte-identitaet.md) | Privilegierter Zugriff und Notfallzugang | Vorgeschlagen |
| [0014](0014-admin-audit.md) | Audit für Verwaltungsaktionen | Vorgeschlagen |
| [0015](0015-verknuepftes-konto-loeschen.md) | Verknüpfte Konten sicher löschen | Vorgeschlagen |
| [0016](0016-live-sitzungspruefung.md) | Private lesende Live-Sitzungsprüfung | Vorgeschlagen |
| [0017](0017-private-verwaltungsaktionen.md) | Private Verwaltungsaktionen und Rollenvergabe | Angenommen für Staging (24.12.2026) |
| [0018](0018-stabile-kontozuordnung.md) | Stabile Kontozuordnung und mehrere Anmeldemethoden | Vorgeschlagen |
| [0019](0019-freiwillige-profilvorlieben.md) | Freiwillige Profilvorlieben | Angenommen für geschütztes Staging (24.12.2026) |
| [0022](0022-redaktionelle-kataloge.md) | Redaktionelle Rezept- und Zutatenkataloge | Vorgeschlagen (T28) |
| [0023](0023-funktionsfreigabe.md) | Stufen der Funktionsfreigabe | Angenommen für geschütztes Staging (24.12.2026) |

| [0024](0024-mobile-betrieb.md) | Mobiler Betrieb über GitHub Actions | Vorgeschlagen |
| [0025](0025-owner-releasebereitschaft.md) | Releasebereitschaft mit einzelner Owner-Freigabe | Vorgeschlagen |
| [0026](0026-owner-entwicklung.md) | Befristete Ausnahme für ein Owner-Konto | Vorgeschlagen |
| [0027](0027-laufzeitfreigaben.md) | Laufzeitfreigaben für Nutzererlebnis | Vorgeschlagen |
| [0028](0028-gezielte-freigaben.md) | Gezielte Freigaben für Beta-Tester und ausgewählte Konten | Vorgeschlagen |
| [0029](0029-app-versionierung.md) | Semantische App-Version und eindeutige Build-Identität | Vorgeschlagen |
| [0030](0030-ci-pruefprofile.md) | Schnelle Prüfprofile und nachvollziehbare Releases | Vorgeschlagen |

| [0031](0031-v0-vollstaendiger-funktionsumfang.md) | Vollständiges Nutzererlebnis und kurze v0-Release-Wege | Vorgeschlagen |

| [0032](0032-begrenzter-identitaetssupport.md) | Begrenzter privater Identitätssupport | Vorgeschlagen |

| [0033](0033-einkaufsplanung-beta.md) | Einkaufsplanung als freiwillige Beta | Vorgeschlagen (T30) |
| [0034](0034-beta-willkommensmail.md) | Optionale Beta-Willkommensmail | Vorgeschlagen (T31) |

| [0035](0035-delegierte-moderatorenverwaltung.md) | Delegierte Moderatorenverwaltung | Vorgeschlagen |

| [0036](0036-keycloak-fgap-backport.md) | Befristeter Keycloak-FGAP-Backport | Vorgeschlagen |

| [0037](0037-private-beispielrezeptkopien.md) | Private Kopien redaktioneller Beispielrezepte | Vorgeschlagen |
| [0038](0038-globales-erscheinungsbild.md) | Instanzweiter Designstandard | Vorgeschlagen |

| [0039](0039-haushalt-und-vorrat.md) | Freiwillige Haushalte und getrennte Vorräte | Vorgeschlagen |

| [0040](0040-vps-wartung.md) | Geschützte VPS-Wartung | Vorgeschlagen |
| [0041](0041-externe-rezeptintegration.md) | Externe Rezeptintegration | Vorgeschlagen |

| [0042](0042-vorratsmengen-und-erhaltsbuchung.md) | Bestätigte Erhaltsbuchung und optionale Vorratsmengen | Vorgeschlagen (T32) |

| [0043](0043-betriebsmonitoring.md) | Read-only Betriebsmonitoring und externe Verfügbarkeit | Vorgeschlagen |

| [0045](0045-adaptives-kochen.md) | Adaptive Kochansicht und Rezeptvarianten | Vorgeschlagen (T35) |

| [0046](0046-persoenliche-api-tokens.md) | Persönliche API-Tokens | Vorgeschlagen |

| [0047](0047-sitzungskontext-und-lesecache.md) | Sitzungskontext und begrenzte Lesecaches | Vorgeschlagen |

Die Entscheidungen dazu stehen in [teamfragen.md](../team/teamfragen.md#entschieden) (T1 bis T9).
