# Staging und Release-Promotion

**Kurzfassung:** Getrennte Datenbanken; manuell beauftragte main-Releases nach Staging. Produktion erhält nach separater Freigabe das identische Artefakt. Grundlage: [ADR-0010](../adr/0010-staging-promotion.md), [#342](https://github.com/NeloBorcram/Jausi/issues/342).

## Einmalige Einrichtung

1. Produktionssicherung, Health, RAM und freien Speicher prüfen. Produktion und ihr Datenbank-Volume unverändert lassen.
2. In easyname nur den A-Eintrag `app-staging` auf die VPS-IPv4 setzen.
3. Staging-Schlüssel: `ssh-keygen -t ed25519 -N '' -f ~/.ssh/jausi-stage-deploy`. Produktionsschlüssel separat weiterverwenden.
4. Private YAML außerhalb des Repos: `jausi_deploy_public_key`, `jausi_stage_public_key`, `staging_http_user`, `staging_http_password_hash`. bcrypt-Hash mit `sudo docker run --rm -it caddy:2-alpine caddy hash-password` erzeugen. Staging-Login per Passwortmanager teilen, bei Zugangsentzug wechseln.
5. Playbook erst nach Review des Proxy-Umbaus mit dem vorhandenen [Admin-Inventar](netcup-vps.md#vps-einrichten) ausführen:

   ```bash
   ansible-playbook -i ~/jausi-netcup.ini infra/netcup/bootstrap-staging.yml -e @~/jausi-staging-private.yml
   ```

   Alternativ geprüften Commit mit Ansible Core auf dem VPS ausführen. Nur öffentliche Schlüssel übertragen; Inventar und private Variablen außerhalb des Repos (0600):

   ```ini
   [jausi]
   localhost ansible_connection=local ansible_python_interpreter=/usr/bin/python3
   ```

   ```bash
   ansible-playbook -i ~/jausi-staging.ini infra/netcup/bootstrap-staging.yml -e @~/jausi-staging-private.yml --ask-become-pass
   ```

   Das Playbook trennt Datenbank-Zugänge, Proxy-Netz und SSH-Kommandos. Caddys Neustart kann HTTPS kurz unterbrechen. Produktions-App und Datenbank bleiben bestehen.
6. GitHub **Settings → Environments**: `netcup-staging` (ohne manuelle Freigabe) und `netcup-production` (Review: Manuel, kein Bypass) nur für main zulassen. Je Environment `NETCUP_VPS_HOST` und `NETCUP_SSH_KNOWN_HOSTS` setzen (geprüfter Hostschlüssel). Die getrennten privaten Schlüssel jeweils als Secret `NETCUP_SSH_KEY` hinterlegen. Branch-Schutz nach [GitHub-Ablauf](github-workflow.md#schutz-für-main-aktivieren) prüfen.
7. Erst danach `NETCUP_STAGING_ENABLED=true` setzen. Release-Test und [Staging-Abnahme](staging-acceptance.md) durchführen. Testkonto über eine erneute Auslieferung prüfen.

### Bestehender VPS: einmalige v0-Aktualisierung

GitHub CLI, Git, SSH-Host:

```powershell
.\infra\netcup\Complete-V0Setup.ps1 -Revision SHA -Server jausi-admin@HOST
```

Root prüft das Commit-Archiv, aktualisiert Release-Helfer; Workflows liefern beide Apps aus. Erst danach Verwaltungsclients aktivieren. Passwörter nur im Terminal. Wiederholbar; spätere Releases ohne SSH-Adminsitzung. Rollen und Mail: [Owner-Anleitung](../../infra/identity/owner-console.md).

## Betrieb und Promotion

- Staging: `/opt/jausi-staging`, eigene Datenbank und private Zugangsdaten. Nur Testdaten, kein Import von Produktionsdaten. Keine Datenbank-Ports am Host.
- Produktion: `/opt/jausi-netcup`. Caddy ist der einzige gemeinsame Dienst. Das separate Edge-Netz verbindet ihn nur mit der Staging-App.
- Vor Release **Actions → Jausi Operations - Production → Run workflow → main**: `status` ohne Revision. Verifizierte Produktionsrevision als Baseline; `legacy` oder fehlende Revision manuell klären.
- **App CI & Staging Deployment** auf main starten. Die produktive SHA als `compatibility_base` und für Staging ausdrücklich `deploy_staging=true` angeben. Ohne diese Option erfolgt nur der Test. Browser-Smoke ist Standard; `full_browser_suite=true` verlangt die vollständige Suite. N−1 baut den alten Server aus der Revision neu, nicht aus dem Produktions-JAR.
- Laufübersicht: Version, SHA, Prüfergebnisse; optionale [geschützte Abnahme](staging-acceptance.md).
- Nach fachlicher Staging-Abnahme **Jausi Operations - Production** als Owner mit `promote`, Staging-SHA, `release_scope=v0-app` und `owner_approved=true` starten. Andere Scopes: zusätzlich `evidence_json`. Manuel kann allein freigeben. Die [Readiness-Prüfung](production-readiness.md#readiness-review) prüft Nachweise und Artefakte vor SSH. Derselbe Lauf benötigt Quality gate, Artefakt, N−1 und Staging-Abnahme; Prüfsummen- und Baselineschutz bleiben.
- Die Produktionsdatei `release.current` nennt Revision und Prüfsumme. Das CI-Artefakt mit Release-Manifest bleibt 90 Tage verfügbar. Jede Änderung erfordert eine Sicherung.
- Workflow und VPS-Protokoll gemeinsam aktualisieren. Außerhalb laufender Releases Befehle per Staging-Playbook mit `--tags release_commands` installieren. Vor Produktion Status-Abfrage und Baseline-Schutz verifizieren. Alte Helfer verweigern neue Promotions; keine alte Workflow-Version verwenden.
- Rollback: `rollback` und **aktuell produktiven** Commit angeben. Vorige JAR nur bei unveränderten Migrationen; Daten bleiben erhalten. Fachliche Kompatibilität prüfen. Bei Schemaänderung keine automatische Wiederherstellung.
- Bei inkompatibler Fehlmigration bleibt die vorige JAR erhalten; die App stoppt, falls sie nicht sicher startbar ist. Mit [Sicherung und Wiederherstellung](netcup-vps.md#sicherung-und-wiederherstellung) fortfahren. Niemals blind ein altes Backup einspielen.

## Schema-Promotion

Neue Migrationen benötigen Staging-Abnahme, geprüfte Rücksicherung und einen abgestimmten Wartungs- und Wiederherstellungsplan. Alte Migrationen dürfen sich nicht ändern.

- Geprüfte VPS-Helfer außerhalb laufender Releases per Staging-Playbook mit `--tags release_commands` installieren.
- Bei `v0-app`: Aktualisierter Produktionshelfer erforderlich; keine Markerdatei.
- Bei den älteren Release-Scopes: Admin erstellt `/etc/jausi/approved-migration` (root, 0600) mit exakt zwei geprüften Manifestzeilen: `release.current`, dann `staged.release`. Das Verzeichnis gehört root (0700).
- Bei Markerfreigabe: Normale Promotion binnen 30 Minuten. Die App stoppt vor der Sicherung; danach wird die Freigabe verbraucht. Datenverlust beim manuellen Restore vorab klären. Identity zunächst deaktiviert lassen.

## Feature Flags und Ressourcen

Gemeinsame Produktdefaults: [ADR-0031](../adr/0031-v0-vollstaendiger-funktionsumfang.md). Verwaltungsflags im Admin-Bereich statt per Umgebungsvariable ändern.

Staging lässt sich bei knappen Ressourcen ohne Datenverlust stoppen:

```bash
cd /opt/jausi-staging
sudo docker compose stop
sudo docker stats --no-stream
```

Ein Deployment startet Staging bei mindestens 1,4 GB verfügbarem RAM wieder. Die Grenzen am VPS messen. Identity-Produktionsvorbereitung: [ADR-0009](../adr/0009-keycloak-identitaet.md#produktionsvorbereitung-vorschlag).

## Abnahme vor Freigabe

**Geprüft am 23.12.2026:** VPS-Playbook ohne Fehler; beide GitHub-Environments nur für main. Nächtliche Produktionssicherung aktiv und Rücksicherung in eine temporäre Datenbank erfolgreich. Vor dem ersten Staging-Deployment war Produktion gesund; Staging verweigerte fehlende und leere Zugangsdaten.

- [Erstes erfolgreiches Staging-Deployment](https://github.com/NeloBorcram/Jausi/actions/runs/51227964781): vollständige CI, Artefakt, HTTPS und Zugriffsschutz. Manueller Browserzugriff erfolgreich.
- Getrennte PostgreSQL-Volumes nachgewiesen; Produktions-JAR stimmt mit `app.jar.last-good` überein. Flyway-Migrationen zwischen Produktion und Staging sind identisch.
- 2,6 GiB verfügbarer RAM bei laufenden Stacks; keine Lastmessung unter Nutzerverkehr oder mit Keycloak.

**Produktionswechsel am 23.12.2026:** Manuel bestätigte die Teamfreigabe für den Wechsel und Rückweg. Promotion, Rollback auf `legacy` und erneute Promotion waren erfolgreich; jede Aktion sicherte die Produktionsdatenbank und prüfte HTTPS. Die Auslieferungsnachweise stehen in [#342](https://github.com/NeloBorcram/Jausi/issues/342). Das bisherige und das neue JAR hatten dieselbe Prüfsumme; ein Rollback zwischen unterschiedlichen JAR-Inhalten bleibt zu testen.

**Noch zu prüfen am VPS:** Status, veraltete Baseline, Staging-Persistenz, ungetestete Promotion, Rollback unterschiedlicher kompatibler Artefakte, verweigerter Schema-Rollback, SSH-Einschränkungen und Fehlerzustände. Lokale Simulation ersetzt die Abnahme nicht. Vollständige Nachweise: [Produktionsbereitschaft](production-readiness.md).
