# Staging und Release-Promotion

**Kurzfassung:** Die beiden Compose-Projekte behalten eigene Datenbanken. Nach Review und Merge auf main wird der getestete Release automatisch nach Staging übertragen. Produktion erhält erst auf manuellen Auftrag den gleichen Release. Grundlage: [ADR-0010](../adr/0010-staging-promotion.md), [#342](https://github.com/NeloBorcram/Jausi/issues/342).

## Einmalige Einrichtung (geplant)

1. Vor dem Umbau aktuelle Produktionssicherung und Health-Check durchführen. Verfügbaren RAM und Speicherplatz prüfen. Die bestehende Produktionsumgebung und ihr Datenbank-Volume nicht neu anlegen.
2. In easyname ausschließlich einen A-Eintrag für `app-staging` auf die VPS-IPv4 anlegen. Den Eintrag für `app`, die Root-Domain und Mail-Einträge unverändert lassen.
3. Separaten Staging-Deployment-Schlüssel erzeugen: `ssh-keygen -t ed25519 -N '' -f ~/.ssh/jausi-stage-deploy`. Der bestehende Produktionsschlüssel wird weiterverwendet, aber an die neue Produktionsanweisung gebunden.
4. Eine private YAML-Datei außerhalb des Repos anlegen: `jausi_deploy_public_key` (bestehend), `jausi_stage_public_key`, `staging_http_user` und `staging_http_password_hash`. Den bcrypt-Hash interaktiv mit `sudo docker run --rm -it caddy:2-alpine caddy hash-password` erzeugen. Das Zugangskennwort sicher an die Testenden weitergeben.
5. Playbook erst nach Review des Proxy-Umbaus mit dem vorhandenen [Admin-Inventar](netcup-vps.md#vps-einrichten) ausführen:

   ```bash
   ansible-playbook -i ~/jausi-netcup.ini infra/netcup/bootstrap-staging.yml -e @~/jausi-staging-private.yml
   ```

   Es erstellt separate Datenbank-Zugangsdaten, das Proxy-Netz und die eingeschränkten SSH-Kommandos. Caddy wird validiert und einmal neu erstellt; HTTPS kann kurz ausfallen. Die laufende Produktions-App und Datenbank werden nicht neu erstellt.
6. GitHub **Settings → Environments**: `netcup-staging` (ohne manuelle Freigabe) und `netcup-production` (mit Review-Freigabe, sofern verfügbar) nur für main zulassen. Je Environment die Variablen `NETCUP_VPS_HOST` und `NETCUP_SSH_KNOWN_HOSTS` mit geprüftem Hostschlüssel setzen. Die getrennten privaten Schlüssel jeweils als Secret `NETCUP_SSH_KEY` hinterlegen. Branch-Schutz nach [GitHub-Ablauf](github-workflow.md#schutz-für-main-aktivieren) prüfen.
7. Erst danach die Repository-Variable `NETCUP_STAGING_ENABLED` auf `true` setzen. App CI auf main starten. Staging muss über HTTPS gesund und ohne zusätzliches Kennwort gesperrt sein. Testkonto anlegen, Daten speichern und nach einer erneuten Staging-Auslieferung wieder prüfen.

## Betrieb und Promotion

- Staging: `/opt/jausi-staging`, eigene Datenbank und private Zugangsdaten. Nur Testdaten, kein Import von Produktionsdaten. Keine Datenbank-Ports am Host.
- Produktion: `/opt/jausi-netcup`. Caddy ist der einzige gemeinsame Dienst. Das separate Edge-Netz verbindet ihn nur mit der Staging-App.
- Nach erfolgreicher CI und Staging-Test: **Actions → Promote or roll back Jausi production → Run workflow → main**. Aktion `promote`, exakten Commit aus der Staging-Zusammenfassung eingeben. Die Prüfsumme des geprüften CI-Artefakts muss mit der aktuellen Staging-Datei übereinstimmen.
- Die Produktionsdatei `release.current` nennt den laufenden Commit und die Prüfsumme. Eine Sicherung erfolgt vor jeder Änderung.
- Zum Rückweg denselben Workflow mit `rollback` und dem **aktuell produktiven** Commit ausführen. Die vorige geprüfte JAR wird nur bei unveränderten Migrationen übernommen; der Datenbestand bleibt erhalten. Auch dann können fachliche Änderungen inkompatibel sein. Bei geänderten Migrationen manuell prüfen; keine automatische Wiederherstellung.
- Bei fehlgeschlagener inkompatibler Migration bleibt die vorige JAR erhalten. Die App bleibt gestoppt, falls die vorherige Version nicht sicher startbar ist. Mit [Sicherung und Wiederherstellung](netcup-vps.md#sicherung-und-wiederherstellung) fortfahren. Niemals blind ein altes Backup einspielen.

## Feature Flags und Ressourcen

Die Dateien `app.env` bleiben je Umgebung auf dem VPS. Nach AUTH-15 können die dort definierten Flags verschieden konfiguriert werden. Bis dahin bewirken Flag-Variablen keine Freigabe. Datenbank, Secrets und Rechte bleiben von Flags unabhängig. Geänderte Container-Umgebung benötigt ein kontrolliertes Neuerstellen:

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

Ein späteres Deployment startet Staging wieder. Die Upload-Grenze schützt den Speicher; bei weniger als 1,4 GB verfügbarem RAM wird eine gestoppte Staging-Instanz nicht automatisch gestartet. Die Grenzen am VPS messen. Keycloak-Instanzen, Identity-Datenbanken und externe Backups folgen mit der [Auth-Epic](https://github.com/NeloBorcram/Jausi/issues/320). Noch kein produktiver Identitätswechsel.

## Abnahme vor Freigabe

Staging- und Produktionsdaten getrennt prüfen; Produktions-Promotion ohne Staging ablehnen. Einen kompatiblen Release zurücknehmen; Rollback bei geänderten Migrationen verweigern. Proxy, SSH-Beschränkung, Backups, Fehlerzustände und Systemressourcen real testen. Lokale Simulation ersetzt diese Abnahme nicht.
