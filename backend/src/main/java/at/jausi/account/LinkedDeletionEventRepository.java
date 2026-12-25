package at.jausi.account;

import java.util.List;
import org.springframework.data.repository.Repository;

interface LinkedDeletionEventRepository extends Repository<LinkedDeletionEventRow, Long> {
    LinkedDeletionEventRow save(LinkedDeletionEventRow row);

    List<LinkedDeletionEventRow> findTop100ByOrderByIdDesc();
}
