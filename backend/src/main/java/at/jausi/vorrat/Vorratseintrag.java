package at.jausi.vorrat;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;

/** Eine Zutat im Vorrat eines Kontos, ohne Menge (datenmodell.md). */
@Entity
@IdClass(VorratseintragId.class)
@Table(name = "vorratseintrag")
public class Vorratseintrag {
    @Id
    @Column(name = "konto_id")
    private Long kontoId;

    @Id
    @Column(name = "zutat_id")
    private Long zutatId;

    protected Vorratseintrag() {
    }

    public Vorratseintrag(Long kontoId, Long zutatId) {
        this.kontoId = kontoId;
        this.zutatId = zutatId;
    }

    public Long getKontoId() {
        return kontoId;
    }

    public Long getZutatId() {
        return zutatId;
    }
}
