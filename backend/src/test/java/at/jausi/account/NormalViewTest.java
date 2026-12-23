package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;

import org.junit.jupiter.api.Test;
import org.springframework.mock.web.MockHttpSession;

class NormalViewTest {
    private static final long ACCOUNT = 42L;
    private static final long OTHER = 43L;
    private final NormalView view = new NormalView();

    @Test
    void absentSessionOrMarkerDoesNotSuppressAnOtherwiseAuthorizedSession() {
        assertThat(view.enabled(null, ACCOUNT)).isFalse();
        assertThat(view.enabled(new MockHttpSession(), ACCOUNT)).isFalse();
    }

    @Test
    void enteringSuppressesAllPrivilegesOnlyInThatSession() {
        var first = new MockHttpSession();
        var second = new MockHttpSession();
        view.enable(first, ACCOUNT);
        assertThat(view.enabled(first, ACCOUNT)).isTrue();
        assertThat(view.enabled(second, ACCOUNT)).isFalse();
        view.disable(first, ACCOUNT);
        assertThat(view.enabled(first, ACCOUNT)).isFalse();
    }

    @Test
    void mismatchedAccountCannotClearSuppressionInAnExistingSession() {
        var session = new MockHttpSession();
        view.enable(session, ACCOUNT);
        assertThat(view.enabled(session, OTHER)).isTrue();
        view.disable(session, OTHER);
        assertThat(view.enabled(session, ACCOUNT)).isTrue();
        assertThat(view.enabled(session, OTHER)).isTrue();
    }

    @Test
    void invalidMarkerRemainsSuppressedRatherThanRestoringPrivilege() {
        var session = new MockHttpSession();
        view.enable(session, ACCOUNT);
        var names = session.getAttributeNames();
        while (names.hasMoreElements()) {
            session.setAttribute(names.nextElement(), "invalid-marker");
        }
        assertThat(view.enabled(session, ACCOUNT)).isTrue();
        view.disable(session, ACCOUNT);
        assertThat(view.enabled(session, ACCOUNT)).isTrue();
    }
}
