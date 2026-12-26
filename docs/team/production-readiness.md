# Produktionsbereitschaft

**Kurzfassung:** App, Identity-Dateien und Abnahmebelege werden getrennt geprüft.

## Release-Artefakte

Ein manueller main-Release erzeugt `jausi-app` und `jausi-identity-assets` im selben CI-Lauf. Das App-Manifest bindet beide SHA-256-Prüfsummen und die getestete Produktionsbaseline. Das Identity-Archiv enthält ausschließlich versionierte Theme-, Proxy- und Betriebsdateien. Private `.env`-Dateien bleiben ausgeschlossen; Realm-Vorlagen enthalten Platzhalter.

Die Paketierung ist reproduzierbar. Sie verweigert einen abweichenden Checkout, Symlinks und unerwartete Pfade. Die Prüfung kontrolliert Revision, Archivinhalt, Dateimodus und Prüfsummen, ohne Dateien zu extrahieren:

```bash
python3 scripts/identity_release.py --revision RELEASE_SHA --output identity-release --verify
```

Ein App-Deployment installiert dieses Archiv nicht. Die geprüften [Identity-Helfer](identity.md) bleiben für die jeweils ausdrücklich beauftragte Änderung zuständig. Vor Aktivierung müssen installierte Theme- und Proxy-Dateien gegen das zugehörige Manifest geprüft werden. Keine Realm-Vorlage über bestehende Identitäten importieren.

## Nachweise sammeln

Die [Vorlage](../../infra/netcup/readiness-evidence.example.json) enthält ausschließlich nicht bestandene Platzhalter. Für jede Prüfung tatsächliches Ergebnis, exakte Release-Revision, UTC-Zeit und einen geprüften Repository-Beleg eintragen. Keine Zugangsdaten, Mail-Links, Subjects oder personenbezogene Screenshots ablegen.

| Gruppe | Erforderlicher Nachweis |
| --- | --- |
| Release | Vollständiger manueller Testlauf; N−1 gegen verifizierte Produktionsbaseline; dieselbe App-Prüfsumme in Staging |
| Dateien | Installierte Identity-Dateien entsprechen dem Release-Manifest; ein neues JAR allein genügt nicht |
| Zugriff | Öffentliche Grenzen und geschützte App-Autorisierung mit HTTP Basic geprüft |
| Anmeldung | Separate Testkonten für Google und E-Mail; Verifikation und Reset tatsächlich zugestellt und verwendet |
| Verwaltung | Frische lokale MFA, negative Rollentests, Selbständerung verweigert, letzter handlungsfähiger Owner erhalten |
| Lebenszyklus | Sitzungswiderruf in mehreren Browsern; Löschung mit Timeout, Wiederanlauf und verweigertem altem Callback |
| Betrieb | Rücksicherung beider Datenbestände, Produktions-Identity-Vorprüfung, minimale Dienstrechte und gemessene Kapazität |
| Freigaben | Tatsächliche Aufbewahrungsentscheidung und expliziter Produktions-Flag-Review; offene Teamfragen nicht als beschlossen markieren |

**Staging - Acceptance smoke** erhält die verifizierte Staging-Revision. `with_basic=true` benötigt das main-beschränkte Environment `netcup-staging-smoke` mit eigenen HTTP-Basic-Secrets. Der JSON-Beleg prüft Schutzgrenzen. Anmeldungen, Mail, Kontolöschung und Release-Installation werden getrennt geprüft.

## Readiness-Review

**Release - Readiness review** erhält den erfolgreichen manuellen App-CI-Lauf und das ausgefüllte Nachweis-JSON. Es akzeptiert nur main-Releases dieses Repositorys. Es lädt beide Artefakte desselben Laufs und prüft tatsächliche Prüfsummen sowie die gemeinsame Revision.

Lokal mit bereits heruntergeladenen Artefakten:

```bash
python3 scripts/readiness_evidence.py readiness-evidence.json release/release-manifest.json identity-release/identity-assets-manifest.json
```

Fehlende, negative, fremde oder mehr als 72 Stunden alte Nachweise ergeben BLOCKED. Belege aus der Zukunft oder einer anderen Revision werden ebenfalls abgelehnt. Vollständige Angaben ergeben READY_FOR_HUMAN_REVIEW. Das Werkzeug prüft Angaben und Belegadressen; deren Inhalt muss der Owner selbst bewerten.

Die Promotion führt dieselbe Nachweisprüfung verbindlich vor SSH aus. `evidence_json` muss zum ausgewählten Release passen; `owner_approved=true` bestätigt dessen Prüfung. Repository-Owner und auslösender Owner müssen übereinstimmen. Manuel kann allein freigeben; das Gate verlangt keine Zustimmung weiterer Teammitglieder. Status und Rollback benötigen diese neuen Eingaben nicht. Bestehende Environment-Regeln und Schemafreigabe bleiben bestehen ([ADR-0025](../adr/0025-owner-releasebereitschaft.md)).

