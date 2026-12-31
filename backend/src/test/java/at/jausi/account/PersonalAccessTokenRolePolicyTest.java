package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import at.jausi.support.ApiTest;
import at.jausi.web.ApiException;
import java.util.List;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.transaction.annotation.Transactional;

@ApiTest
@Transactional
class PersonalAccessTokenRolePolicyTest {
    @Autowired PersonalAccessTokenRolePolicy policy;

    @Test
    void defaultsAllowAdministratorsAndModeratorsAndSupportRevisionedChanges() {
        var before = policy.read();
        assertThat(before.roles())
                .containsExactlyInAnyOrder(AppRole.OWNER, AppRole.ADMIN, AppRole.MODERATOR);
        var changed = policy.change(List.of(AppRole.USER, AppRole.MODERATOR), before.revision());
        assertThat(changed.roles()).containsExactlyInAnyOrder(AppRole.USER, AppRole.MODERATOR);
        assertThat(changed.revision()).isEqualTo(before.revision() + 1);
        assertThatThrownBy(() -> policy.change(List.of(AppRole.OWNER), before.revision()))
                .isInstanceOf(ApiException.class);
        assertThat(policy.change(List.of(), changed.revision()).roles()).isEmpty();
    }

    @Test
    void rejectsUnsupportedAndDuplicateRoles() {
        var revision = policy.read().revision();
        assertThatThrownBy(() -> policy.change(List.of(AppRole.DEV), revision))
                .isInstanceOf(ApiException.class);
        assertThatThrownBy(() -> policy.change(List.of(AppRole.USER, AppRole.USER), revision))
                .isInstanceOf(ApiException.class);
        assertThat(policy.read().revision()).isEqualTo(revision);
    }
}
