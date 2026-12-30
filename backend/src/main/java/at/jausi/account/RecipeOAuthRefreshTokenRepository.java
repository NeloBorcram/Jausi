package at.jausi.account;

import java.util.UUID;
import org.springframework.data.jpa.repository.JpaRepository;

interface RecipeOAuthRefreshTokenRepository extends JpaRepository<RecipeOAuthRefreshToken, String> {
    long countByConnectionId(UUID connectionId);
}
