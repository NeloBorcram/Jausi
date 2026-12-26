package at.jausi.feature;

import jakarta.mail.MessagingException;
import jakarta.mail.internet.InternetAddress;
import java.nio.charset.StandardCharsets;
import java.util.Properties;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.core.io.ClassPathResource;
import org.springframework.mail.javamail.JavaMailSenderImpl;
import org.springframework.mail.javamail.MimeMessageHelper;
import org.springframework.stereotype.Component;

/** Optional, dedicated mail relay. No auto-discovery of SMTP servers or secret logging. */
@Component
class SmtpBetaWelcomeMailSender implements BetaWelcomeMailSender {
    static final String FROM = "noreply@jausi.at";
    private static final String HOST = "smtp-relay.brevo.com";
    private final JavaMailSenderImpl sender;
    private final BetaWelcomeMessage template;

    @Autowired
    SmtpBetaWelcomeMailSender(
            @Value("${jausi.beta.mail.enabled:false}") String enabled,
            @Value("${jausi.beta.mail.host:}") String host,
            @Value("${jausi.beta.mail.port:}") String port,
            @Value("${jausi.beta.mail.from:}") String from,
            @Value("${jausi.beta.mail.username:}") String username,
            @Value("${jausi.beta.mail.password:}") String password,
            @Value("${spring.security.oauth2.client.provider.keycloak.issuer-uri:}")
                    String issuer) {
        if (!"true".equals(enabled)
                || !HOST.equals(host)
                || !"2525".equals(port)
                || !FROM.equals(from)
                || username == null
                || !username.matches("[A-Za-z0-9._%+-]{1,200}@smtp-brevo\\.com")
                || password == null
                || !password.matches("[A-Za-z0-9._~+/-]{20,256}")
                || !("https://auth-staging.jausi.at/realms/jausi".equals(issuer)
                        || "https://auth.jausi.at/realms/jausi".equals(issuer))) {
            sender = null;
            template = null;
            return;
        }
        template = BetaWelcomeMessage.forIssuer(issuer);
        sender = new JavaMailSenderImpl();
        sender.setHost(HOST);
        sender.setPort(2525);
        sender.setUsername(username);
        sender.setPassword(password);
        sender.setDefaultEncoding(StandardCharsets.UTF_8.name());
        Properties properties = new Properties();
        properties.setProperty("mail.smtp.auth", "true");
        properties.setProperty("mail.smtp.from", FROM);
        properties.setProperty("mail.smtp.starttls.enable", "true");
        properties.setProperty("mail.smtp.starttls.required", "true");
        properties.setProperty("mail.smtp.ssl.checkserveridentity", "true");
        properties.setProperty("mail.smtp.connectiontimeout", "3000");
        properties.setProperty("mail.smtp.timeout", "3000");
        properties.setProperty("mail.smtp.writetimeout", "3000");
        properties.setProperty("mail.debug", "false");
        sender.setJavaMailProperties(properties);
    }

    SmtpBetaWelcomeMailSender(JavaMailSenderImpl sender, BetaWelcomeMessage template) {
        this.sender = sender;
        this.template = template;
    }

    @Override
    public boolean configured() {
        return sender != null;
    }

    @Override
    public void send(String recipient) {
        if (!configured()) throw new IllegalStateException("Mail unavailable");
        try {
            // Validate one address, without display name, group syntax, or line injection.
            if (recipient == null
                    || recipient.isBlank()
                    || recipient.length() > 254
                    || recipient.chars().anyMatch(Character::isISOControl)) {
                throw new MessagingException("Invalid recipient");
            }
            InternetAddress address = new InternetAddress(recipient, true);
            address.validate();
            if (address.getPersonal() != null
                    || address.isGroup()
                    || !recipient.equals(address.getAddress())) {
                throw new MessagingException("Invalid recipient");
            }
            var message = sender.createMimeMessage();
            var helper = new MimeMessageHelper(message, true, StandardCharsets.UTF_8.name());
            helper.setFrom(FROM, "Jausi");
            helper.setTo(address);
            helper.setSubject(template.subject());
            helper.setText(template.text(), template.html());
            helper.addInline(
                    "jausi-logo", new ClassPathResource("mail/jausi-icon.png"), "image/png");
            sender.send(message);
        } catch (MessagingException
                | java.io.UnsupportedEncodingException
                | RuntimeException unavailable) {
            // Mail library exceptions may carry addresses or server replies; do not retain them.
            throw new IllegalStateException("Mail submission unavailable");
        }
    }
}
