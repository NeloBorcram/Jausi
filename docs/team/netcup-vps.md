# Jausi auf netcup bereitstellen

Betriebsanleitung zum [ADR-0008](../adr/0008-netcup-hosting.md). Die Instanz verwendet einen eigenen VPS und eine leere PostgreSQL-Datenbank. Azure, GitHub Pages und Render werden von diesem Ablauf unabhängig betrieben.

## Bestellung

- [VPS Lite 1 G12.5s, IPv4 + IPv6, 6 Monate](https://www.netcup.com/en/server/vps/vps-lite-1-g12.5s-iv-6m), x86, 2 vCores, 4 GB RAM, 80 GB SSD.
- Land Österreich wählen. Der Anbieter zeigt 5,86 € monatlich bei 19 % USt. an. Österreichischen Gesamtpreis, Zahlungsintervall und Laufzeit im Warenkorb prüfen.
- Als Betriebssystem Ubuntu Server 24.04 LTS (amd64) im Server Control Panel auswählen. Bei einem eigenen Image muss das Ubuntu-Repository Universe aktiv sein.
- Domain, zusätzliche IPs und Panel-Lizenzen sind für dieses Setup überflüssig. `jausi.at` bleibt bei easyname.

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
2. In GitHub unter **Settings → Environments** das Environment `netcup-production` anlegen und Deployments auf `main` beschränken. Falls gewünscht, dort eine zusätzliche Review-Freigabe aktivieren.
3. Im Environment die Variablen `NETCUP_VPS_HOST` mit der VPS-IPv4 und `NETCUP_SSH_KNOWN_HOSTS` mit der geprüften Hostschlüsselzeile im Format `VPS_IPV4 ssh-ed25519 SCHLÜSSEL` hinterlegen. Den privaten Deployment-Schlüssel als Secret `NETCUP_SSH_KEY` hinterlegen. Den Hostschlüssel anhand der Serverkonsole verifizieren.
4. Nach Review und Merge auf `main` den [Release-Test](github-workflow.md#release-test) auf `main` starten und auf Grün warten. Danach **Actions → Deploy Jausi to netcup → Run workflow → main** starten. Der Lauf lädt das Artefakt aus dem Release-Test. Ist es abgelaufen oder kam ein Commit dazu, den Release-Test erneut starten.

## Abnahme und Betrieb

- Auf `https://app.jausi.at/login?returnTo=/recipes&expired=1` die Anmeldung prüfen. Mit einem Testkonto einen Vorratseintrag speichern, die App neu starten und den Eintrag erneut aufrufen. Vor Aufnahme echter Nutzerdaten gelten die Vorgaben aus [NFR-06](../requirements.md).
- Logs auf dem VPS mit `cd /opt/jausi-netcup` und `sudo docker compose logs --tail=100 app postgres caddy` prüfen. Bei einem fehlgeschlagenen Release bleibt die zuletzt intern geprüfte JAR als `app.jar.last-good` erhalten. Vor einem Rollback auf diese Datei die Kompatibilität mit bereits ausgeführten Flyway-Migrationen prüfen.
- Vor öffentlicher Nutzung eine tägliche externe, EU-basierte Sicherung mit Zugriffsschutz und eine Wiederherstellungsprobe einrichten. Die automatische externe Sicherung braucht ein separates Ziel und wird von diesem Playbook nicht eingerichtet. Den Dump vom getrennten Sicherungsrechner aus abrufen und regelmäßig mit `pg_restore` in einer separaten PostgreSQL-Instanz prüfen.

```bash
umask 077
ssh VPS_ADMIN@VPS_IPV4 'cd /opt/jausi-netcup && sudo -n docker compose exec -T postgres pg_dump -U jausi -Fc jausi' > jausi.dump
```
