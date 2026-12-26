package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.mockito.Mockito.doThrow;
import static org.mockito.Mockito.mock;
import static org.mockito.Mockito.verify;
import static org.mockito.Mockito.verifyNoInteractions;
import static org.mockito.Mockito.when;

import jakarta.mail.Message;
import jakarta.mail.Multipart;
import jakarta.mail.Part;
import jakarta.mail.Session;
import jakarta.mail.internet.InternetAddress;
import jakarta.mail.internet.MimeMessage;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import org.junit.jupiter.api.Test;
import org.springframework.mail.MailSendException;
import org.springframework.mail.javamail.JavaMailSenderImpl;

/** Inspect an actual MIME message with a fake transport; never contact the relay. */
class SmtpBetaWelcomeMailSenderTest {
    private static final String ISSUER = "https://auth.jausi.at/realms/jausi";
    private static final String FROM = "noreply@jausi.at";
    private static final String RECIPIENT = "beta@example.test";
    private static final String HOST = "smtp-relay.brevo.com";
    private static final String USER = "synthetic-user@smtp-brevo.com";
    private static final String PASSWORD = "synthetic-not-real-password";
    private final JavaMailSenderImpl mail = mock(JavaMailSenderImpl.class);
    private final BetaWelcomeMessage template = BetaWelcomeMessage.forIssuer(ISSUER);

    @Test
    void constructsMultipartWelcomeMailWithFixedSenderSingleRecipientAndEmbeddedLogo()
            throws Exception {
        var message = new MimeMessage(Session.getInstance(new Properties()));
        when(mail.createMimeMessage()).thenReturn(message);

        var sender = new SmtpBetaWelcomeMailSender(mail, template);
        sender.send(RECIPIENT);
        verify(mail).send(message);
        message.saveChanges();

        assertThat(message.getFrom()).hasSize(1);
        assertThat(((InternetAddress) message.getFrom()[0]).getAddress()).isEqualTo(FROM);
        assertThat(message.getRecipients(Message.RecipientType.TO)).hasSize(1);
        assertThat(
                        ((InternetAddress) message.getRecipients(Message.RecipientType.TO)[0])
                                .getAddress())
                .isEqualTo(RECIPIENT);
        assertThat(message.getAllRecipients()).hasSize(1);
        assertThat(message.getSubject()).isEqualTo(template.subject());

        List<Part> parts = new ArrayList<>();
        collectParts(message, parts);
        var text = parts.stream().filter(part -> mimeType(part, "text/plain")).findFirst();
        var html = parts.stream().filter(part -> mimeType(part, "text/html")).findFirst();
        var logo = parts.stream().filter(part -> mimeType(part, "image/png")).findFirst();
        assertThat(text).isPresent();
        assertThat(html).isPresent();
        assertThat(logo).isPresent();
        assertThat(text.orElseThrow().getContent().toString()).contains("https://app.jausi.at");
        assertThat(html.orElseThrow().getContent().toString())
                .contains("https://app.jausi.at", "src=\"cid:jausi-logo\"")
                .doesNotContain(RECIPIENT);
        assertThat(logo.orElseThrow().getHeader("Content-ID")).containsExactly("<jausi-logo>");
        try (var bytes = logo.orElseThrow().getInputStream()) {
            assertThat(bytes.readAllBytes())
                    .startsWith((byte) 0x89, (byte) 'P', (byte) 'N', (byte) 'G');
        }
    }

    @Test
    void rejectsHeaderInjectionMultipleAddressesAndDisplayNamesBeforeCreatingAnyMail() {
        var sender = new SmtpBetaWelcomeMailSender(mail, template);
        for (String invalid :
                List.of(
                        "",
                        "bad",
                        "Beta <beta@example.test>",
                        "beta@example.test,other@example.test",
                        "Group:beta@example.test;",
                        "beta@example.test\r\nBcc: other@example.test")) {
            assertThatThrownBy(() -> sender.send(invalid))
                    .isInstanceOf(IllegalStateException.class);
        }
        verifyNoInteractions(mail);
    }

    @Test
    void transportFailuresDoNotLeakRecipientOrProviderResponse() throws Exception {
        var message = new MimeMessage(Session.getInstance(new Properties()));
        when(mail.createMimeMessage()).thenReturn(message);
        doThrow(new MailSendException("private provider response to " + RECIPIENT))
                .when(mail)
                .send(message);
        var sender = new SmtpBetaWelcomeMailSender(mail, template);
        assertThatThrownBy(() -> sender.send(RECIPIENT))
                .isInstanceOfSatisfying(
                        IllegalStateException.class,
                        failure -> {
                            assertThat(failure.getMessage())
                                    .doesNotContain(RECIPIENT, "private provider response");
                            assertThat(failure.getCause()).isNull();
                        });
        verify(mail).send(message);
    }

    @Test
    void configurationIsExplicitBoundedAndUsesOnlyApprovedSenderAndRelay() {
        assertThat(configured("true", HOST, "2525", FROM, USER, PASSWORD, ISSUER)).isTrue();
        for (String disabled : List.of("false", "True", "")) {
            assertThat(configured(disabled, HOST, "2525", FROM, USER, PASSWORD, ISSUER)).isFalse();
        }
        assertThat(configured("true", "other.example.test", "2525", FROM, USER, PASSWORD, ISSUER))
                .isFalse();
        assertThat(configured("true", HOST, "25", FROM, USER, PASSWORD, ISSUER)).isFalse();
        assertThat(configured("true", HOST, "2525", RECIPIENT, USER, PASSWORD, ISSUER)).isFalse();
        assertThat(configured("true", HOST, "2525", FROM, "not-a-mail-user", PASSWORD, ISSUER))
                .isFalse();
        assertThat(configured("true", HOST, "2525", FROM, USER, "", ISSUER)).isFalse();
        assertThat(
                        configured(
                                "true",
                                HOST,
                                "2525",
                                FROM,
                                USER,
                                PASSWORD,
                                "https://other.example.test"))
                .isFalse();
    }

    private static boolean configured(
            String enabled,
            String host,
            String port,
            String from,
            String user,
            String password,
            String issuer) {
        return new SmtpBetaWelcomeMailSender(enabled, host, port, from, user, password, issuer)
                .configured();
    }

    private static void collectParts(Part part, List<Part> destination) throws Exception {
        if (part.isMimeType("multipart/*")) {
            var multipart = (Multipart) part.getContent();
            for (int i = 0; i < multipart.getCount(); i++) {
                collectParts(multipart.getBodyPart(i), destination);
            }
        } else {
            destination.add(part);
        }
    }

    private static boolean mimeType(Part part, String contentType) {
        try {
            return part.isMimeType(contentType);
        } catch (Exception failed) {
            throw new AssertionError("Invalid MIME content", failed);
        }
    }
}
