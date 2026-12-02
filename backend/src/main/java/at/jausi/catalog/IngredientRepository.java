package at.jausi.catalog;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.Repository;
import org.springframework.data.repository.query.Param;

/** Read-only: the catalog changes only through migrations. */
public interface IngredientRepository extends Repository<Ingredient, Long> {
    Optional<Ingredient> findById(Long id);

    List<Ingredient> findAllByOrderByNameAsc();

    /** Whole catalog, sorted alphabetically ignoring case. */
    @Query("select i from Ingredient i order by lower(i.name), i.name")
    List<Ingredient> findAllSortedByName();

    /** Names containing the text ignoring case; locate() avoids LIKE wildcards in the text. */
    @Query("""
        select i from Ingredient i
        where locate(lower(:text), lower(i.name)) > 0
        order by lower(i.name), i.name""")
    List<Ingredient> findByNameContainingSortedByName(@Param("text") String text);

    List<Ingredient> findAllByIdIn(Collection<Long> ids);

    boolean existsById(Long id);

    long count();
}
