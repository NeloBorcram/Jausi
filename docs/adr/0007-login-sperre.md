---
status: "angenommen"
datum: "2026-12-03"
entscheidende: ["Roger"]
einbezogen: []
informiert: []
---

# ADR-0007: Login-Sperre gegen das Erraten von Passwörtern

## Kontext und Fragestellung

Geplant war die Sperre nach fehlgeschlagenen Anmeldungen nur, wenn im Kurs Zeit bleibt; [mvp.md](../mvp.md) führte sie außerhalb des MVP. Umgesetzt wurde sie trotzdem mit [#46](https://github.com/NeloBorcram/Jausi/pull/46), ein Review fand danach eine Umgehung (behoben in [#51](https://github.com/NeloBorcram/Jausi/pull/51)). Dieser ADR hält die Abweichung vom Plan nachträglich fest.

Roger entschied am 03.12.2026, die Sperre zu behalten, weil sie ein OWASP-Sicherheitsthema ist. Für den MVP gilt sie als angenommen; die Bestätigung durch das Team ist offen, Einspruch bis 07.12.2026 (T17). Nicht Teil der Entscheidung: Passwort zurücksetzen (US-25) und CAPTCHAs.

## Entscheidungskriterien

- OWASP ASVS 5.0, Stufe 1: 6.3.1 verlangt Schutz gegen Credential Stuffing und Brute Force; 6.1.1 verlangt eine beschriebene Konfiguration und Schutz vor böswilligem Aussperren. 6.1.1 erfüllt Jausi nur teilweise: Gezieltes Aussperren bleibt möglich.
- NFR-06: Konten und Daten geschützt.
- Leitlinie „bewusst einfach“ ([architecture.md](../architecture.md#leitlinie-bewusst-einfach)): kein zusätzlicher Dienst.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Keine Sperre (ursprünglicher Plan) | kein Aufwand, niemand wird ausgesperrt | Passwörter lassen sich unbegrenzt raten; erfüllt ASVS 6.3.1 nicht |
| Sperre im Arbeitsspeicher mit zwei Zählern (umgesetzt) | kein Dienst, keine Tabelle; schnell | gezieltes Aussperren fremder Konten möglich; Zustand geht beim Neustart verloren; nur für eine Instanz |
| Zähler in der Datenbank oder CAPTCHA | übersteht Neustarts, mehrere Instanzen; CAPTCHA sperrt niemanden aus | mehr Aufwand; CAPTCHA wäre ein externer Dienst |

## Entscheidung und Begründung

Die Sperre im Arbeitsspeicher bleibt als Sicherheitsmaßnahme im MVP:

- 5 Fehlversuche je E-Mail-Adresse und Client-Adresse oder 20 je E-Mail-Adresse insgesamt innerhalb von 15 Minuten sperren weitere Versuche für 15 Minuten (Antwort 429).
- Der zweite Zähler gilt, weil sich Client-Adressen fälschen lassen.
- Roger entschied am 05.12.2026 für den MVP: Beim Konto-Löschen sperren 5 falsche Passwörter je Konto innerhalb von 15 Minuten das Löschen für 15 Minuten, unabhängig von der Login-Sperre.
- Ist der Speicher voll, lehnt Jausi Anmeldungen für neue E-Mail-Adressen ab, bis Einträge verfallen.
- Die Registrierung ist ebenso begrenzt: 5 je Client-Adresse und 50 insgesamt innerhalb von 15 Minuten (Antwort 429). Auch ungültige Anfragen zählen.
- Als Client-Adresse gilt hinter einem vorgeschalteten Dienst die Adresse aus `X-Forwarded-For`. Setzt der Dienst sie nicht, teilen sich alle Besucher eine Adresse; das gilt für Login-Sperre und Registrierungsgrenze.

**Abwägung:** Wer eine fremde E-Mail-Adresse kennt, kann dieses Konto mit 20 Fehlversuchen für 15 Minuten aussperren. Die Gegenmaßnahme aus dem OWASP Cheat Sheet, Anmelden über „Passwort vergessen“ trotz Sperre, fehlt, weil US-25 nicht im MVP ist. Für ein Studienprojekt mit einer Instanz wiegt der Schutz vor dem Raten von Passwörtern schwerer.

## Folgen

- [mvp.md](../mvp.md), [T11](../team/teamfragen.md#entschieden) und [architecture.md](../architecture.md#qualitätsanforderungen-in-der-architektur) führen die Sperre als Teil des MVP.
- Mehrere Instanzen zählen getrennt; ein Neustart setzt die Zähler zurück.

## Bestätigung

Backend-Tests zur Login-Sperre und zur Registrierungsgrenze laut [testing.md](../testing.md); Grenzen und Antwort 429 im [API-Vertrag](../../api/openapi.yaml). Offen: Bestätigung durch das Team (T17).

## Erneute Prüfung und Referenzen

Neu prüfen bei mehr als einer Instanz, bei „Passwort zurücksetzen“ (US-25) oder bei gemeldetem Aussperren.

- [OWASP ASVS 5.0.0, V6 Authentication](https://github.com/OWASP/ASVS/blob/v5.0.0/5.0/en/0x15-V6-Authentication.md) (6.1.1, 6.3.1)
- [OWASP Authentication Cheat Sheet, Kontosperre](https://cheatsheetseries.owasp.org/cheatsheets/Authentication_Cheat_Sheet.html#account-lockout)
