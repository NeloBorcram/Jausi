package at.jausi.konto;

import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;

public interface KontoRepository extends JpaRepository<Konto, Long> {
    Optional<Konto> findByEmail(String email);

    boolean existsByEmail(String email);
}
