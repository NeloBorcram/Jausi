---
status: "vorgeschlagen"
datum: "2026-12-24"
entscheidende: []
einbezogen: ["Manuel"]
informiert: []
---

# ADR-0024: Mobiler Betrieb über GitHub Actions

## Kontext und Fragestellung

Manuelle SSH-Aufträge erschweren Statusprüfung, Sicherung und Staging-Auslieferung ([ADR-0010](0010-staging-promotion.md), NFR-06). Die Produktionsfreigabe und privilegierte Identität bleiben getrennt ([ADR-0013](0013-privilegierte-identitaet.md)).

## Entscheidungskriterien

- Kein allgemeiner Root- oder SSH-Zugang aus GitHub.
- Keine persönlichen Zugangsdaten, Rohlogs oder Sicherungsdateien in Actions.
- Staging-Auslieferung ohne manuell kopierte Produktionsrevision.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| SSH manuell | Kein weiterer Schlüssel | Desktop nötig, Eingabefehler |
| Beschränkter Operations-Schlüssel mit festen Aktionen | Mobil, nachvollziehbar, geringer Aufwand | Einmalige Installation und Schlüsselrotation |
| Privates separates Operations-Repository | Eigene Zugriffsgrenze | Zweites Repository, zusätzlicher Dispatch-Token |

## Entscheidung und Begründung

Empfohlen wird ein manueller Workflow auf main mit eigener GitHub-Umgebung und ausschließlich dem Betreiber als Reviewer. Der beschränkte Operations-Schlüssel und das Aktivierungs-Secret liegen nur in dieser Umgebung. Ein Repository-Secret oder eine Repository-Variable ist keine Betreiberfreigabe. Main-Schutz und Environment-Regeln sind vor Aktivierung zu prüfen. Bei unzureichendem Repository-Vertrauen bleibt die Umgebung aus; ein privates Repository ist die Alternative.

Die erste Ausbaustufe erlaubt Status, bereinigte Staging-Diagnose, Staging-Sicherung und den Auftrag an die bestehende Release-CI. Die Produktionsbaseline wird anhand der installierten, geprüften Release-Datei ermittelt. Es gibt keine Produktionsmutation, keine freie Befehlsausführung und keine direkte Rollenvergabe.

## Folgen

- Root-eigene Helfer werden einmalig aus einem geprüften Checkout installiert. Der Schlüssel darf ausschließlich den festen Dispatcher starten.
- Die bestehende vollständige Release-CI bleibt verbindlich. Der Operations-Lauf verlinkt den separaten CI-Lauf.
- Der Runner prüft Antwortfelder und Datentypen vor der Veröffentlichung. Ungültige Antworten brechen ohne Rohdaten im Bericht ab.
- Eine spätere Identity-Konfiguration benötigt einen getrennten privaten Dienstzugang, feste Aktionen und eine eigene Abnahme. Keine Bootstrap-Passwörter in Actions.
- Die App-Owner-Freigabe und MFA-Vorgaben werden nicht verändert.

## Bestätigung

Nur zugelassene Aktionen ausführen. Unbekannte Eingaben, Shell-Befehle, fremde Akteure und Branches müssen scheitern. Die Staging-Sicherung muss die Produktionsdaten unangetastet lassen. Den tatsächlichen Release-Auftrag und die Staging-Abnahme am VPS prüfen. Keine Aktivierung vor Review und Betreiberfreigabe.

Lokale Grenztests: `test_mobile_operations.py`, `test_operations_result.py`, `test_operations_workflow.py`.

## Erneute Prüfung und Referenzen

Bei Änderung der Repository-Mitwirkenden, SSH-Schlüssel, privilegierten Identity-Aktionen oder Produktionsfreigaben neu prüfen. [GitHub Environments](https://docs.github.com/en/actions/concepts/workflows-and-actions/deployment-environments).

## Einrichtung nach Freigabe

1. In GitHub die Umgebung `netcup-operations` anlegen. Nur main erlauben, den Betreiber als einzigen Pflicht-Reviewer setzen, eigene Freigabe zulassen und Admin-Bypass deaktivieren. Schutz von main prüfen. Ohne diese Regeln keine Aktivierung.
2. Einen neuen Ed25519-Schlüssel ausschließlich für Operations erzeugen. Den privaten Schlüssel ohne Passphrase via sicherem Kanal als Environment-Secret `NETCUP_OPERATIONS_SSH_KEY` hinterlegen. Keine Wiederverwendung des VPS-Admin-, Staging- oder Produktionsschlüssels. Nur den öffentlichen Schlüssel auf den VPS übertragen.
3. Environment-Variablen `NETCUP_VPS_HOST` und `NETCUP_SSH_KNOWN_HOSTS` aus der geprüften Staging-Konfiguration übernehmen. Keinen unbekannten Hostschlüssel akzeptieren.
4. Auf dem VPS als `jausi-admin` im geprüften Checkout ausführen (`sudo` verlangt das VPS-Passwort):

   ```bash
   sudo python3 infra/netcup/install-operations.py "$HOME/jausi-ops.pub"
   ```

   Der Installer richtet ein eigenes gesperrtes Unix-Konto und nur einen erzwungenen SSH-Befehl ein. Er ersetzt dessen Operations-Schlüssel bei erneutem Aufruf. Er startet keine Container neu.
5. Im Environment `netcup-operations` das Secret `NETCUP_OPERATIONS_ENABLED` ausdrücklich auf `false` setzen, bevor der neue Workflow gemergt wird. Das Secret nicht löschen oder auf Repository-Ebene anlegen. Eine vorhandene Repository-Variable `JAUSI_OPERATIONS_ENABLED` bleibt auf `false`; der neue Workflow wertet sie nicht aus. Prüfen, dass `jausi-ops` nur den erzwungenen Schlüssel und genau den festen sudo-Befehl ohne Argumente besitzt. Passwort-Anmeldung und SSH-Weiterleitung müssen gesperrt sein. Andere Akteure und Branches müssen scheitern. Nur nach ausdrücklicher Betreiberfreigabe das Environment-Secret auf `true` setzen. Der Workflow prüft es nach der Environment-Freigabe vor Checkout und SSH.
6. Im mobilen Browser: Actions → Jausi Operations → Run workflow → main. Zuerst `status`, dann `diagnostics`, `backup-staging` und `deploy-staging` einzeln abwarten. Neue Aufträge können wartende Aufträge ersetzen. Nur die letzte Aktion löst einen Release-CI-Lauf aus. Sie wartet auf dessen öffentliche Staging-Abnahme. Abbruch des Elternlaufs widerruft keinen bereits ausgelösten CI-Auftrag.

Notfall: Environment-Aktivierungs-Secret auf `false` setzen und laufende Aufträge prüfen. Bei einem Sicherheitsvorfall den Operations-Schlüssel auf dem VPS widerrufen. Das Aktivierungs-Secret nicht löschen. Bestehende Release-Schlüssel und Daten bleiben erhalten.
