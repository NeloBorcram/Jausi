package at.jausi.catalog;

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

    protected Ingredient() {
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }
}
