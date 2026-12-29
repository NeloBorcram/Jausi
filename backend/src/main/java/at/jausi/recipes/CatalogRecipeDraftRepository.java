package at.jausi.recipes;

import jakarta.persistence.LockModeType;
import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

interface CatalogRecipeDraftRepository extends JpaRepository<CatalogRecipeDraft, UUID> {
    List<CatalogRecipeDraft> findTop100ByStateOrderById(String state);

    List<CatalogRecipeDraft> findTop100ByOrderById();

    Optional<CatalogRecipeDraft> findByIdAndState(UUID id, String state);

    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select d from CatalogRecipeDraft d where d.id = :id")
    Optional<CatalogRecipeDraft> locked(@Param("id") UUID id);
}
