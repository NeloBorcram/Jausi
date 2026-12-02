package at.jausi.config;

import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.ArrayList;
import java.util.HashMap;
import java.util.List;
import java.util.Locale;
import java.util.Map;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.boot.ApplicationArguments;
import org.springframework.boot.ApplicationRunner;
import org.springframework.context.annotation.Profile;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Transactional;

/**
 * Spielt im Profil dev die Testdaten aus data/testdaten ein (Testkonto mit ID 1).
 * Schreibt bewusst modulübergreifend; nie in Produktion aktiv.
 */
@Component
@Profile("dev")
class TestdatenLader implements ApplicationRunner {
    static final long TESTKONTO_ID = 1L;
    /** Kein gültiger BCrypt-Hash: Mit dem Testkonto kann sich niemand anmelden. */
    private static final String GESPERRTER_HASH = "{bcrypt}gesperrt";
    private static final Logger LOG = LoggerFactory.getLogger(TestdatenLader.class);

    private final JdbcTemplate jdbc;
    private final Path verzeichnis;

    TestdatenLader(JdbcTemplate jdbc, @Value("${jausi.testdaten.pfad:../data/testdaten}") Path verzeichnis) {
        this.jdbc = jdbc;
        this.verzeichnis = verzeichnis;
    }

    @Override
    @Transactional
    public void run(ApplicationArguments args) throws IOException {
        Integer vorhanden = jdbc.queryForObject(
            "select count(*) from konto where id = ?", Integer.class, TESTKONTO_ID);
        if (vorhanden != null && vorhanden > 0) {
            return;
        }
        jdbc.update("insert into konto (id, email, passwort_hash) values (?, ?, ?)",
            TESTKONTO_ID, "testkonto@jausi.invalid", GESPERRTER_HASH);
        for (Map<String, String> rezept : lies("rezept.csv")) {
            String name = rezept.get("name").strip();
            jdbc.update("insert into rezept (id, konto_id, name, name_normalisiert, zubereitung) values (?, ?, ?, ?, ?)",
                Long.valueOf(rezept.get("id")), Long.valueOf(rezept.get("kontoId")), name,
                name.toLowerCase(Locale.ROOT), rezept.get("zubereitung"));
        }
        for (Map<String, String> zutat : lies("rezeptzutat.csv")) {
            String menge = zutat.get("menge");
            jdbc.update("insert into rezeptzutat (rezept_id, zutat_id, menge) values (?, ?, ?)",
                Long.valueOf(zutat.get("rezeptId")), Long.valueOf(zutat.get("zutatId")),
                menge == null || menge.isBlank() ? null : menge);
        }
        for (Map<String, String> eintrag : lies("vorratseintrag.csv")) {
            jdbc.update("insert into vorratseintrag (konto_id, zutat_id) values (?, ?)",
                Long.valueOf(eintrag.get("kontoId")), Long.valueOf(eintrag.get("zutatId")));
        }
        for (String tabelle : List.of("konto", "rezept")) {
            jdbc.queryForObject("select setval(pg_get_serial_sequence('" + tabelle + "', 'id'), "
                + "(select max(id) from " + tabelle + "))", Long.class);
        }
        LOG.info("Testdaten aus {} eingespielt", verzeichnis);
    }

    private List<Map<String, String>> lies(String datei) throws IOException {
        List<List<String>> zeilen = parseCsv(Files.readString(verzeichnis.resolve(datei), StandardCharsets.UTF_8));
        List<String> kopf = zeilen.getFirst();
        List<Map<String, String>> datensaetze = new ArrayList<>();
        for (List<String> zeile : zeilen.subList(1, zeilen.size())) {
            Map<String, String> datensatz = new HashMap<>();
            for (int i = 0; i < kopf.size(); i++) {
                datensatz.put(kopf.get(i), i < zeile.size() ? zeile.get(i) : null);
            }
            datensaetze.add(datensatz);
        }
        return datensaetze;
    }

    /** CSV nach RFC 4180: Felder in Anführungszeichen, verdoppelte Anführungszeichen, Zeilenumbrüche im Feld. */
    static List<List<String>> parseCsv(String text) {
        List<List<String>> zeilen = new ArrayList<>();
        List<String> zeile = new ArrayList<>();
        StringBuilder feld = new StringBuilder();
        boolean inAnfuehrung = false;
        for (int i = 0; i < text.length(); i++) {
            char zeichen = text.charAt(i);
            if (inAnfuehrung) {
                if (zeichen == '"' && i + 1 < text.length() && text.charAt(i + 1) == '"') {
                    feld.append('"');
                    i++;
                } else if (zeichen == '"') {
                    inAnfuehrung = false;
                } else {
                    feld.append(zeichen);
                }
            } else if (zeichen == '"') {
                inAnfuehrung = true;
            } else if (zeichen == ',') {
                zeile.add(feld.toString());
                feld.setLength(0);
            } else if (zeichen == '\n' || zeichen == '\r') {
                if (zeichen == '\r' && i + 1 < text.length() && text.charAt(i + 1) == '\n') {
                    i++;
                }
                zeile.add(feld.toString());
                feld.setLength(0);
                if (!(zeile.size() == 1 && zeile.getFirst().isEmpty())) {
                    zeilen.add(zeile);
                }
                zeile = new ArrayList<>();
            } else {
                feld.append(zeichen);
            }
        }
        if (!feld.isEmpty() || !zeile.isEmpty()) {
            zeile.add(feld.toString());
            zeilen.add(zeile);
        }
        return zeilen;
    }
}
