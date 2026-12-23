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

Keycloak ist der Identity Provider ([ADR-0009](0009-keycloak-identitaet.md)). Ein Ausfall des Google-Zugangs darf die Administration nicht verhindern. Ein kompromittiertes Passwort darf keine erhöhten App-Rechte eröffnen (NFR-06, Issues #331 und #369).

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

Empfohlen wird ein lokales, ausschließlich administratives Notfallkonto im Master-Realm. Es ist kein App-Konto und hat keine Google-Verknüpfung. Der Browserzugriff erfolgt über einen kurzlebigen privaten SSH-Tunnel mit gültigem TLS-Zertifikat. Die öffentliche Proxy-Konfiguration bleibt unverändert.

Für App-Rollen OWNER, ADMIN, MODERATOR und DEV ist ein frischer lokaler OTP-Nachweis erforderlich, auch für Google-Anmeldungen. Der Backend-Vertrag verlangt einen validierten ID-Token mit `acr` gleich `"2"`, einem `amr`-Array mit `"otp"` und ganzzahligem `auth_time`. Das Alter liegt zwischen null und 300 Sekunden. Die Rollen müssen aktuell beim Identity Provider bestätigt sein. Fehlende oder widersprüchliche Nachweise verweigern den Zugriff.

Der zweite Faktor muss aus einer tatsächlich ausgeführten lokalen OTP-Prüfung stammen. Statische Mapper, Rollenzuweisungen und Angaben des vorgeschalteten Google-Kontos sind kein Nachweis. Die erneute Anmeldung fordert `prompt=login`, `max_age=0` und `acr_values=2` an. Die Anforderung allein ist kein Nachweis.

## Folgen

- Normalansicht unterdrückt erhöhte Rollen für folgende Anfragen derselben Sitzung. Die Rückkehr erfordert frische MFA und aktuelle IdP-Rollen; keine Rollenvergabe.

- Bis zur bestätigten Umsetzung bleiben erhöhte App-Funktionen deaktiviert.
- Jeder Umgebung zugeordnetes Passwort und OTP getrennt verwahren. Notfallzugang regelmäßig prüfen; keine Nutzung im Tagesbetrieb.
- Das Bootstrap-Konto erst nach erfolgreicher privater Mehrfaktor-Anmeldung und überprüftem Wiederherstellungsweg entfernen.
- Die Produktions-Umschaltung bleibt ein eigener Freigabeschritt.

## Bestätigung

1. Im öffentlichen HTTPS-Zugang liefern Admin- und Master-Realm-Routen weiterhin 404.
2. Im privaten Tunnel ein neues lokales Konto ohne Admin-Rechte erzeugen. OTP registrieren und mit frischer Sitzung testen.
3. Erst nach geprüfter Erzwingung von OTP und nachgewiesenem Wiederherstellungsweg die Master-Realm-Rolle `admin` zuweisen.
4. Eine neue private Sitzung mit dem permanenten Konto prüfen. Ein falscher oder fehlender zweiter Faktor muss scheitern.
5. Bootstrap-Zugang entfernen und erneut den permanenten Zugang testen. Temporäre Admin-Tokens und Tunnel schließen.
6. In Staging die ID-Token-Nachweise nach lokaler Anmeldung, Google-Anmeldung, fehlendem OTP und gealterter Sitzung prüfen. Rollenentzug muss wirksam sein.

## Durchführung in Staging

Erst nach Freigabe und Backup ausführen. Die Hilfsprogramme ändern die Produktion nicht.

- Mit `kcadm.sh config credentials` lokal im Container am Master-Realm anmelden. Die temporäre Konfiguration unter `/tmp/jausi-kcadm/config` mit Modus 600 verwahren. Das Passwort nur am interaktiven Prompt eingeben.
- `sudo python3 infra/identity/prepare-staging-owner.py` erzeugt das vorbereitete Konto ohne Admin-Rolle. Das Passwort aus dem Vault eingeben.
- `sudo --preserve-env=SSH_CONNECTION python3 infra/identity/prepare-staging-app-roles.py` legt fehlende Jausi-Clientrollen nach Backup an. Keine Zuordnung zu Konten oder Gruppen; ID-Token-Rollenmapper und MFA separat prüfen.
- `sudo bash infra/identity/staging-admin-tunnel.sh` startet den privaten TLS-Proxy und hält die Release-Sperre. In einem zweiten SSH-Fenster mit `ssh -N -L 127.0.0.1:443:PROXY_IP:443` und dem bisherigen VPS-Login weiterleiten.
- Ein isoliertes Browserprofil verwenden. Mit Chromium lässt sich der Name über `--host-resolver-rules="MAP auth-staging.jausi.at 127.0.0.1"` abbilden. Die öffentliche DNS-Konfiguration nicht verändern und Zertifikatsprüfung nicht abschalten.
- Unter `https://auth-staging.jausi.at/admin/master/console/` mit getrennten Browsersitzungen die Einrichtung und Erzwingung von OTP prüfen. Erst dann Admin-Rechte vergeben.
- Nach Abschluss private Browserfenster und SSH-Weiterleitung schließen, im ersten Terminal Enter drücken. Nach einem Verbindungsabbruch gegebenenfalls den Container `jausi-staging-private-admin` gezielt entfernen. Temporäre CLI-Konfiguration löschen.

Für die erste App-Rolle nach Freigabe und Backup `sudo --preserve-env=SSH_CONNECTION python3 infra/identity/grant-staging-app-role.py` verwenden. Das Werkzeug vergibt nur die vorhandene Jausi-Clientrolle OWNER an ein eindeutig verifiziertes Konto mit lokalem OTP. Es aktiviert keine erhöhten App-Funktionen; MFA-Abnahme und Live-Rollenzugriff bleiben Pflicht.

Für die Wiederherstellung benötigen wir einen getesteten Export bzw. eine Sicherung der separaten Identity-Datenbank. Das offizielle Bootstrap-Recovery-Verfahren stoppt alle Keycloak-Instanzen. Einen temporären Recovery-Zugang anschließend wieder entfernen.

## Erneute Prüfung und Referenzen

Bei Wechsel des Identity Providers, der OTP-Methode oder des Recovery-Verfahrens erneut prüfen.

- [Keycloak: Wiederherstellung des Administrationszugangs](https://www.keycloak.org/server/bootstrap-admin-recovery)
- [Keycloak: Admin Guide](https://www.keycloak.org/docs/latest/server_admin/)
- [Keycloak: Reverse Proxy](https://www.keycloak.org/server/reverseproxy)