**App-Auslieferung vor Identity:** `release_scope=app-only` benötigt Release-CI, N−1, Staging, geschützten Smoke, Rücksicherung und Kapazitätsprüfung. Der VPS prüft Compose und den laufenden App-Container unter der Release-Sperre auf den Standardstart mit Legacy-Anmeldung. Der aktualisierte Release-Helfer ist Voraussetzung. Identity-Aktivierung und ihre Abnahme folgen separat. Die Voreingabe `full-identity` verlangt weiterhin alle Belege.

## Implementierungsfolge

Die PRs bilden einen abhängigen Stack. Vor dem jeweils nächsten Squash-Merge dessen Basis auf main aktualisieren und die neue CI abwarten.

| Reihenfolge | Änderung |
| --- | --- |
| [#519](https://github.com/NeloBorcram/Jausi/pull/519) | Additive stabile Konto-ID im Sitzungsvertrag |
| [#520](https://github.com/NeloBorcram/Jausi/pull/520) | Versionierte Offline-Kopie nach Konto-ID |
| [#521](https://github.com/NeloBorcram/Jausi/pull/521) | Explizite Produktionsgrenzen für private Kontrollen |
| [#522](https://github.com/NeloBorcram/Jausi/pull/522) | Persistente verknüpfte Kontolöschung |
| [#523](https://github.com/NeloBorcram/Jausi/pull/523) | Neuanmeldung und Löschbestätigung in der Oberfläche |
| [#524](https://github.com/NeloBorcram/Jausi/pull/524) | Rollenänderungen und auditiertes Lösch-Recovery |
| [#525](https://github.com/NeloBorcram/Jausi/pull/525) | Identity-Artefakt und Readiness-Belege |
| [#526](https://github.com/NeloBorcram/Jausi/pull/526) | E-Mail-Reservierung nach verknüpfter Löschung |

Die PR-Prüfungen ersetzen keinen manuellen main-Release mit vollständigen Browser- und N−1-Tests. Der nächste Staging-Stand muss nach Merge alle Änderungen gemeinsam prüfen. Neue Löschmigrationen benötigen weiterhin die bestehende einmalige Produktions-Schemafreigabe.

## Aktivierung bleibt getrennt

Lesende Laufzeitprüfung im privaten VPS-Checkout: `sudo --preserve-env=SSH_CONNECTION python3 scripts/staging_runtime_readiness.py`. Sie meldet nur Prüfnamen und Ergebnisse für geschützte Staging-Grenzen, geplante App-Schalter und getrennte Geheimnisse. Sie ändert nichts und belegt weder Dienstrechte noch Dateiinstallation oder Live-Flows. Erwartete Freigabevariablen sind keine erteilten Aufbewahrungsentscheidungen. Die App-Diagnose `jausi.admin.operations.enabled` ist vom weiterhin deaktivierten GitHub-Operations-Workflow getrennt.

- Neue Kontrollpfade starten deaktiviert. Produktion benötigt zusätzlich die exakte Produktionsgrenze und separate Produktionsfreigaben.
- Rollenänderungen benötigen ein eigenes Dienstgeheimnis und eigene Aktivierungs-, Rollen- und Aufbewahrungsfreigaben. Der Statuspfad erhält keinen Rollen-Schreibclient.
- Löschung benötigt ein eigenes Geheimnis und Aufbewahrungsfreigabe. Der Wiederanlauf benötigt zusätzlich `jausi.identity.deletion.recovery-approved`; nur OWNER mit frischer MFA darf einen gespeicherten Auftrag bestätigen.
- Die Betriebsdiagnose benötigt `jausi.admin.operations.enabled` sowie Console-, User- und Audit-Gates. Unklare Verwaltungsaufträge werden nur angezeigt, niemals freigegeben oder automatisch wiederholt.
- App-Variablen gehören in das private `app.env` der jeweiligen Umgebung. Keycloak-Compose-Secrets sind davon getrennt. Produktion verwendet den vorhandenen App-Environment-Overlay aus der VPS-Einrichtung.
- Operations bleibt deaktiviert. Diese Vorbereitung ändert weder VPS, Produktionsdaten noch Environment-Freigaben.

Bei neuen Migrationen gelten weiterhin Sicherung, Rücksicherungsplan und einmalige serverseitige Schemafreigabe. Nach Merge den gesamten main-Stand erneut vollständig testen, nach Staging ausliefern und dort abnehmen. Erst danach eine gesondert beauftragte Produktions-Promotion erwägen.
