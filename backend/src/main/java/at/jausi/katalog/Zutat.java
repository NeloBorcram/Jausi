package at.jausi.katalog;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import org.hibernate.annotations.Immutable;

/** Eintrag im Zutatenkatalog; gepflegt über Migrationen, nicht über die API. */
@Entity
@Immutable
@Table(name = "zutat")
public class Zutat {
    @Id
    private Long id;

    @Column(nullable = false)
    private String name;

    protected Zutat() {
    }

    public Long getId() {
        return id;
    }

    public String getName() {
        return name;
    }
}
