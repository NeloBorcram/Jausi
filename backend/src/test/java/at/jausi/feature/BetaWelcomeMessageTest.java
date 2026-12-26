package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.Locale;
import org.junit.jupiter.api.Test;

/** The invitation must be a minimal Jausi message, not an arbitrary template or link. */
class BetaWelcomeMessageTest {
    @Test
    void templateHasMatchingPlainTextAndHtmlProductLinksAndNoUserData() {
        for (String environment : List.of("staging", "production")) {
            boolean staging = "staging".equals(environment);
            String issuer =
                    staging
                            ? "https://auth-staging.jausi.at/realms/jausi"
                            : "https://auth.jausi.at/realms/jausi";
            String expected =
                    staging ? "https://app-staging.jausi.at" : "https://app.jausi.at";
            String wrong =
                    staging ? "https://app.jausi.at" : "https://app-staging.jausi.at";
            var message = BetaWelcomeMessage.forIssuer(issuer);

            assertThat(message.subject()).containsIgnoringCase("Jausi").doesNotContain("\r", "\n");
            assertThat(message.text()).contains(expected).doesNotContain(wrong);
            assertThat(message.html()).contains(expected).doesNotContain(wrong);
            String html = message.html().toLowerCase(Locale.ROOT);
            assertThat(html)
                    .doesNotContain(
                            "<script", "<iframe", "javascript:", "<form", "onerror=", "onclick=");
            assertThat(message.text()).doesNotContain("{{", "${", "<script");
            assertThat(message.html()).doesNotContain("{{", "${", "<script");
            assertThat(message.html()).contains("href=");
        }
    }

    @Test
    void rejectsForgedIssuerRatherThanInterpolatingAttackerControlledLinksOrMarkup() {
        for (String issuer :
                List.of(
                        "",
                        "https://auth.jausi.at.evil.example/realms/jausi",
                        "http://auth.jausi.at/realms/jausi",
                        "https://auth.jausi.at/realms/jausi?next=https://evil.example",
                        "https://auth.jausi.at/realms/jausi\"><img src=x onerror=alert(1)>")) {
            assertThatThrownBy(() -> BetaWelcomeMessage.forIssuer(issuer))
                    .isInstanceOf(IllegalArgumentException.class);
        }
    }
}
