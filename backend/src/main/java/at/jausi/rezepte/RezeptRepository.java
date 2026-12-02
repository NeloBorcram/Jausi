package at.jausi.rezepte;

import java.util.List;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface RezeptRepository extends JpaRepository<Rezept, Long> {
    List<Rezept> findByKontoIdOrderByNameNormalisiertAsc(Long kontoId);

    Optional<Rezept> findByIdAndKontoId(Long id, Long kontoId);

    boolean existsByKontoIdAndNameNormalisiert(Long kontoId, String nameNormalisiert);
}
