package at.jausi.rezepte;

import jakarta.persistence.CollectionTable;
import jakarta.persistence.Column;
import jakarta.persistence.ElementCollection;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.JoinColumn;
import jakarta.persistence.Table;
import java.util.Collections;
import java.util.LinkedHashSet;
import java.util.Locale;
import java.util.Set;

/** Rezept im Archiv eines Kontos mit seinen Rezeptzutaten (datenmodell.md). */
@Entity
@Table(name = "rezept")
public class Rezept {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "konto_id", nullable = false, updatable = false)
    private Long kontoId;

    @Column(nullable = false)
    private String name;

    @Column(name = "name_normalisiert", nullable = false)
    private String nameNormalisiert;

    @Column(nullable = false)
    private String zubereitung;

    @ElementCollection
    @CollectionTable(name = "rezeptzutat", joinColumns = @JoinColumn(name = "rezept_id"))
    private Set<Rezeptzutat> rezeptzutaten = new LinkedHashSet<>();

    protected Rezept() {
    }

    public Rezept(Long kontoId, String name, String zubereitung) {
        this.kontoId = kontoId;
        setName(name);
        this.zubereitung = zubereitung;
    }

    /** Speichert den Namen ohne Leerzeichen am Rand und berechnet nameNormalisiert neu. */
    public void setName(String name) {
        this.name = name.strip();
        this.nameNormalisiert = normalisiere(name);
    }

    public static String normalisiere(String name) {
        return name.strip().toLowerCase(Locale.ROOT);
    }

    public void setZubereitung(String zubereitung) {
        this.zubereitung = zubereitung;
    }

    /** Fügt eine Zutat hinzu oder ersetzt deren Menge; jede Zutat höchstens einmal je Rezept. */
    public void fuegeZutatHinzu(Long zutatId, String menge) {
        rezeptzutaten.removeIf(rezeptzutat -> rezeptzutat.getZutatId().equals(zutatId));
        rezeptzutaten.add(new Rezeptzutat(zutatId, menge));
    }

    public void entferneAlleZutaten() {
        rezeptzutaten.clear();
    }

    public Long getId() {
        return id;
    }

    public Long getKontoId() {
        return kontoId;
    }

    public String getName() {
        return name;
    }

    public String getNameNormalisiert() {
        return nameNormalisiert;
    }

    public String getZubereitung() {
        return zubereitung;
    }

    public Set<Rezeptzutat> getRezeptzutaten() {
        return Collections.unmodifiableSet(rezeptzutaten);
    }
}
