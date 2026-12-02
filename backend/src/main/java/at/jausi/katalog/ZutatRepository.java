package at.jausi.katalog;

import java.util.Collection;
import java.util.List;
import java.util.Optional;
import org.springframework.data.repository.Repository;

/** Nur lesend: Der Katalog ändert sich ausschließlich über Migrationen. */
public interface ZutatRepository extends Repository<Zutat, Long> {
    Optional<Zutat> findById(Long id);

    List<Zutat> findAllByOrderByNameAsc();

    List<Zutat> findAllByIdIn(Collection<Long> ids);

    boolean existsById(Long id);

    long count();
}
