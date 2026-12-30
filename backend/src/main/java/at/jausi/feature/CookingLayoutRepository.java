package at.jausi.feature;

import jakarta.persistence.LockModeType;
import java.util.Optional;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;

interface CookingLayoutRepository extends JpaRepository<CookingLayoutSetting, Integer> {
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select s from CookingLayoutSetting s where s.id = 1")
    Optional<CookingLayoutSetting> locked();
}
