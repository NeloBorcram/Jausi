package at.jausi.vorrat;

import java.util.List;
import org.springframework.data.jpa.repository.JpaRepository;

public interface VorratseintragRepository extends JpaRepository<Vorratseintrag, VorratseintragId> {
    List<Vorratseintrag> findByKontoId(Long kontoId);

    boolean existsByKontoIdAndZutatId(Long kontoId, Long zutatId);
}
