package at.jausi.account;

import static org.junit.jupiter.api.Assertions.assertEquals;
import static org.junit.jupiter.api.Assertions.assertThrows;

import com.nimbusds.jose.JOSEObjectType;
import com.nimbusds.jose.JWSAlgorithm;
import com.nimbusds.jose.JWSHeader;
import com.nimbusds.jose.crypto.RSASSASigner;
import com.nimbusds.jose.jwk.RSAKey;
import com.nimbusds.jose.jwk.gen.RSAKeyGenerator;
import com.nimbusds.jwt.JWTClaimsSet;
import com.nimbusds.jwt.SignedJWT;
import java.time.Clock;
import java.time.Instant;
import java.time.ZoneOffset;
import java.util.Date;
import java.util.List;
import java.util.Map;
import java.util.function.Consumer;
import org.junit.jupiter.api.BeforeAll;
import org.junit.jupiter.api.Test;
import org.springframework.security.oauth2.jose.jws.SignatureAlgorithm;
import org.springframework.security.oauth2.jwt.JwtException;
import org.springframework.security.oauth2.jwt.JwtTimestampValidator;
import org.springframework.security.oauth2.jwt.NimbusJwtDecoder;

class BackChannelLogoutTokenVerifierTest {
    private static final String ISSUER = "https://auth.example.invalid/realms/jausi";
    private static final String EVENT = "http://schemas.openid.net/event/backchannel-logout";
    private static final Instant NOW = Instant.now();
    private static RSAKey key;
    private static BackChannelLogoutTokenVerifier verifier;

    @BeforeAll
    static void setup() throws Exception {
        key = new RSAKeyGenerator(2048).generate();
        var decoder =
                NimbusJwtDecoder.withPublicKey(key.toRSAPublicKey())
                        .signatureAlgorithm(SignatureAlgorithm.RS256)
                        .validateType(false)
                        .build();
        // Dedicated logout decoder: the ordinary JWT type validator rejects logout+jwt.
        // The verifier itself enforces allowed types and raw signed timestamps.
        decoder.setJwtValidator(new JwtTimestampValidator());
        verifier =
                new BackChannelLogoutTokenVerifier(
                        decoder, ISSUER, "jausi", Clock.fixed(NOW, ZoneOffset.UTC));
    }

    private JWTClaimsSet.Builder claims() {
        return new JWTClaimsSet.Builder()
                .issuer(ISSUER)
                .audience("jausi")
                .issueTime(Date.from(NOW.minusSeconds(5)))
                .expirationTime(Date.from(NOW.plusSeconds(180)))
                .jwtID("logout-1")
                .subject("user-1")
                .claim("sid", "session-1")
                .claim("events", Map.of(EVENT, Map.of()));
    }

    private String sign(JWTClaimsSet.Builder claims, RSAKey signingKey) throws Exception {
        var jwt =
                new SignedJWT(
                        new JWSHeader.Builder(JWSAlgorithm.RS256)
                                .type(new JOSEObjectType("logout+jwt"))
                                .build(),
                        claims.build());
        jwt.sign(new RSASSASigner(signingKey));
        return jwt.serialize();
    }

    private void rejects(Consumer<JWTClaimsSet.Builder> change) throws Exception {
        var claims = claims();
        change.accept(claims);
        String token = sign(claims, key);
        assertThrows(JwtException.class, () -> verifier.verify(token));
    }

    @Test
    void acceptsSignedSessionLogout() throws Exception {
        assertEquals("session-1", verifier.verify(sign(claims(), key)).getClaimAsString("sid"));
    }

    @Test
    void rejectsWrongSignature() throws Exception {
        String token = sign(claims(), new RSAKeyGenerator(2048).generate());
        assertThrows(JwtException.class, () -> verifier.verify(token));
    }

    @Test
    void rejectsWrongIssuerAndAudiences() throws Exception {
        rejects(c -> c.issuer("https://other.example.invalid"));
        rejects(c -> c.audience("other"));
        rejects(c -> c.audience(List.of("jausi", "other")));
    }

    @Test
    void rejectsNonceAndMissingOrWrongEvent() throws Exception {
        rejects(c -> c.claim("nonce", "authentication-nonce"));
        rejects(c -> c.claim("events", null));
        rejects(c -> c.claim("events", Map.of("other", Map.of())));
        rejects(c -> c.claim("events", Map.of(EVENT, "logout")));
    }

    @Test
    void rejectsUnscopedOrInvalidSessionAndTokenIdentifiers() throws Exception {
        rejects(c -> c.claim("sid", null));
        rejects(c -> c.claim("sid", ""));
        rejects(c -> c.claim("sid", 123));
        rejects(c -> c.jwtID(null));
        rejects(c -> c.jwtID(" "));
    }

    @Test
    void rejectsMissingOrOutOfRangeTimestamps() throws Exception {
        rejects(c -> c.issueTime(null));
        rejects(c -> c.issueTime(Date.from(NOW.minusSeconds(301))));
        rejects(c -> c.issueTime(Date.from(NOW.plusSeconds(31))));
        rejects(c -> c.expirationTime(null));
        rejects(c -> c.expirationTime(Date.from(NOW.minusSeconds(120))));
    }
}
