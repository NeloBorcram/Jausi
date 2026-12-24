# Staging und Release-Promotion

**Kurzfassung:** Die beiden Compose-Projekte behalten eigene Datenbanken. Nach Review und Merge auf main wird der getestete Release automatisch nach Staging übertragen. Produktion erhält erst auf manuellen Auftrag den gleichen Release. Grundlage: [ADR-0010](../adr/0010-staging-promotion.md), [#342](https://github.com/NeloBorcram/Jausi/issues/342).

## Einmalige Einrichtung

1. Vor dem Umbau aktuelle Produktionssicherung und Health-Check durchführen. Verfügbaren RAM und Speicherplatz prüfen. Die bestehende Produktionsumgebung und ihr Datenbank-Volume nicht neu anlegen.
2. In easyname ausschließlich einen A-Eintrag für `app-staging` auf die VPS-IPv4 anlegen. Den Eintrag für `app`, die Root-Domain und Mail-Einträge unverändert lassen.
3. Separaten Staging-Deployment-Schlüssel erzeugen: `ssh-keygen -t ed25519 -N '' -f ~/.ssh/jausi-stage-deploy`. Der bestehende Produktionsschlüssel wird weiterverwendet, aber an die neue Produktionsanweisung gebunden.
4. Eine private YAML-Datei außerhalb des Repos anlegen: `jausi_deploy_public_key` (bestehend), `jausi_stage_public_key`, `staging_http_user` und `staging_http_password_hash`. Den bcrypt-Hash interaktiv mit `sudo docker run --rm -it caddy:2-alpine caddy hash-password` erzeugen. Nur den einzelnen Staging-Login über einen Passwortmanager teilen. Bei Entzug des Zugangs das gemeinsame Passwort wechseln.
5. Playbook erst nach Review des Proxy-Umbaus mit dem vorhandenen [Admin-Inventar](netcup-vps.md#vps-einrichten) ausführen:

   ```bash
   ansible-playbook -i ~/jausi-netcup.ini infra/netcup/bootstrap-staging.yml -e @~/jausi-staging-private.yml
   ```

   Alternativ Ansible Core und Git auf dem VPS installieren und einen geprüften Commit auschecken. Nur öffentliche Deployment-Schlüssel übertragen, Inventar und private Variablen mit Dateirechten 0600 außerhalb des Repos anlegen. Lokal auf dem VPS:

   ```ini
   [jausi]
   localhost ansible_connection=local ansible_python_interpreter=/usr/bin/python3
   ```

   ```bash
   ansible-playbook -i ~/jausi-staging.ini infra/netcup/bootstrap-staging.yml -e @~/jausi-staging-private.yml --ask-become-pass
   ```

   Es erstellt separate Datenbank-Zugangsdaten, das Proxy-Netz und die eingeschränkten SSH-Kommandos. Caddy wird validiert und einmal neu erstellt; HTTPS kann kurz ausfallen. Die laufende Produktions-App und Datenbank werden nicht neu erstellt.
6. GitHub **Settings → Environments**: `netcup-staging` (ohne manuelle Freigabe) und `netcup-production` (mit Review-Freigabe, sofern verfügbar) nur für main zulassen. Je Environment die Variablen `NETCUP_VPS_HOST` und `NETCUP_SSH_KNOWN_HOSTS` mit geprüftem Hostschlüssel setzen. Die getrennten privaten Schlüssel jeweils als Secret `NETCUP_SSH_KEY` hinterlegen. Branch-Schutz nach [GitHub-Ablauf](github-workflow.md#schutz-für-main-aktivieren) prüfen.
7. Erst danach die Repository-Variable `NETCUP_STAGING_ENABLED` auf `true` setzen. **App CI & Staging Deployment** auf main starten. `/actuator/health` muss ohne Anmeldung 200 liefern; `/login` ohne oder mit falschem Kennwort 401. Testkonto anlegen und Persistenz über eine weitere Auslieferung prüfen.

## Betrieb und Promotion

- Staging: `/opt/jausi-staging`, eigene Datenbank und private Zugangsdaten. Nur Testdaten, kein Import von Produktionsdaten. Keine Datenbank-Ports am Host.
- Produktion: `/opt/jausi-netcup`. Caddy ist der einzige gemeinsame Dienst. Das separate Edge-Netz verbindet ihn nur mit der Staging-App.
- Nach erfolgreicher CI und Staging-Test: **Actions → Production - Promote / Rollback → Run workflow → main**. Aktion `promote`, exakten Commit aus der Staging-Zusammenfassung eingeben. Derselbe CI-Lauf benötigt erfolgreiche Checks **Quality gate** und **Deploy staging**. Die Prüfsumme des geprüften CI-Artefakts muss mit der aktuellen Staging-Datei übereinstimmen.
- Die Produktionsdatei `release.current` nennt den laufenden Commit und die Prüfsumme. Eine Sicherung erfolgt vor jeder Änderung.
- Zum Rückweg denselben Workflow mit `rollback` und dem **aktuell produktiven** Commit ausführen. Die vorige geprüfte JAR wird nur bei unveränderten Migrationen übernommen; der Datenbestand bleibt erhalten. Auch dann können fachliche Änderungen inkompatibel sein. Bei geänderten Migrationen manuell prüfen; keine automatische Wiederherstellung.
- Bei fehlgeschlagener inkompatibler Migration bleibt die vorige JAR erhalten. Die App bleibt gestoppt, falls die vorherige Version nicht sicher startbar ist. Mit [Sicherung und Wiederherstellung](netcup-vps.md#sicherung-und-wiederherstellung) fortfahren. Niemals blind ein altes Backup einspielen.

## Schema-Promotion

Neue Migrationen benötigen Staging-Abnahme, geprüfte Rücksicherung und einen abgestimmten Wartungs- und Wiederherstellungsplan. Alte Migrationen dürfen sich nicht ändern.

- Geprüfte VPS-Helfer außerhalb laufender Releases per Staging-Playbook mit `--tags release_commands` installieren.
- Admin erstellt `/etc/jausi/approved-migration` (root, 0600) mit exakt zwei geprüften Manifestzeilen: `release.current`, dann `staged.release`. Das Verzeichnis gehört root (0700).
- Normale Promotion binnen 30 Minuten. Die App stoppt vor der Sicherung; danach wird die Freigabe verbraucht. Datenverlust beim manuellen Restore vorab klären. Identity zunächst deaktiviert lassen.

## Feature Flags und Ressourcen

`app.env` bleibt je VPS-Umgebung privat. Standard: `jausi.features.kill-switch=true`, `jausi.features.rules` leer. Semikolongetrennte Regeln wie `developer-preview=DEV` (OFF, DEV, ALL, COHORT mit positiven IDs). Fehler sperren Flags. `GET /api/auth/features` (Sitzung, no-store): `developerPreview`, unabhängig von Rechten. Kein UI-Konsument/Änderungs-Audit. Produktion: aus. Container kontrolliert neu erstellen:

```bash
cd /opt/jausi-netcup
sudo docker compose up -d --no-deps --force-recreate app
```

Staging lässt sich bei knappen Ressourcen ohne Datenverlust stoppen:

```bash
cd /opt/jausi-staging
sudo docker compose stop
sudo docker stats --no-stream
```

Ein späteres Deployment startet Staging wieder. Die Upload-Grenze schützt den Speicher; bei weniger als 1,4 GB verfügbarem RAM wird eine gestoppte Staging-Instanz nicht automatisch gestartet. Die Grenzen am VPS messen. Identity-Produktionsvorbereitung: [ADR-0009](../adr/0009-keycloak-identitaet.md#produktionsvorbereitung-vorschlag).

## Abnahme vor Freigabe

**Geprüft am 23.12.2026:** VPS-Playbook ohne Fehler; beide GitHub-Environments nur für main. Nächtliche Produktionssicherung aktiv und Rücksicherung in eine temporäre Datenbank erfolgreich. Vor dem ersten Staging-Deployment war Produktion gesund; Staging verweigerte fehlende und leere Zugangsdaten.

- [Erstes erfolgreiches Staging-Deployment](https://github.com/NeloBorcram/Jausi/actions/runs/51227964781): vollständige CI, Artefakt, HTTPS und Zugriffsschutz. Manueller Browserzugriff erfolgreich.
- Getrennte PostgreSQL-Volumes nachgewiesen; Produktions-JAR stimmt mit `app.jar.last-good` überein. Flyway-Migrationen zwischen Produktion und Staging sind identisch.
- 2,6 GiB verfügbarer RAM bei laufenden Stacks; keine Lastmessung unter Nutzerverkehr oder mit Keycloak.

**Produktionswechsel am 23.12.2026:** Manuel bestätigte die Teamfreigabe für den Wechsel und Rückweg. Promotion, Rollback auf `legacy` und erneute Promotion waren erfolgreich; jede Aktion sicherte die Produktionsdatenbank und prüfte HTTPS. Die Auslieferungsnachweise stehen in [#342](https://github.com/NeloBorcram/Jausi/issues/342). Das bisherige und das neue JAR hatten dieselbe Prüfsumme; ein Rollback zwischen unterschiedlichen JAR-Inhalten bleibt zu testen.

**Noch zu prüfen:** Persistenz der Staging-Testdaten über eine erneute Auslieferung, Ablehnung ungetesteter Promotion, Rollback mit unterschiedlichen kompatiblen Artefakten und verweigerter Rollback bei geänderten Migrationen. Einschränkungen der SSH-Benutzer und Fehlerzustände auch am VPS testen. Lokale Simulation ersetzt diese Abnahme nicht. Weitere Abnahme: [T20](teamfragen.md#offen).
