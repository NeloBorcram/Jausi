---
status: "vorgeschlagen"
datum: "2026-12-23"
entscheidende: []
einbezogen: ["Manuel"]
informiert: []
---

# ADR-0013: Privilegierter Zugriff und Notfallzugang

Administrationszugang zum Identity Provider und erhöhte App-Rechte bleiben getrennt. Beide benötigen eine überprüfte Mehrfaktor-Anmeldung. Der Notfallzugang ist lokal und unabhängig von Google.

## Kontext und Fragestellung

Auch ohne Google bleibt die Keycloak-Administration erreichbar. Ein kompromittiertes Passwort darf keine erhöhten App-Rechte eröffnen ([ADR-0009](0009-keycloak-identitaet.md), NFR-06, #331, #369).

## Entscheidungskriterien

- Keine öffentlichen Administrationsrouten und keine Umgehung der TLS-Prüfung.
- Unabhängiger Notfallzugang mit eindeutigen Zugangsdaten und überprüftem Wiederherstellungsverfahren.
- Der Server prüft erhöhte Rechte und den zweiten Faktor bei jeder privilegierten Anfrage.

## Erwogene Optionen

| Option | Vorteile | Nachteile / Risiken |
| --- | --- | --- |
| Google oder gemeinsames Bootstrap-Konto | Wenig Einrichtungsaufwand | Externe Abhängigkeit, schwache Nachvollziehbarkeit |
| Lokaler Notfallzugang im Master-Realm mit privatem Browserzugriff | Unabhängig, keine öffentliche Admin-Route | Zusätzlicher Wiederherstellungstest und sichere Verwahrung |
| Nur CLI mit Passwort | Einfacher Tunnel entfällt | Keine verlässliche Mehrfaktor-Anmeldung |

## Entscheidung und Begründung

Empfohlen wird ein lokales Notfallkonto im Master-Realm ohne App- oder Google-Verknüpfung. Browserzugriff nur über kurzlebigen privaten SSH-Tunnel mit gültigem TLS-Zertifikat. Der öffentliche Proxy bleibt unverändert.

OWNER, ADMIN, MODERATOR und DEV benötigen einen frischen lokalen OTP-Nachweis, auch bei Google-Anmeldung. Der validierte ID-Token enthält `acr="2"`, `otp` im `amr`-Array und ganzzahliges `auth_time` (Alter 0–300 Sekunden). Der IdP bestätigt Rollen aktuell; fehlende oder widersprüchliche Nachweise sperren den Zugriff.

Nur tatsächlich ausgeführte lokale OTP-Prüfung zählt, keine statischen Mapper oder Google-Angaben. Die geplante erneute Anmeldung fordert `prompt=login`, `max_age=0` und `acr_values=2` an. Die Anforderung allein ist kein Nachweis.

## Folgen

- Normalansicht unterdrückt Sitzungsprivilegien. Rückkehr nur mit frischer MFA und aktuellen IdP-Rollen; keine Rollenvergabe. Kontomenü: ungecachter Sitzungsstatus, nur bei aktiver Admin-Konsole.

- Erhöhte App-Funktionen bleiben bis zur bestätigten Abnahme deaktiviert.
- Jeder Umgebung zugeordnetes Passwort und OTP getrennt verwahren. Notfallzugang regelmäßig prüfen; keine Nutzung im Tagesbetrieb.
- Das Bootstrap-Konto erst nach erfolgreicher privater Mehrfaktor-Anmeldung und überprüftem Wiederherstellungsweg entfernen.
- Die Produktions-Umschaltung bleibt ein eigener Freigabeschritt.

## Bestätigung

1. Im öffentlichen HTTPS-Zugang liefern Admin- und Master-Realm-Routen weiterhin 404.
2. Im privaten Tunnel ein neues lokales Konto ohne Admin-Rechte erzeugen. OTP registrieren und mit frischer Sitzung testen.
3. Erst nach geprüfter Erzwingung von OTP und nachgewiesenem Wiederherstellungsweg die Master-Realm-Rolle `admin` zuweisen.
4. Eine neue private Sitzung mit dem permanenten Konto prüfen. Ein falscher oder fehlender zweiter Faktor muss scheitern.
5. Bootstrap-Zugang entfernen und erneut den permanenten Zugang testen. Temporäre Admin-Tokens und Tunnel schließen.

## Durchführung in Staging

Nach Freigabe und Backup, nur Staging.

- Mit `kcadm.sh config credentials` lokal im Container am Master-Realm anmelden. Die temporäre Konfiguration unter `/tmp/jausi-kcadm/config` mit Modus 600 verwahren. Das Passwort nur am interaktiven Prompt eingeben.
- `sudo python3 infra/identity/prepare-staging-owner.py` erzeugt das vorbereitete Konto ohne Admin-Rolle. Das Passwort aus dem Vault eingeben.
- `sudo --preserve-env=SSH_CONNECTION python3 infra/identity/prepare-staging-app-roles.py` legt fehlende Jausi-Clientrollen nach Backup an. Keine Zuordnung zu Konten oder Gruppen; ID-Token-Rollenmapper und MFA separat prüfen.
- `sudo bash infra/identity/staging-admin-tunnel.sh` startet den privaten TLS-Proxy und hält die Release-Sperre. In einem zweiten SSH-Fenster mit `ssh -N -L 127.0.0.1:443:PROXY_IP:443` und dem bisherigen VPS-Login weiterleiten.
- Isolierte Chromium-Instanz: Name über `--host-resolver-rules="MAP auth-staging.jausi.at 127.0.0.1"` abbilden. DNS und Zertifikatsprüfung unverändert lassen.
- Unter `https://auth-staging.jausi.at/admin/master/console/` mit getrennten Browsersitzungen die Einrichtung und Erzwingung von OTP prüfen. Erst dann Admin-Rechte vergeben.
- Nach Abschluss private Browserfenster und SSH-Weiterleitung schließen, im ersten Terminal Enter drücken. Nach einem Verbindungsabbruch gegebenenfalls den Container `jausi-staging-private-admin` gezielt entfernen. Temporäre CLI-Konfiguration löschen.

Nach Freigabe und Backup `sudo --preserve-env=SSH_CONNECTION python3 infra/identity/grant-staging-app-role.py` verwenden. Es vergibt OWNER an ein eindeutig verifiziertes Konto mit lokalem OTP. App-Funktionen bleiben deaktiviert; MFA-Abnahme und Live-Rollenzugriff sind Pflicht.

Wiederherstellung der getrennten Identity-Datenbank testen. Für offizielles Bootstrap-Recovery alle Keycloak-Instanzen der Umgebung stoppen. Temporären Recovery-Zugang entfernen.

## App-MFA in Staging einrichten

1. Staging-Backup prüfen (`sudo python3 infra/identity/backup.py staging`). Private Konfiguration dokumentieren; bisherige Flow-Bindungen und Mapper für Rückweg sichern. Änderungen unter Release-Sperre ausschließlich im Realm `jausi`.
2. Im privaten Admin-Zugang unter Authentication einen eigenen Browser-Flow auf Basis der bestehenden Anmeldung vorbereiten. Primäranmeldung erhalten. Bedingten Unterflow mit verpflichtender LoA-Bedingung (Stufe 2, Max Age 300) und verpflichtendem OTP-Formular ergänzen.
3. Separaten Google-Post-Login-Flow mit gleicher LoA/OTP-Struktur einrichten; First Broker Login, E-Mail-Prüfung und bestehende Kontoverknüpfung unverändert lassen. Nur im erfolgreichen lokalen OTP-Schritt `default.reference.value=otp` und `default.reference.maxAge=300` setzen.
4. Client `jausi`: Browser-Flow binden, bei Bedarf Default ACR 2 nur im Wartungsfenster einstellen (betrifft alle Anmeldungen). ACR- und AMR-Mapper jeweils einmal in einem Default-Scope oder direkt auf dem Client aktivieren, ID-Token einschließen. Clientrollen-Mapper mit `sudo --preserve-env=SSH_CONNECTION python3 infra/identity/prepare-staging-role-mapper.py` vorbereiten, nach Schließen des Tunnels. Keine Rollenzuweisung.
5. Tunnel schließen; private CLI anmelden. `sudo --preserve-env=SSH_CONNECTION python3 infra/identity/check-staging-app-roles.py` prüft Rollen und Mapper lesend. `sudo python3 infra/identity/check-staging-privileged-mfa.py` prüft die Mehrfaktorkonfiguration. Beide ersetzen keinen Anmeldenachweis.
6. Mit Live-Rollenprüfung und Testrolle bei deaktivierter Konsole lokal sowie über Google anmelden. Tatsächliches OTP eingeben; `/api/auth/permissions` muss die Testrolle liefern. Ohne oder mit falschem OTP, nach 300 Sekunden und nach Rollenentzug darf sie nicht erscheinen.
7. Nur Status, Rolle und Zeit dokumentieren; keine Tokens, Cookies oder OTP-Werte. Testwert zurücksetzen. Bei Abweichung Schalter auslassen und Konfiguration wiederherstellen. CLI-Kontext entfernen.

## Erneute Prüfung und Referenzen

Bei Wechsel von Provider, OTP-Methode oder Recovery-Verfahren erneut prüfen.

- [Keycloak: Wiederherstellung des Administrationszugangs](https://www.keycloak.org/server/bootstrap-admin-recovery)
- [Keycloak: Admin Guide](https://www.keycloak.org/docs/latest/server_admin/)
- [Keycloak: Reverse Proxy](https://www.keycloak.org/server/reverseproxy)
- [Keycloak: Protocol Mappers](https://www.keycloak.org/admin-api/protocol-mappers)
