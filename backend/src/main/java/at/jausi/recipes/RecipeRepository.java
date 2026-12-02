package at.jausi.recipes;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RecipeRepository extends JpaRepository<Recipe, Long> {
    List<Recipe> findByAccountIdOrderByNormalizedNameAsc(Long accountId);

    Optional<Recipe> findByIdAndAccountId(Long id, Long accountId);

    boolean existsByAccountIdAndNormalizedName(Long accountId, String normalizedName);
}
