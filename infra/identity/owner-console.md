# Owner-Konsole für die Einzelentwicklung

Die Ausnahme nach [ADR-0026](../../docs/adr/0026-owner-entwicklung.md) gilt für genau eine Keycloak-ID je Umgebung. Sie gilt auch für bereits freigeschaltete Schreibrechte. Das Skript richtet keine pauschalen Verwaltungsrechte in Keycloak ein.

1. Geprüfte Version zusammenführen, bauen und nach Staging ausliefern. Für die Produktion die gleiche Version über die vorgesehene Freigabe ausliefern. Der reine Frontend-Pfad reicht wegen der Backend-Änderung nicht. Für die bewusste Ausnahme im vollständigen Release den Prüfschlüssel `owner_mfa` durch `owner_subject_exception` ersetzen. Nur nach dokumentierter Prüfung der Owner-Anmeldung ohne lokales OTP, Ablehnung eines zweiten Kontos und ausdrücklicher Risikoübernahme für diese Revision als bestanden kennzeichnen. Keine Identifikatoren im Prüfbericht veröffentlichen. Alle anderen Nachweise bleiben erforderlich.
2. Admin-Tunnel mit Release-Sperre schließen. Aus dem geprüften Checkout je Umgebung nach der Auslieferung starten. Wenn beide Umgebungen bereits aktualisiert sind, genügt dieser Aufruf in PowerShell.

```powershell
.\infra\identity\Enable-OwnerConsole.ps1 -Server jausi-admin@HOST -Target both
```

Für einzelne Schritte `-Target staging` oder `-Target production` verwenden. HOST durch den bekannten SSH-Host ersetzen. Pro Umgebung das sudo-Passwort, die verifizierte Google-Adresse und das jeweilige Keycloak-Admin-Passwort im Terminal eingeben. Die Zwischenablage enthält nur Statusdaten. Bei Fehlern stoppt das Skript vor der nächsten Umgebung.

3. Das Skript prüft das installierte JAR, sichert Identity und prüft oder erstellt Leser, Rollenzuordnung und Mapper. Es setzt die private Netzwerkverbindung, Live-Prüfungen und Verwaltungsoptionen. Beim Neustart des App-Containers kann die App kurz ausfallen. Bei fehlgeschlagener Startprüfung werden die vorherigen Konfigurationsdateien zurückgeschrieben. Änderungen an Keycloak bleiben bestehen. Die Umgebungen sind getrennt und werden nicht gemeinsam zurückgesetzt.
4. Abmelden, neu über Google anmelden und im Konto die Verwaltung öffnen. Unter `/api/auth/permissions` werden USER und OWNER sowie adminConsole, adminUsers und adminOperations erwartet. Kontosupport und Rollenänderungen benötigen die getrennten Schreibclients und Freigaben aus ADR-0017. Löschwiederholungen benötigen zusätzlich die Löschkonfiguration. Weder Passwörter noch Tokens oder vollständige Konfigurationen weitergeben.

Für die Rücknahme der Ausnahme die Subject-Variable entfernen und den App-Dienst neu erstellen. Für die vollständige Rücknahme der App-Konfiguration die privaten Sicherungen mit dem gemeldeten Suffix im Projektverzeichnis prüfen und die betroffenen Dateien zurückspielen. Anschließend nur den App-Dienst neu erstellen und die Gesundheit prüfen. Eine neu vergebene OWNER-Rolle kann im betroffenen Realm am Client jausi separat entzogen werden. Vorher verbleibenden Owner-Zugriff prüfen.

## Gehostete Rollenverwaltung und Support

Der einmalige Host-Setup-Aufruf verwendet nach Auslieferung dieselben geprüften Quellen für beide Umgebungen. Falls Staging und Produktion absichtlich unterschiedliche geprüfte Revisionen ausführen, nur die Verwaltungsinstallation starten:

