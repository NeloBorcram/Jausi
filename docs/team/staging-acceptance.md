# Staging-Abnahme und Diagnose

Der Betriebscheck ergänzt [Identity-Abnahme](identity.md#abnahme-vor-produktivbetrieb) und [Produktionsbereitschaft](production-readiness.md). Er prüft feste Staging-Adressen per HTTPS, ohne Datenänderung, Kontoanlage oder Deployment.

## GitHub Actions

1. Der öffentliche Betriebscheck folgt der Staging-Auslieferung im selben serialisierten Release-Lauf; Produktion erfordert Erfolg. Erneut prüfen: **Staging - Acceptance smoke**, Branch `main`, zunächst ohne `with_basic`.
2. In der Zusammenfassung müssen App-Health und OIDC-Issuer erfolgreich sein. Der Proxy muss Browser- und API-Routen ohne HTTP Basic mit 401 ablehnen; Admin und Master-Realm mit 404. Die Browserprüfung umfasst auch Google-Broker-Routen, Abmeldung und Login-Aktionen.
3. Optional für die zweite Schutzschicht: GitHub-Environment `netcup-staging-smoke` anlegen und ausschließlich `main` zulassen. Darin die Secrets `STAGING_SMOKE_HTTP_USER` und `STAGING_SMOKE_HTTP_PASSWORD` aus dem Staging-Passwortmanager hinterlegen. Keine Produktions-, App- oder Keycloak-Zugangsdaten verwenden.
4. Im Release `protected_staging_smoke=true` wählen oder separat `with_basic` samt verifizierter Staging-Revision. Erst nach öffentlichem Erfolg; fehlende Secrets oder Fehler lassen den gewählten Check scheitern. Die Anmeldeseite muss erreichbar sein. Die geschützten API-Routen für Sitzung, Berechtigungen und Audit müssen ohne App-Sitzung den Fehlercode `UNAUTHENTICATED` liefern.

Fehlerhafte TLS-Zertifikate, unerwartete Antworten, Weiterleitungen und Netzfehler schlagen fehl. Es werden nur Status und Prüfergebnis protokolliert. Der automatische Repository-Test verwendet simulierte Antworten und benötigt weder Netzwerk noch Secrets.

## E-Mail-Konfiguration

Mit [privatem CLI-Kontext](identity.md#darstellung-in-staging) ausführen:

```bash
sudo python3 infra/identity/check-staging-mail-readiness.py
```

Prüft Realm, erforderliche Aktionen und SMTP ohne Versand. Linkablauf, neutrale Reset-Antworten und Zustellung separat testen. CLI-Kontext anschließend löschen.

## Fachliche Abnahme im Browser

Mit eigens eingerichteten Staging-Testkonten die Fälle aus der [Identity-Abnahme](identity.md#abnahme-vor-produktivbetrieb) durchführen. Für den Nachweis insbesondere:

| Fall | Durchführung und Beleg |
| --- | --- |
| Registrierung, Mail, Passwortreset | Nicht verifiziert: kein Zugriff. Link einmalig nutzen; danach mit neuem Passwort anmelden und alte Sitzung im zweiten Browser überprüfen. |
| Google | Nur bei aktivem Staging-Broker: neues Testkonto anmelden, erneut anmelden und dieselbe fachliche ID prüfen. Kollision ohne Nachweis darf keine Übernahme erlauben. |
| Migration | Testkonto mit Daten übernehmen; vorhandene ID und Daten prüfen. Auch Ersatzadresse und Ablehnung ohne gültigen Nachweis testen. |
| Abmeldung | In zwei Browsern anmelden, abmelden und Widerruf gemäß Zielverhalten prüfen. |
| Verwaltung | Ohne Rolle kein Zugriff. Falls freigegeben und aktiviert: Verwaltungsrechte, Mehrfaktor-Nachweis und Audit-Zugriff mit Testrollen prüfen. Schmale Displays (auch Firefox Android): suchen, blättern, Details öffnen. Bei neuer Suche oder fehlenden Rechten müssen Details verschwinden. Geladene Audit-Ereignisse nach Aktion, Ergebnis, Akteur- und Zielkonto-ID filtern. Rollen und Rechte prüfen, Beta-Testmail anfordern, Mitgliedschaft entziehen, ohne Mail erneut zuweisen; Zustellung separat protokollieren. Nach Sitzungsverlust verschwindet die Übersicht. |
| Kontolöschung | Nur freigegebene Funktion und entbehrliche Testkonten verwenden. Ein gesperrter Löschpfad gilt nicht als erfolgreiche Löschung. |

Revision, GitHub-Lauf, Szenarioname, Ergebnis und offene Abweichungen notieren. Keine E-Mail-Adressen, IDs, Sitzungsdaten, Links aus E-Mails oder Bildschirmfotos mit Personendaten ablegen.

Für die [Laufzeitfreigaben](staging-experience.md) gilt eine separate Abnahme.

## Diagnose auf dem VPS

Nur Staging-Container abfragen. Die folgenden Befehle zeigen Status und Anzahlen, keine Logzeilen:

```bash
sudo docker inspect --format='{{.Name}} {{.State.Status}} restart={{.RestartCount}} oom={{.State.OOMKilled}}' \
  jausi-staging-staging-app-1 jausi-staging-identity-staging-keycloak-1

(
  set -o pipefail
  for c in jausi-staging-staging-app-1 jausi-staging-identity-staging-keycloak-1; do
    echo "$c"
    sudo docker logs --since 15m --tail 200 "$c" 2>&1 |
      awk '/ERROR|FATAL/ {e++} /WARN/ {w++} END {printf "Error lines: %d; Warning lines: %d\n", e, w}'
  done
)
```

Für die Fehlersuche bei der Anmeldung liefert ein weiterer Helfer feste, zusammengefasste Fehlerkategorien. Er liest höchstens die letzten 500 Zeilen je Staging-Container und prüft dessen Compose-Kennung.

```bash
sudo python3 scripts/staging_auth_diagnostics.py --minutes 15
```

Anzahlen sind nur Diagnosehinweise, kein fachlicher Audit-Nachweis. Rohlogs können vertrauliche Daten enthalten: nur berechtigte Personen prüfen sie lokal; nicht in GitHub, CI oder Chats kopieren. Für fachliche Prüfungen die vorgesehene geschützte Audit-Funktion nutzen.
