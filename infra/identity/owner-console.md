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