```powershell
.\infra\netcup\Complete-V0Setup.ps1 -Revision MAIN_SHA -Server jausi-admin@HOST -ConfigureOnly -StagingRevision STAGING_SHA -ProductionRevision PROD_SHA
```

Alle SHA-Werte vollständig angeben; `MAIN_SHA` ist der aktuell geprüfte Hauptbranch mit den Setup-Quellen. Der Modus prüft beide installierten Revisionen und JAR-Prüfsummen, ändert keine Release-Helfer und startet keine Deployment-Workflows. Nur die Verwaltungsclients werden eingerichtet und die App-Konfiguration wird aktiviert.

Intern läuft `python3 -EsB admin_write_setup.py staging --revision SHA` beziehungsweise `production`, je mit der tatsächlich ausgelieferten Revision.

Das Skript prüft den vorhandenen Owner und den Leser erneut. Fehlt der Owner, wird im privaten Terminal die verifizierte Google-Adresse abgefragt. Für beide Realms ist je ein Keycloak-Admin-Passwort nötig. Passwörter werden nicht in die Zwischenablage übernommen.

Es sichert die Identity-Datenbank, richtet die feingranularen Rollenberechtigungen und die private Support-Schnittstelle ein und prüft sie an einem temporären Testkonto. Der Support-Container benötigt das offizielle Image `python:3.13-alpine` und besitzt keine veröffentlichten Ports. Das zugrunde liegende Support-Geheimnis befindet sich nur im Container; die App erhält ein separates Schnittstellengeheimnis. Details stehen in [ADR-0032](../../docs/adr/0032-begrenzter-identitaetssupport.md).

Die App-Konfiguration wird erst nach erfolgreichen Prüfungen aktualisiert. Ein erneuter Aufruf verwendet vorhandene Clients und das vorhandene Schnittstellengeheimnis. Bei einem Fehler bleiben die gesicherten App-Einstellungen erhalten; Änderungen am privaten Realm bleiben bestehen. Die getrennte Kontolöschung sowie unbestätigbare Mail-Aktionen werden nicht freigeschaltet.

Danach abmelden und neu anmelden. Der Owner kann andere Nutzer nach ihrer ersten Anmeldung verwalten. Die Oberfläche muss Rollenänderungen sowie den Widerruf von Sitzungen separat nachweisen; eine gesunde Anwendung allein bestätigt keine erfolgreiche Rollenvergabe. Eine administrative Rolle und die Beta-Mitgliedschaft sind getrennt.

Während v0 schaltet der gemeinsame Host-Setup-Aufruf zusätzlich die befristete Delegation aus [ADR-0032](../../docs/adr/0032-begrenzter-identitaetssupport.md) ein. Erst nach erneuter Anmeldung und live bestätigter Rolle werden die zur Rolle passenden Bereiche sichtbar. Ohne frische lokale MFA bleiben Kontosperren und Rollenänderungen dem bestehenden ausgenommenen Owner vorbehalten. Vor Version 1 wird die Variable `JAUSI_ADMIN_DELEGATED_V0_ENABLED` entfernt oder auf `false` gesetzt und der App-Dienst neu erstellt. Der lokale MFA-Anmeldeweg muss vorher geprüft sein.


### Beta-Mail und Staging-only

Der neue Setup-Pfad prüft das vorhandene private Brevo-Relay unabhängig von der Rollenprovisionierung und vor deren temporären Kontoproben. Er sendet keine Nachricht. Für eine separate Mail-Prüfung aus dem exakt geprüften Archive-Checkout auf dem VPS: `sudo python3 infra/identity/admin_write_setup.py staging --revision <STAGING_SHA> --mail-only`. Der bestehende Setup-Wrapper unterstützt `-ConfigureOnly -StagingOnly -StagingRevision <SHA> -ProductionRevision <SHA>`. Produktion bleibt in diesem Modus unverändert. Erst freiwillige Beta-Testmail aus der Oberfläche und Postfachprüfung belegen die Zustellung.
