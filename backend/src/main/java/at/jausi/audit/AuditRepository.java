package at.jausi.audit;

import java.util.List;
import org.springframework.data.repository.Repository;

/** Narrow internal persistence interface: append and bounded reads only. */
interface AuditRepository extends Repository<AuditRow, Long> {
    AuditRow save(AuditRow row);

    List<AuditRow> findTop100ByActorAccountIdOrderByIdDesc(long actorAccountId);

    List<AuditRow> findTop100ByOrderByIdDesc();
}
