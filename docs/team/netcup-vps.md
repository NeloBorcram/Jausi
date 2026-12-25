# Jausi auf netcup bereitstellen

Betriebsanleitung zum [ADR-0008](../adr/0008-netcup-hosting.md). Die Instanz verwendet einen eigenen VPS und eine leere PostgreSQL-Datenbank. Azure, GitHub Pages und Render werden von diesem Ablauf unabhängig betrieben.

## Bestellung

- [VPS Lite 1 G12.5s, IPv4 + IPv6, 6 Monate](https://www.netcup.com/en/server/vps/vps-lite-1-g12.5s-iv-6m), x86, 2 vCores, 4 GB RAM, 80 GB SSD.
- Land Österreich wählen. Der Anbieter zeigt 5,86 € monatlich bei 19 % USt. an. Österreichischen Gesamtpreis, Zahlungsintervall und Laufzeit im Warenkorb prüfen.
- Als Betriebssystem Ubuntu Server 24.04 LTS (amd64) im Server Control Panel auswählen. Bei einem eigenen Image muss das Ubuntu-Repository Universe aktiv sein.
- Domain, zusätzliche IPs und Panel-Lizenzen sind für dieses Setup überflüssig. `jausi.at` bleibt bei easyname.
- **Standort:** Nürnberg, Deutschland.
- **Auftragsverarbeitung:** Vertrag mit netcup seit 22.12.2026. Angegebene Daten: Kontakt, Anmeldung, Verkehrsdaten, Rezepte mit Zutaten und Vorrat, gewählter Avatar; keine besonderen Kategorien nach Art. 9 DSGVO. Kommen neue Datenarten dazu, den Vertrag anpassen.

## VPS einrichten

1. Im Server Control Panel den SSH-Hostschlüssel über die Serverkonsole prüfen. Auf dem Server zeigt `ssh-keygen -lf /etc/ssh/ssh_host_ed25519_key.pub` den Fingerabdruck. SSH-Zugang zuerst mit dem eigenen Schlüssel und einem sudo-fähigen Adminkonto prüfen. Danach SSH-Anmeldung per Passwort und direkte Root-Anmeldung deaktivieren. Vor dem Schließen des vorhandenen SSH-Fensters eine zweite Anmeldung testen.
2. Lokal unter Linux oder WSL Ansible installieren. Das Playbook installiert den öffentlichen Deployment-Schlüssel und bindet ihn an das Release-Skript.
3. Das Schlüsselpaar mit `ssh-keygen -t ed25519 -N '' -f ~/.ssh/jausi-netcup-deploy` anlegen. Ein lokales Inventar mit der Gruppe `jausi` unter `~/jausi-netcup.ini` anlegen. IP und Adminnamen ersetzen und die privaten Schlüssel außerhalb des Repos aufbewahren.

```ini
[jausi]
jausi-vps ansible_host=VPS_IPV4 ansible_user=VPS_ADMIN
```

```bash
ansible-playbook -i ~/jausi-netcup.ini infra/netcup/bootstrap.yml \
  -e "jausi_deploy_public_key='$(cat ~/.ssh/jausi-netcup-deploy.pub)'"
```

Falls sudo ein Passwort verlangt, `--ask-become-pass` anhängen. Ansible richtet Docker, Firewall, Sicherheitsupdates und das Deployment-Konto ein. Das PostgreSQL-Passwort wird einmalig auf dem VPS erzeugt. Ein erneuter Lauf bewahrt das Passwort und die Datenbank.

## DNS und GitHub

1. In easyname unter **jausi.at → DNS** einen A-Eintrag für den Namen `app` mit der VPS-IPv4 anlegen. Vor dem Eintragen prüfen, ob `app` bereits verwendet wird. Die Root-Domain, Mail-Einträge und andere Subdomains bleiben unangetastet. Nur bei getesteter IPv6-Erreichbarkeit einen passenden AAAA-Eintrag setzen.
2. In GitHub unter **Settings → Environments** das Environment `netcup-production` anlegen und Deployments auf `main` beschränken. Als einzigen Pflicht-Reviewer Manuel eintragen, eigene Freigabe zulassen und Admin-Bypass deaktivieren.
3. Im Environment die Variablen `NETCUP_VPS_HOST` mit der VPS-IPv4 und `NETCUP_SSH_KNOWN_HOSTS` mit der geprüften Hostschlüsselzeile im Format `VPS_IPV4 ssh-ed25519 SCHLÜSSEL` hinterlegen. Den privaten Deployment-Schlüssel als Secret `NETCUP_SSH_KEY` hinterlegen. Den Hostschlüssel anhand der Serverkonsole verifizieren.
4. Der neue Ablauf nach Review und Merge auf main steht in [Staging und Release-Promotion](staging-release.md). Erst nach dessen Einrichtung die neue Pipeline aktivieren.

## Abnahme und Betrieb

- Auf `https://app.jausi.at/login?returnTo=/recipes&expired=1` die Anmeldung prüfen. Mit einem Testkonto einen Vorratseintrag speichern, die App neu starten und den Eintrag erneut aufrufen. Vor Aufnahme echter Nutzerdaten gelten die Vorgaben aus [NFR-06](../requirements.md).
- Logs auf dem VPS mit `cd /opt/jausi-netcup` und `sudo docker compose logs --tail=100 app postgres caddy` prüfen. Den Rückweg und die Prüfungen regelt [Staging und Release-Promotion](staging-release.md#betrieb-und-promotion).

## Protokolle

Protokolle von App, Datenbank, Proxy und Server können IP-Adressen enthalten und bleiben höchstens 14 Tage. Das Playbook stellt das ein; für die Container gilt es ab dem nächsten Deployment, das sie dafür einmal neu anlegt (kurzer Ausfall). Die Frist prüfen: `systemd-analyze cat-config systemd/journald.conf`.

## Sicherung und Wiederherstellung

Bei bestehenden VPS nur die Backup-Aufgaben aus dem geprüften Checkout ausführen; kein erneuter vollständiger Bootstrap nötig. Das installiert beide Hilfsskripte und den Timer.

```bash
ansible-playbook -i ~/jausi-netcup.ini infra/netcup/bootstrap.yml --tags backups --ask-become-pass
sudo systemctl start jausi-backup.service
systemctl list-timers jausi-backup.timer
```

Für lokale Ansible-Ausführung auf dem VPS siehe [Staging](staging-release.md#einmalige-einrichtung).

- **Wann:** Produktion täglich um 4 Uhr (Europe/Vienna) und vor jeder Promotion oder Rückkehr. Staging sichert vor weiteren Deployments. Fehler brechen das jeweilige Deployment ab.
- **Was:** die Datenbank ohne Sitzungen, unter `/opt/jausi-netcup/backups`. Alles andere liegt in Git oder wird neu erzeugt.
- **Wie lange:** 7 Tage. Ältere löscht erst die nächste erfolgreiche Sicherung. Unter 2 GB freiem Platz bricht sie ab.
- **Fehler finden:** `systemctl status jausi-backup` und `journalctl -u jausi-backup`. Eine automatische Meldung gibt es noch nicht.

```bash
sudo ls -l /opt/jausi-netcup/backups
sudo jausi-restore test backups/jausi-ZEITPUNKT.dump
sudo jausi-restore live backups/jausi-ZEITPUNKT.dump
```

`test` prüft die Datei in einer eigenen temporären Datenbank; die Live-Daten bleiben unverändert. Vorher sicherstellen, dass keine bestehende Datenbank `jausi_restore` vorhanden ist. Auf einem bestehenden VPS ohne installierten Restore-Helfer den geprüften Checkout verwenden: `sudo bash infra/netcup/restore.sh test backups/jausi-ZEITPUNKT.dump`. `live` ersetzt nach einer Rückfrage die Daten und startet die App neu. Der alte Stand bleibt als Datenbank `jausi_before_…` erhalten und muss später von Hand gelöscht werden. Seit der Sicherung gelöschte Konten sind danach wieder da und müssen erneut gelöscht werden.

**Identity-Timer (Vorschlag):** Produktion 04:15, Staging 04:30. Vor Aktivierung [Identity-Wartung](identity.md#wartung) beachten.

**Offen:** Die Sicherungen liegen auf demselben Server und schützen nicht vor dessen Ausfall. Dafür braucht es eine verschlüsselte Kopie auf einem zweiten Rechner in der EU.
