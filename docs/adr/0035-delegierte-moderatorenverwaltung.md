---
status: "vorgeschlagen"
datum: "2026-12-27"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0035: Delegierte Moderatorenverwaltung

**Kurzfassung:** Die Owner-Verwaltung bleibt maßgeblich. Administratoren sollen zusätzlich eine deutlich begrenzte Rolle MODERATOR verwalten können. Manuel hat die v0-Umsetzung zur Prüfung beauftragt; die Teamfreigabe bleibt offen.

## Kontext und Kriterien

[#368](https://github.com/NeloBorcram/Jausi/issues/368), [#375](https://github.com/NeloBorcram/Jausi/issues/375) und [#455](https://github.com/NeloBorcram/Jausi/issues/455). FR-16 und NFR-06 verlangen Kontotrennung. [ADR-0017](0017-private-verwaltungsaktionen.md) beschränkt Rollenänderungen bisher auf OWNER.

## Alternativen

| Option | Bewertung |
| --- | --- |
| Owner allein | Einfach, aber Engpass bei wachsendem Team |
| ADMIN erhält sämtliche Owner-Rechte | Unnötiges Risiko, insbesondere Selbstbeförderung und Betriebszugriff |
| Eng begrenzte Delegation | Bestehende Dienstclients und Prüfungen bleiben nutzbar |

## Empfehlung

ADMIN kann MODERATOR für fremde USER- und reine MODERATOR-Konten vergeben oder entziehen. OWNER, ADMIN und DEV bleiben ausschließlich durch OWNER verwaltbar. ADMIN darf keine Zielkonten mit einer dieser drei Rollen bearbeiten. Die Suche zeigt ihm zusätzlich reine MODERATOR-Konten. Sperren und Entsperren durch ADMIN bleiben auf USER-Konten beschränkt. OWNER verwaltet weiterhin sämtliche zugelassenen Client-Rollen und besitzt allein die Betriebsdiagnose.

Für Schreibaktionen bleiben aktuelle Sitzungsrollen, frische lokale MFA (oder die bestehende gebundene Owner-Ausnahme), getrennte Dienstclients, Audit, Zielbindung, Serialisierung und Sitzungswiderruf erforderlich. Keine lokalen Ersatzrollen für Keycloak. Beta-Mitgliedschaft bleibt davon unabhängig.

## Folgen und Prüfung

Die Oberfläche zeigt nur erlaubte Rollenaktionen. Der Server prüft jede Aktion nochmals unter dem bestehenden Auftrags-Lock. Testfälle: Moderator vergeben und entziehen; fremde höhere Rollen, eigenes Konto, abgelaufene MFA und gesperrtes Ziel ablehnen. Der letzte handlungsfähige OWNER bleibt erhalten.

Redaktionelle Rechte und Freigabe fremder Rezeptvorschläge werden separat nach [ADR-0022](0022-redaktionelle-kataloge.md) entschieden. Die Rolle MODERATOR allein erhält dadurch noch keinen Zugriff auf private Rezepte oder Schreibrechte am öffentlichen Katalog.
