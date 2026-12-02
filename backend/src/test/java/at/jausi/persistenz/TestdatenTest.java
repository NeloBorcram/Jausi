package at.jausi.persistenz;

import at.jausi.TestcontainersConfiguration;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.JdbcTemplate;
import org.springframework.test.context.ActiveProfiles;

import static org.assertj.core.api.Assertions.assertThat;

/** Testdaten aus data/testdaten werden im Profil dev eingespielt. */
@SpringBootTest(webEnvironment = SpringBootTest.WebEnvironment.NONE)
@ActiveProfiles("dev")
@Import(TestcontainersConfiguration.class)
class TestdatenTest {
    @Autowired JdbcTemplate jdbc;

    @Test
    void testdatenSindFuerTestkontoEingespielt() {
        assertThat(anzahl("select count(*) from konto where id = 1")).isOne();
        assertThat(anzahl("select count(*) from rezept where konto_id = 1")).isEqualTo(24);
        assertThat(anzahl("select count(*) from rezeptzutat")).isEqualTo(188);
        assertThat(anzahl("select count(*) from vorratseintrag where konto_id = 1")).isEqualTo(30);
        assertThat(jdbc.queryForObject(
            "select name_normalisiert from rezept where name = 'Kaiserschmarrn'", String.class))
            .isEqualTo("kaiserschmarrn");
    }

    @Test
    void neueKontenUndRezepteBekommenFreieIds() {
        Long konto = jdbc.queryForObject(
            "insert into konto (email, passwort_hash) values ('neu@test.invalid', 'hash') returning id", Long.class);
        Long rezept = jdbc.queryForObject(
            "insert into rezept (konto_id, name, name_normalisiert, zubereitung) "
                + "values (1, 'Neu', 'neu', 'Kochen') returning id", Long.class);
        assertThat(konto).isGreaterThan(1L);
        assertThat(rezept).isGreaterThan(24L);
    }

    private long anzahl(String sql) {
        return jdbc.queryForObject(sql, Long.class);
    }
}
