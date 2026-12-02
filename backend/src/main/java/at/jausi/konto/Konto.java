package at.jausi.konto;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;

/** Konto mit normalisierter E-Mail-Adresse und Passwort-Hash (datenmodell.md). */
@Entity
@Table(name = "konto")
public class Konto {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String email;

    @Column(name = "passwort_hash", nullable = false)
    private String passwortHash;

    protected Konto() {
    }

    /** Die E-Mail-Adresse muss bereits normalisiert sein; das Passwort nur als Hash übergeben. */
    public Konto(String email, String passwortHash) {
        this.email = email;
        this.passwortHash = passwortHash;
    }

    public Long getId() {
        return id;
    }

    public String getEmail() {
        return email;
    }

    public String getPasswortHash() {
        return passwortHash;
    }
}
