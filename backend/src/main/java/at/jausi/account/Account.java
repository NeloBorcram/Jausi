package at.jausi.account;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import java.util.Locale;

/** Account with a normalized email address and a password hash (docs/datenmodell.md). */
@Entity
@Table(name = "account")
public class Account {
    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(nullable = false, unique = true)
    private String email;

    @Column(name = "password_hash")
    private String passwordHash;

    @Column(name = "oidc_issuer", length = 512)
    private String oidcIssuer;

    @Column(name = "oidc_subject", length = 255)
    private String oidcSubject;

    public void linkIdentity(String issuer, String subject) {
        if (oidcIssuer != null) {
            throw new IllegalStateException("Account already linked");
        }
        oidcIssuer = issuer;
        oidcSubject = subject;
        passwordHash = null;
    }

    /** Only the migration service may change an email while linking a verified identity. */
    void replaceEmailAndLinkIdentity(String verifiedEmail, String issuer, String subject) {
        linkIdentity(issuer, subject);
        email = verifiedEmail;
    }

    public boolean isLinked() {
        return oidcIssuer != null;
    }

    public boolean matchesIdentity(String issuer, String subject) {
        return isLinked() && oidcIssuer.equals(issuer) && oidcSubject.equals(subject);
    }

    /** Mascot figure code (see {@link #AVATARS}); null shows the initial. */
    @Column private String avatar;

    /** The allowed avatar codes (api/openapi.yaml, schema Avatar). */
    public static final java.util.Set<String> AVATARS =
            java.util.Set.of(
                    "moehrchen",
                    "apfi",
                    "banani",
                    "beeri",
                    "brezi",
                    "broc",
                    "kaesi",
                    "peri",
                    "semmi");

    protected Account() {}

    /** The email must already be normalized; pass the password only as a hash. */
    public Account(String email, String passwordHash) {
        this.email = email;
        this.passwordHash = passwordHash;
    }

    /**
     * Normalizes an e-mail address the same way for registration and login: trimmed, lower case.
     */
    public static String normalizeEmail(String email) {
        return email == null ? null : email.strip().toLowerCase(Locale.ROOT);
    }

    String getOidcIssuer() {
        return oidcIssuer;
    }

    String getOidcSubject() {
        return oidcSubject;
    }

    public Long getId() {
        return id;
    }

    public String getEmail() {
        return email;
    }

    public String getAvatar() {
        return avatar;
    }

    public void setAvatar(String avatar) {
        this.avatar = avatar;
    }

    public String getPasswordHash() {
        return passwordHash;
    }
}
