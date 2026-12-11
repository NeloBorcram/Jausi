package at.jausi.catalog;

import at.jausi.web.Language;
import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

/** Entry of the ingredient catalog; maintained via migrations, never via the API. */
@Entity
@Immutable
@Table(name = "ingredient")
public class Ingredient {
    @Id
    private Long id;

    @Column(nullable = false)
    private String name;

    @Column(name = "name_en", nullable = false)
    private String nameEn;

    protected Ingredient() {
    }

    public Long getId() {
        return id;
    }

    /** German catalog name. */
    public String getName() {
        return name;
    }

    /** Catalog name in the given language (ADR-0006). */
    public String getName(Language language) {
        return language == Language.EN ? nameEn : name;
    }
}
