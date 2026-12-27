package at.jausi.shopping;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import at.jausi.web.ApiException;
import java.time.Duration;
import java.time.Instant;
import org.junit.jupiter.api.Test;

class ShoppingGuestTokenTest {
    @Test
    void generatedLinkIsRandomAndHashIsDerivedFromTheCredential() {
        Instant now = Instant.parse("2026-12-27T00:00:00Z");
        var first = ShoppingGuestToken.issue(now);
        var second = ShoppingGuestToken.issue(now);
        assertThat(first.secret()).matches("[A-Za-z0-9_-]{43}").isNotEqualTo(second.secret());
        assertThat(first.hash()).matches("[a-f0-9]{64}").isNotEqualTo(first.secret());
        assertThat(ShoppingGuestToken.hashHeader(first.secret())).isEqualTo(first.hash());
        assertThat(first.expiresAt()).isEqualTo(now.plus(Duration.ofHours(72)));
        assertThat(first.toString()).doesNotContain(first.secret(), first.hash());
    }

    @Test
    void malformedOrMissingCapabilityDoesNotReachTheStore() {
        for (String value :
                new String[] {
                    null,
                    "",
                    "Basic " + "a".repeat(43),
                    "a".repeat(44),
                    "a".repeat(42) + "+",
                    "a".repeat(43) + " "
                }) {
            assertThatThrownBy(() -> ShoppingGuestToken.hashHeader(value))
                    .isInstanceOf(ApiException.class);
        }
    }

    @Test
    void expiryIsExclusiveAndRevokingClearsTheGrant() {
        var list = new ShoppingListRow(1, "Weekly");
        var now = Instant.parse("2026-12-27T00:00:00Z");
        var link = ShoppingGuestToken.issue(now);
        assertThat(list.guestLinkActive(now)).isFalse();
        list.grantGuest(link.hash(), link.expiresAt());
        assertThat(list.guestLinkActive(link.expiresAt().minusNanos(1))).isTrue();
        assertThat(list.guestLinkActive(link.expiresAt())).isFalse();
        list.revokeGuest();
        assertThat(list.guestExpiresAt()).isNull();
        assertThat(list.guestLinkActive(now)).isFalse();
    }
}
