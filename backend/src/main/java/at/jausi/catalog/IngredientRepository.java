package at.jausi.catalog;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;

/** Read-only: the catalog changes only through migrations. */
public interface IngredientRepository extends Repository<Ingredient, Long> {
    Optional<Ingredient> findById(Long id);

    /** Whole catalog, sorted alphabetically ignoring case. */
    @Query("select i from Ingredient i order by lower(i.name), i.name")
    List<Ingredient> findAllSortedByName();

    List<Ingredient> findAll();

    List<Ingredient> findAllByIdIn(Collection<Long> ids);

    boolean existsById(Long id);

    long count();
}
