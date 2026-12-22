---
status: "angenommen"
datum: "2026-12-02"
entscheidende: ["Roger"]
einbezogen: ["Roger", "Manuela", "Manuel"]
informiert: []
---

# ADR-0003: Technologie-Stack für Oberfläche, Backend, Datenbank und Anmeldung

> [!NOTE]
> **Angenommen am 02.12.2026 (T3, T4)**, mit AI (Claude, Opus 5.5) erarbeitet. Die Selbsteinschätzungen des Teams liegen vor; am 23.11.2026 wurde die Teampräferenz Java/Spring Boot mit Vue berichtet.

## Kontext und Fragestellung

[ADR-0002](0002-architekturstil-client-server.md) legt eine Client-Server-Web-App mit Konten fest. Zu entscheiden ist **ein** zusammenhängender Stack: Oberfläche, Backend, Datenbank und Anmeldebaustein. Er muss [api.md](../api.md) und [datenmodell.md](../datenmodell.md) umsetzen und der Leitlinie „bewusst einfach“ folgen ([architecture.md](../architecture.md#leitlinie-bewusst-einfach)). Die Phase-3-Aufgabe liegt seit 23.11.2026 vor; die Umsetzung beginnt erst nach ausdrücklicher Freigabe. Hosting ([hosting.md](../hosting.md)) und Release-Ablauf ([ADR-0001](0001-infrastruktur-und-release.md)) sind nicht Teil dieser Entscheidung.

## Kenntnisse im Team

Selbsteinschätzungen des Teams; die AI trägt nichts ein. Gut bekannt sind im Team Java, Spring Boot, Angular, TypeScript, Vue, CSS, HTML und Python, außerdem C#/.NET einschließlich Anmeldung und Benutzerverwaltung sowie DevOps und Azure-Hosting. React ist niemandem als Kenntnis genannt worden.

## Entscheidungskriterien

- **NFR-01:** Smartphone-Browser auf Android und iPhone; Zutatenvorschläge beim Tippen (US-13).
- **NFR-05:** Matching als reine Logik mit automatisierten Tests.
- **NFR-06:** Passwort-Hashing, Sitzung und CSRF-Schutz vom Framework statt selbst zusammengesetzt.
- **Kenntnisse und Lernaufwand:** Der Kurs verlangt Technologien, die das Team versteht.
- **Ein Programm** liefert Oberfläche und API aus; geplant für Azure App Service, in Betrieb auf einem netcup-VPS ([ADR-0008](0008-netcup-hosting.md)).

## Erwogene Optionen

Allen gemeinsam: **PostgreSQL** (im Hosting-Vorschlag in der EU verfügbar, lokal einfach zu starten) und eine Oberfläche, die Vite zu statischen Dateien baut und das Backend mit ausliefert.

| Option                                                             | Spricht dafür                                                                                               | Spricht dagegen                                                                                                                          |
| ------------------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------- |
| **A · C# / ASP.NET Core** mit Identity                             | Anmeldung, Hashing, CSRF und Sperre nach Fehlversuchen fertig im Framework                                  | Im Team ist C#/.NET einschließlich Anmeldung und Benutzerverwaltung bekannt; wer das Backend betreut, ist zu klären. Die Variante mit Razor Pages wäre noch einfacher, hätte aber keine eigenständige API nach [api.md](../api.md). |
| **B · Java / Spring Boot** mit Spring Security und Spring Data JPA | Java und Spring Boot sind im Team bekannt; Hashing, Sitzung und CSRF vom Framework; Konto bleibt eine eigene Tabelle | Für eine JSON-API braucht Spring Security eigene Konfiguration; JVM braucht mehr Speicher; zwei Toolchains (Java und npm)                |
| **C · TypeScript / Node** mit einer Anmeldebibliothek              | Eine Sprache für alles; TypeScript ist im Team bekannt                                                              | Kein Anmeldebaustein im Framework: Bibliothek selbst wählen und zusammensetzen, größtes NFR-06-Risiko, widerspricht der Leitlinie        |

**Oberfläche:** Angular ist im Team bekannt und ist bei der Teamentscheidung ebenfalls zu berücksichtigen. Alternativen: **Vue mit TypeScript** (im Team bekannt, gilt als leichter zu lernen) oder **React**. React ist verbreiteter, aber nicht als Kenntnis genannt; Verbreitung allein ist laut Kurs kein Grund.

## Entscheidung und Begründung

**Bevorzugter Vorschlag: B mit Vue und TypeScript**, entsprechend der berichteten Teampräferenz; ausdrückliche Teamfreigabe offen (T4). Spring Boot als ein Programm mit JSON-API, Vue-Oberfläche aus demselben Artefakt, Spring Security mit Sitzungscookie, PostgreSQL, Schema und Zutatenkatalog als versionierte Migrationen, Matching als eigenes Modul ohne Abhängigkeit zu Spring.

- **Kenntnisse:** Die ursprüngliche Begründung beruhte auf unvollständigen Angaben; mit den vorhandenen .NET- und Angular-Kenntnissen ist Option A ebenfalls fundiert zu bewerten (T4).
- **NFR-06:** Sicherheitsbausteine kommen aus einem Framework; das erfüllt die Leitlinie, C nicht.
- **NFR-05:** Ein eigenes Build-Modul für das Matching erzwingt die Trennung.

**Wann die Empfehlung kippt:** Kann kaum jemand Java, aber mehrere TypeScript → **C mit Vue**. Können mehrere C# → **A mit Vue** neu bewerten. Kennt das Team React statt Vue → **React**.

## Folgen

- **Einfacher:** ein Repository, ein Artefakt, ein Deployment.
- **Aufwand vor den ersten Stories:** Spring Security für die JSON-API einrichten (Anmeldung per JSON, `401` statt Weiterleitung, CSRF-Cookie, Anmeldung über Neustarts hinaus nach US-24 AK 4). Die Details gehören in Phase 3.
- **Infrastruktur:** Node 22 auf `develop` war keine Vorentscheidung; die Laufzeit folgt dem gewählten Stack.
- **Hosting:** Ob der Gratistarif für die JVM reicht, ist offen ([hosting.md](../hosting.md)).
- **Risiko:** Wer Java oder Vue neu lernt, ist anfangs langsamer. Gegenmaßnahme: erste Stories in Paaren.

## Bestätigung

- Das Matching-Modul hat keine Abhängigkeit zu Spring oder Datenbank; seine Tests laufen ohne Datenbank (NFR-05).
- Ein Test mit zwei Konten zeigt, dass keines die Daten des anderen sieht (NFR-06).
- Nach einem Neustart bleibt eine Person angemeldet (US-24 AK 4).
- Ein Artefakt liefert Oberfläche und API aus.

## Kritische Prüfung der AI-Empfehlung

- Der erste AI-Entwurf empfahl ASP.NET Core, obwohl niemand C# angegeben hatte; erst die Angaben des Teams korrigierten das.
- Die ursprüngliche Empfehlung stützte sich auf wenige Angaben. Inzwischen liegen weitere vor; eine neue Teamentscheidung ist noch nicht dokumentiert.
- Für C spricht mit TypeScript ernsthaft viel; dass eine selbst gewählte Anmeldebibliothek riskanter ist, kann die AI nicht belegen.

## Offene Fragen

Offen sind T3 und T4 in [teamfragen.md](../team/teamfragen.md). Neu bewerten, sobald die Kenntnisse vorliegen oder das Hosting nicht Azure App Service wird.

## Referenzen

- [Spring Security: CSRF](https://docs.spring.io/spring-security/reference/servlet/exploits/csrf.html) · [Spring Session](https://docs.spring.io/spring-session/reference/) · [Vue.js](https://vuejs.org/guide/introduction.html) · [ASP.NET Core Identity](https://learn.microsoft.com/en-us/aspnet/core/security/authentication/identity)
