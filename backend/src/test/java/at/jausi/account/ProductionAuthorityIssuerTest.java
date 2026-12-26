package at.jausi.account;

import static org.assertj.core.api.Assertions.*;
import static org.mockito.Mockito.*;

import at.jausi.account.AdminIdentityMutation.TargetAuthority;
import at.jausi.account.AdminIdentityMutation.TargetState;
import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.util.HexFormat;
import java.util.Set;
import org.junit.jupiter.api.Test;

class ProductionAuthorityIssuerTest {
    @Test
    void productionBindingCanAuthorizeButNeverWithStagingDigest() throws Exception {
        String issuer = "https://auth.jausi.at/realms/jausi";
        var current = mock(CurrentAccount.class);
        var roles = mock(CurrentRoles.class);
        var reader = mock(TargetAuthority.class);
        var account = mock(Account.class);
        var owner = Set.of(AppRole.USER, AppRole.OWNER);
        when(current.get()).thenReturn(account);
        when(account.getId()).thenReturn(1L);
        when(account.isLinked()).thenReturn(true);
        when(account.matchesIdentity(issuer, "synthetic-actor")).thenReturn(true);
        when(roles.sensitiveRoles()).thenReturn(owner);
        String actorDigest =
                HexFormat.of()
                        .formatHex(
                                MessageDigest.getInstance("SHA-256")
                                        .digest(
                                                (issuer + "\nsynthetic-actor")
                                                        .getBytes(StandardCharsets.UTF_8)));
        String targetDigest =
                HexFormat.of()
                        .formatHex(
                                MessageDigest.getInstance("SHA-256")
                                        .digest(
                                                (issuer + "\nsynthetic-target")
                                                        .getBytes(StandardCharsets.UTF_8)));
        when(reader.read(1L))
                .thenReturn(
                        new TargetState(1L, "synthetic-actor", actorDigest, true, owner, false));
        when(reader.read(2L))
                .thenReturn(
                        new TargetState(
                                2L,
                                "synthetic-target",
                                targetDigest,
                                true,
                                Set.of(AppRole.USER),
                                true));
        var authority = new AdminOperationAuthority(current, roles, reader, issuer);
        assertThat(authority.observe(1, 2).targetBindingDigest()).isEqualTo(targetDigest);
        assertThatThrownBy(() -> new AdminOperationAuthority(current, roles, reader).observe(1, 2))
                .isInstanceOf(IllegalStateException.class);
        assertThatThrownBy(() ->
                        new AdminOperationAuthority(
                                current, roles, reader, "https://unrelated.invalid"))
                .isInstanceOf(IllegalArgumentException.class);
    }
}
