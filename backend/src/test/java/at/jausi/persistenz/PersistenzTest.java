package at.jausi.persistenz;

import at.jausi.TestcontainersConfiguration;
import at.jausi.katalog.Zutat;
import at.jausi.katalog.ZutatRepository;
import at.jausi.konto.Konto;
import at.jausi.konto.KontoRepository;
import at.jausi.rezepte.Rezept;
import at.jausi.rezepte.RezeptRepository;
import at.jausi.vorrat.Vorratseintrag;
import at.jausi.vorrat.VorratseintragRepository;
import java.io.IOException;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.util.List;
import java.util.UUID;
import org.flywaydb.core.Flyway;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.jdbc.core.JdbcTemplate;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

/** Schema und Katalog nach datenmodell.md, geprüft gegen echtes PostgreSQL (Issue #16). */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE)
@Import(TestcontainersConfiguration.class)
class PersistenzTest {
    private static final Path ZUTAT_CSV = Path.of("..", "data", "startdaten", "zutat.csv");

    @Autowired Flyway flyway;
    @Autowired JdbcTemplate jdbc;
    @Autowired KontoRepository konten;
    @Autowired ZutatRepository zutaten;
    @Autowired VorratseintragRepository vorrat;
    @Autowired RezeptRepository rezepte;

    @Test
    void migrationenV1UndV2SindAngewendet() {
        var angewendet = flyway.info().applied();
        assertThat(angewendet).extracting(info -> info.getVersion().getVersion()).contains("1", "2");
        assertThat(angewendet).allMatch(info -> info.getState().isApplied() && !info.getState().isFailed());
        assertThat(jdbc.queryForList(
            "select table_name from information_schema.tables where table_schema = 'public'", String.class))
            .contains("konto", "zutat", "vorratseintrag", "rezept", "rezeptzutat",
                "spring_session", "spring_session_attributes");
    }

    @Test
    void katalogIstVollstaendigGeladen() throws IOException {
        List<String> zeilen = Files.readAllLines(ZUTAT_CSV, StandardCharsets.UTF_8).stream()
            .filter(zeile -> !zeile.isBlank()).toList();
        long erwartet = zeilen.size() - 1;

        assertThat(zutaten.count()).isEqualTo(erwartet);
        assertThat(zutaten.findById(1L)).map(Zutat::getName).contains("Tomate");
        assertThat(zutaten.findAllByOrderByNameAsc()).hasSize((int) erwartet);
    }

    @Test
    void zutatnameIstEindeutigOhneGrossKleinschreibungUndRandleerzeichen() {
        assertThatThrownBy(() -> jdbc.update("insert into zutat (id, name) values (900001, 'TOMATE')"))
            .isInstanceOf(DataIntegrityViolationException.class);
        assertThatThrownBy(() -> jdbc.update("insert into zutat (id, name) values (900002, ' Tomate ')"))
            .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void rezeptnameIstJeKontoEindeutig() {
        Konto erstes = konten.save(new Konto(neueEmail(), "hash"));
        Konto zweites = konten.save(new Konto(neueEmail(), "hash"));
        rezepte.saveAndFlush(rezept(erstes, "Gulasch"));

        assertThatThrownBy(() -> rezepte.saveAndFlush(rezept(erstes, "  gULASCH ")))
            .isInstanceOf(DataIntegrityViolationException.class);
        Rezept gleicherNameAnderesKonto = rezepte.saveAndFlush(rezept(zweites, "Gulasch"));

        assertThat(gleicherNameAnderesKonto.getId()).isNotNull();
        assertThat(rezepte.findByKontoIdOrderByNameNormalisiertAsc(erstes.getId()))
            .extracting(Rezept::getNameNormalisiert).containsExactly("gulasch");
    }

    @Test
    void kontoLoeschenEntferntVorratRezepteUndRezeptzutatenAberNichtDenKatalog() {
        Konto konto = konten.save(new Konto(neueEmail(), "hash"));
        vorrat.save(new Vorratseintrag(konto.getId(), 1L));
        vorrat.save(new Vorratseintrag(konto.getId(), 2L));
        Rezept rezept = rezept(konto, "Erdäpfelsalat");
        rezept.fuegeZutatHinzu(2L, "500 g");
        rezept.fuegeZutatHinzu(3L, null);
        Long rezeptId = rezepte.saveAndFlush(rezept).getId();
        long katalogVorher = zutaten.count();
        assertThat(zaehle("rezeptzutat", "rezept_id", rezeptId)).isEqualTo(2);

        konten.deleteById(konto.getId());

        assertThat(konten.findById(konto.getId())).isEmpty();
        assertThat(zaehle("vorratseintrag", "konto_id", konto.getId())).isZero();
        assertThat(zaehle("rezept", "konto_id", konto.getId())).isZero();
        assertThat(zaehle("rezeptzutat", "rezept_id", rezeptId)).isZero();
        assertThat(zutaten.count()).isEqualTo(katalogVorher);
    }

    @Test
    void zutatInVerwendungDarfNichtGeloeschtWerden() {
        Konto konto = konten.save(new Konto(neueEmail(), "hash"));
        vorrat.save(new Vorratseintrag(konto.getId(), 5L));

        assertThatThrownBy(() -> jdbc.update("delete from zutat where id = 5"))
            .isInstanceOf(DataIntegrityViolationException.class);
    }

    @Test
    void testdatenWerdenOhneProfilDevNichtGeladen() {
        assertThat(jdbc.queryForObject(
            "select count(*) from rezept where name = 'Kaiserschmarrn'", Long.class)).isZero();
    }

    private Rezept rezept(Konto konto, String name) {
        return new Rezept(konto.getId(), name, "Zubereitung");
    }

    private long zaehle(String tabelle, String spalte, Long wert) {
        return jdbc.queryForObject(
            "select count(*) from " + tabelle + " where " + spalte + " = ?", Long.class, wert);
    }

    private static String neueEmail() {
        return UUID.randomUUID() + "@test.invalid";
    }
}
