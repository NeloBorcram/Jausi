package at.jausi.account;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.spy;

import at.jausi.support.ApiTest;
import at.jausi.support.TestAccount;
import java.time.Instant;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;
import org.junit.jupiter.api.AfterEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.web.server.LocalServerPort;
import org.springframework.dao.DataAccessException;
import org.springframework.dao.DataAccessResourceFailureException;
import org.springframework.mock.web.MockHttpServletRequest;
import org.springframework.mock.web.MockHttpSession;
import org.springframework.security.core.context.SecurityContext;
import org.springframework.security.core.context.SecurityContextHolder;
import org.springframework.security.web.context.HttpSessionSecurityContextRepository;
import org.springframework.session.FindByIndexNameSessionRepository;
import org.springframework.session.Session;

/** Real PostgreSQL-backed Spring Session; no staging endpoint or provider is activated. */
@ApiTest
class PersonalSessionRevocationIntegrationTest {
    @LocalServerPort int port;
    @Autowired AccountRepository accounts;
    @Autowired FindByIndexNameSessionRepository<? extends Session> sessions;

    @AfterEach
    void clearAuthentication() {
        SecurityContextHolder.clearContext();
    }

    @Test
    void revocationPreservesCurrentAndOtherAccountsButRejectsOldCookies() {
        var user = TestAccount.register(port);
        String current = onlySession(user);
        var other = user.loginOnNewDevice(port);
        var unrelated = TestAccount.register(port);
        String unrelatedId = onlySession(unrelated);
        var request = requestFor(current);
        var account = accounts.findByEmail(user.email()).orElseThrow();

        assertThat(new PersonalSessionRevocation(sessions).revokeOthers(account, request))
                .isEqualTo(1);
        assertThat(sessions.findByPrincipalName(user.email()).keySet()).containsExactly(current);
        assertThat(sessions.findById(unrelatedId)).isNotNull();
        assertThat(other.get("/api/session").status()).isEqualTo(401);
        assertThat(other.get("/api/pantry").status()).isEqualTo(401);
        assertThat(user.client().get("/api/session").status()).isEqualTo(200);
        assertThat(unrelated.client().get("/api/session").status()).isEqualTo(200);
        assertThat(new PersonalSessionRevocation(sessions).revokeOthers(account, request)).isZero();
    }

    @Test
    void staleLoadedSessionCannotBeSavedBackAfterRevocation() throws Exception {
        var user = TestAccount.register(port);
        String current = onlySession(user);
        var other = user.loginOnNewDevice(port);
        String target =
                sessions.findByPrincipalName(user.email()).keySet().stream()
                        .filter(id -> !id.equals(current))
                        .findFirst()
                        .orElseThrow();
        var request = requestFor(current);
        var account = accounts.findByEmail(user.email()).orElseThrow();
        exerciseInFlightSave(sessions, account, request, target);
        assertThat(sessions.findById(target)).isNull();
        assertThat(other.get("/api/session").status()).isEqualTo(401);
        assertThat(user.client().get("/api/session").status()).isEqualTo(200);
    }

    @Test
    void failedDeletionCannotBeReportedAsSuccessful() {
        var user = TestAccount.register(port);
        String current = onlySession(user);
        var other = user.loginOnNewDevice(port);
        String target =
                sessions.findByPrincipalName(user.email()).keySet().stream()
                        .filter(id -> !id.equals(current))
                        .findFirst()
                        .orElseThrow();
        var request = requestFor(current);
        var account = accounts.findByEmail(user.email()).orElseThrow();
        var failingStore = spy(sessions);
        doThrow(new DataAccessResourceFailureException("synthetic transaction failure"))
                .when(failingStore)
                .deleteById(target);

        assertThatThrownBy(() ->
                        new PersonalSessionRevocation(failingStore).revokeOthers(account, request))
                .isInstanceOf(IllegalStateException.class)
                .hasMessage("Local session revocation not confirmed")
                .hasNoCause();
        assertThat(sessions.findById(target)).isNotNull();
        assertThat(other.get("/api/session").status()).isEqualTo(200);
        assertThat(user.client().get("/api/session").status()).isEqualTo(200);
    }

    private <S extends Session> void exerciseInFlightSave(
            FindByIndexNameSessionRepository<S> store,
            Account account,
            MockHttpServletRequest request,
            String target)
            throws Exception {
        var loaded = new CountDownLatch(1);
        var revoked = new CountDownLatch(1);
        try (var executor = Executors.newSingleThreadExecutor()) {
            var save =
                    executor.submit(() -> {
                        S stale = store.findById(target);
                        assertThat(stale).isNotNull();
                        loaded.countDown();
                        assertThat(revoked.await(10, TimeUnit.SECONDS)).isTrue();
                        stale.setLastAccessedTime(Instant.now());
                        stale.setAttribute("in-flight-change", "test");
                        try {
                            store.save(stale);
                        } catch (DataAccessException rejected) {
                            // A database-rejected stale write is safe only while the row stays
                            // absent.
                        }
                        return null;
                    });
            try {
                assertThat(loaded.await(10, TimeUnit.SECONDS)).isTrue();
                assertThat(new PersonalSessionRevocation(store).revokeOthers(account, request))
                        .isEqualTo(1);
                assertThat(store.findById(target)).isNull();
            } finally {
                revoked.countDown();
            }
            save.get(10, TimeUnit.SECONDS);
        }
    }

    private String onlySession(TestAccount account) {
        var indexed = sessions.findByPrincipalName(account.email());
        assertThat(indexed).hasSize(1);
        return indexed.keySet().iterator().next();
    }

    private MockHttpServletRequest requestFor(String id) {
        Session current = sessions.findById(id);
        assertThat(current).isNotNull();
        SecurityContext context =
                current.getAttribute(
                        HttpSessionSecurityContextRepository.SPRING_SECURITY_CONTEXT_KEY);
        assertThat(context).isNotNull();
        SecurityContextHolder.setContext(context);
        var request = new MockHttpServletRequest();
        request.setSession(new MockHttpSession(null, id));
        return request;
    }
}
