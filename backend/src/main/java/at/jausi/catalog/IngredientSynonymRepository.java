package at.jausi.catalog;

import java.util.List;
import org.springframework.data.repository.Repository;

/** Read-only: synonyms change only through migrations. */
interface IngredientSynonymRepository extends Repository<IngredientSynonym, IngredientSynonym.Key> {
    List<IngredientSynonym> findByLanguage(String language);
}
