---
status: "vorgeschlagen"
datum: "2026-12-25"
entscheidende: []
einbezogen: []
informiert: []
---

# ADR-0025: Releasebereitschaft mit einzelner Owner-Freigabe

## Kontext und Fragestellung

Der Produktionsworkflow prüft bereits App-Artefakt, Staging und N−1. Der getrennte Readiness-Review verhindert bisher keine Promotion mit fehlender Identity-Abnahme.
Manuel beauftragt das verbindliche Gate und möchte weiterhin ohne weitere Teammitglieder veröffentlichen können. Die [Release-Promotion](0010-staging-promotion.md) bleibt manuell.

## Entscheidungskriterien

- Dieselbe Revision, Produktionsbaseline und beide Artefakte wie im vollständigen Release-Test prüfen.
- Tatsächliche, aktuelle Abnahmebelege verlangen; keine Zustimmungen anderer Personen erzwingen.
- Status und den vorhandenen Rückweg nicht von einer neuen Readiness-Abnahme abhängig machen.
- Ohne Produktionsauftrag keine Promotion oder Konfigurationsumschaltung ausführen.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Separaten Review nur verlinken | Wenig Workflow-Code | Promotion kann den Review umgehen |
| Externen Review-Lauf als Freigabe importieren | Wiederverwendbare Freigabe | Zusätzliche Bindung von Lauf, Artefakten und Alter erforderlich |
| Dieselbe Nachweisprüfung direkt vor Promotion | Wenig zusätzliche Logik, aktuelle Prüfung | Nachweis-JSON muss beim Auftrag vorliegen |

## Entscheidung und Begründung

Die vorgeschlagene Umsetzung prüft die vorhandenen Nachweise direkt im Produktionsworkflow vor jedem entfernten Promotionsbefehl.
Nur Repository-Owner und auslösender Owner dürfen eine Promotion mit expliziter Bestätigung starten. Manuel kann alle belegten Betriebsentscheidungen selbst bestätigen.
Es gibt keine zusätzliche Teamreview-Pflicht. Der vollständige Identity-Nachweis bleibt die Voreinstellung.

Für eine getrennte App-Auslieferung mit der bisherigen Anmeldung ist der Umfang `app-only` vorgesehen.
Er verlangt vollständige Release-Tests, N−1, Staging, geschützten Smoke, Rücksicherung und die Kapazitätsprüfung.
Identity-Nachweise sind für die spätere Aktivierung erforderlich.
Der VPS verweigert `app-only` unter der Release-Sperre, wenn Compose oder der laufende App-Container bereits Identity oder eine andere Startkonfiguration verwenden.
Der Umfang schaltet weder Keycloak noch Anmelde- oder Verwaltungsfunktionen frei.

Für eine Frontend-Auslieferung nach der Identity-Aktivierung ist `existing-oidc-app` vorgesehen.
Zusätzlich zu den App-Belegen werden der erfolgreiche Google-Login auf Staging und die Prüfung der bestehenden produktiven Identity-Anbindung belegt.
Der Workflow vergleicht Backend, API-Vertrag und App-Buildpfad mit der Produktionsbaseline. Änderungen daran benötigen den vollständigen Umfang.
Der VPS verlangt identische OIDC-Einstellungen in Compose und Container, mit dem festen produktiven Issuer, Callback und Client, ohne zusätzliche Identity- oder Admin-Schalter.
Der Umfang nimmt nur das bestehende Staging-JAR an und verweigert Datenbankmigrationen. Nach dem Neustart werden die OIDC-Einstellungen und öffentlichen Anmelderouten erneut geprüft.

Das Identity-Archiv stammt aus demselben ausgewählten Release-Lauf. Inhalt, Prüfsummen, Revision und höchstens 72 Stunden alte Nachweise müssen übereinstimmen.
Der bestehende serverseitige Schema- und Baselineschutz bleibt bestehen. GitHub-Environment-Regeln werden nicht geändert.

## Folgen

Der getrennte Readiness-Workflow bleibt als lesende Vorprüfung nutzbar. Fehlende Live-Abnahme blockiert ausschließlich eine neue Promotion.
Der App-Release installiert weiterhin keine Identity-Dateien. Die tatsächliche Installation muss separat belegt werden.
Der Auftrag erlaubt Implementierung und Staging-Vorbereitung; eine Teamentscheidung oder Produktionsfreigabe wird dadurch nicht behauptet.

## Bestätigung

Workflow-Tests müssen den alleinigen Owner akzeptieren und fehlende Bestätigung, fremde Auslöser, falsche Artefakte sowie unvollständige oder veraltete Nachweise ablehnen.
Die Gate-Schritte müssen vor dem SSH-Auftrag stehen. Eine echte Promotion bleibt außerhalb dieser Prüfung.

## Erneute Prüfung und Referenzen

Bei stabiler Version oder geänderten Betriebsverantwortlichkeiten neu bewerten. Maßgeblich sind [Produktionsbereitschaft](../team/production-readiness.md) und [GitHub-Ablauf](../team/github-workflow.md).
