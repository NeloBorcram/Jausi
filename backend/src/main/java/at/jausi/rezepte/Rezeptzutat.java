package at.jausi.rezepte;

import jakarta.persistence.Column;
import jakarta.persistence.Embeddable;
import java.util.Objects;

/** Zutat eines Rezepts mit optionaler Menge als Freitext. */
@Embeddable
public class Rezeptzutat {
    @Column(name = "zutat_id", nullable = false)
    private Long zutatId;

    @Column(name = "menge")
    private String menge;

    protected Rezeptzutat() {
    }

    public Rezeptzutat(Long zutatId, String menge) {
        this.zutatId = zutatId;
        this.menge = menge;
    }

    public Long getZutatId() {
        return zutatId;
    }

    public String getMenge() {
        return menge;
    }

    @Override
    public boolean equals(Object anderes) {
        return anderes instanceof Rezeptzutat rezeptzutat
            && Objects.equals(zutatId, rezeptzutat.zutatId)
            && Objects.equals(menge, rezeptzutat.menge);
    }

    @Override
    public int hashCode() {
        return Objects.hash(zutatId, menge);
    }
}
