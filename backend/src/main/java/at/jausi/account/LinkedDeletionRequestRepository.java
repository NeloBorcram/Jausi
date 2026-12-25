package at.jausi.account;

import java.util.List;
import java.util.Optional;
import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface LinkedDeletionRequestRepository extends JpaRepository<LinkedDeletionRequestRow, Long> {
    Optional<LinkedDeletionRequestRow> findByOperationId(UUID operationId);

    List<LinkedDeletionRequestRow> findTop1ByOrderByRequestedAtAsc();
}
