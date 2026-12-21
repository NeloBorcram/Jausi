# Hosting

**Kurzfassung:** Jausi läuft auf Azure App Service, bezahlt mit dem Studierenden-Guthaben eines Teammitglieds. Die Azure-Quote ist derzeit 0; bis dahin wird lokal entwickelt (T7, [#16](https://github.com/NeloBorcram/Jausi/issues/16)). Mit AI erarbeitet, vom Team bestätigt ([T6](team/teamfragen.md#entschieden)).

## Anforderungen

Zu hosten: ein Programm, eine PostgreSQL-Datenbank, die Domain `jausi.at`. Gefordert: geringe Kosten ohne Kreditkarte, wenig Betrieb, Standort in der EU (NFR-06), kein Einschlafen (NFR-02), Staging vor Produktion mit Freigabe durch eine Person ([ADR-0004](adr/0004-ausfuehrbare-basis.md)).

## Vergleich

| Option | Kosten pro Monat | Bezahlung | Betrieb durch | Einschätzung |
| --- | --- | --- | --- | --- |
| **Azure App Service** | 0 € (F1), ca. 12 € live (B1) | Guthaben | Anbieter | ✅ gewählt |
| Azure Container Apps | ca. 0 € im Gratiskontingent | Guthaben | Anbieter | ⚠️ schläft ein, Region ungeprüft |
| Render | ca. 13 USD (eine Person), ca. 38 USD (Team) | Kreditkarte | Anbieter | ⚠️ für ein Team teuer |
| Railway | ab 5 USD, nach Verbrauch | Kreditkarte | Anbieter | ⚠️ Kosten schwer planbar |
| Fly.io | ab ca. 2–5 USD | Kreditkarte | teilweise wir | ⚠️ wenig Arbeitsspeicher |
| Webhosting (z. B. easyname) | ca. 3–8 € | Zahlung nötig | Anbieter | ❌ nur PHP |
| Netcup VPS Lite 1 | 5,90 €, mind. 6 Monate | Lastschrift oder Rechnung | wir | ⚠️ günstig, Wartung bei uns |
| Hetzner Cloud | ca. 6 € | Zahlung nötig | wir | ❌ derzeit nicht bestellbar |
| Server zu Hause | ca. 2–7 € Strom | – | wir | ❌ Ausfälle, Daten im Heimnetz |

Stand 13.11.2026; vor einer Bestellung prüfen. Azure ohne USt. (West Europe, Preis-API), Netcup und Webhosting inkl. USt. Gratis von Render, Koyeb, Oracle, Cloud Run scheiden aus: Datenbanken laufen ab, sind nur stundenweise aktiv oder für Europa ungeklärt.

## Gewählt: Azure App Service mit Studierenden-Guthaben

Azure for Students gibt 100 USD pro Jahr ohne Kreditkarte; Microsoft wartet die Server.

- **Zwei Apps** im selben Plan, Staging und Produktion, ohne Slot-Tausch. S1 mit Slots (ca. 62 € pro Monat) verbraucht das Guthaben in gut einem Monat.
- **Tarif F1** (gratis) in der Entwicklung, **B1** (ca. 12 €) ab dem Live-Gang mit `jausi.at`.
- **PostgreSQL B1ms** mit je einer Datenbank pro App; laut Azure for Students 12 Monate gratis.
- **Ablauf:** Ein Release geht nach Staging und erst nach manueller Freigabe in die Produktion ([ADR-0004](adr/0004-ausfuehrbare-basis.md) ersetzt [ADR-0001](adr/0001-infrastruktur-und-release.md)).

**Grenzen:** F1: keine eigene Domain, 60 Minuten Rechenzeit pro Tag, schläft ein; vor der Abschlusspräsentation auf B1 wechseln. Ist PostgreSQL nicht gratis, kostet der Betrieb ca. 29 € pro Monat; das Guthaben reicht dann etwa drei Monate. Ausweichlösung: Azure Container Apps.

**Nach dem Semester:** Netcup VPS Lite 1 (2 Kerne, 4 GB RAM) mit **Coolify**. Dafür braucht es eine Person für Updates, Sicherung, Ausfälle und Datenschutz.

## Demo auf Render (vorläufig)

Bis die Azure-Quote steht, läuft die Demo gratis auf Render (Dockerfile, `render.yaml`, Profile `render` und `demo`). Nicht vom Team bestätigt. Konto, Rezepte und Vorrat stammen aus `data/test/`; die Zugangsdaten stehen nur in Render. Der Dienst schläft nach 15 Minuten, die Datenbank läuft nach 30 Tagen ab.

## Kritische Prüfung der AI-Empfehlungen

Der Vergleich entstand mit Claude (Opus 5.5). Sechs Aussagen hielten Rogers Prüfung nicht stand:

| AI-Aussage | Ergebnis der Prüfung |
| --- | --- |
| Azure B1 für ca. 12 € | Guthaben trägt die Kosten; F1 reicht für die Entwicklung. |
| „Nicht alle im Team haben eine Kreditkarte“ | Erfunden, gestrichen. |
| Render für ca. 13 USD | Nur für eine Person; ein Team zahlt ca. 38 USD. |
| Render gratis nutzbar | Schläft ein; Gratis-Datenbank nach 30 Tagen gelöscht. |
| Hetzner-Server für ca. 6 € | Nicht bestellbar; im Preisrechner nur 1 GB Arbeitsspeicher. |
| Netcup „Lite“ heißt weniger Rechenleistung | Betrifft laut Netcup die Netzwerkanbindung; Standort wird zugeteilt. |

**Lehre:** Vergleichsseiten waren oft veraltet; verlässlich waren nur Anbieterseiten und Preisrechner.

## Quellen

- **Azure:** [Preis-API](https://learn.microsoft.com/en-us/rest/api/cost-management/retail-prices/azure-retail-prices) · [Azure for Students](https://azure.microsoft.com/en-us/free/students) · [Regionen (Microsoft Q&A)](https://learn.microsoft.com/en-us/answers/questions/5765973/i-m-unable-to-pick-any-region-when-creating-a-new) · [App-Service-Tarife](https://azure.microsoft.com/en-ca/pricing/details/app-service/plans/) · [Domain erst ab B1 (Microsoft Q&A)](https://learn.microsoft.com/en-us/answers/questions/5658353/upgrade-to-allow-custom-domains) · [PostgreSQL](https://azure.microsoft.com/en-gb/pricing/details/postgresql/flexible-server/) · [Container Apps](https://azure.microsoft.com/pricing/details/container-apps/)
- **Plattformen:** [Render: Preise](https://render.com/pricing) · [Render: Gratis](https://render.com/docs/free) · [Railway (Drittanbieter)](https://www.activepieces.com/blog/railway-pricing-2026-plans-usage-rates-and-costs) · [Fly.io](https://fly.io/pricing-update/) · [Koyeb](https://www.koyeb.com/docs/faqs/pricing) · [Oracle](https://docs.oracle.com/en-us/iaas/Content/FreeTier/resourceref.htm) · [Cloud Run](https://cloud.google.com/run/pricing)
- **Server:** [Netcup: vServer Lite](https://www.netcup.com/de/server/vps-lite) · [Netcup: AGB](https://www.netcup.com/de/agb) · [Hetzner: Cloud](https://www.hetzner.com/de/cloud/) · [Coolify](https://coolify.io/) · [easyname](https://www.easyname.com/hosting)
