package at.jausi.feature;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import jakarta.mail.Message;
import jakarta.mail.Session;
import jakarta.mail.internet.MimeMessage;

import org.junit.jupiter.api.Test;
import org.springframework.mail.javamail.JavaMailSenderImpl;

import java.io.BufferedReader;
import java.io.ByteArrayInputStream;
import java.io.InputStreamReader;
import java.io.OutputStreamWriter;
import java.io.PrintWriter;
import java.net.InetAddress;
import java.net.ServerSocket;
import java.net.Socket;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.List;
import java.util.Properties;
import java.util.concurrent.Executors;
import java.util.concurrent.TimeUnit;

/** Real SMTP submission on an isolated loopback socket. Never sends external mail. */
class BetaWelcomeSmtpTransportTest {
    private static final String FROM = "noreply@jausi.at";
    private static final String RECIPIENT = "beta@example.test";
    private static final String ISSUER = "https://auth-staging.jausi.at/realms/jausi";

    @Test
    void acceptsOneEnvelopeAndActualMimeMessage() throws Exception {
        var received = exchange(false);
        assertThat(received.commands())
                .contains("MAIL FROM:<" + FROM + ">", "RCPT TO:<" + RECIPIENT + ">", "DATA");
        assertThat(
                        received.commands().stream()
                                .filter(command -> command.startsWith("RCPT TO:"))
                                .toList())
                .containsExactly("RCPT TO:<" + RECIPIENT + ">");
        var message =
                new MimeMessage(
                        Session.getInstance(new Properties()),
                        new ByteArrayInputStream(
                                received.data().getBytes(StandardCharsets.US_ASCII)));
        assertThat(message.getAllRecipients()).hasSize(1);
        assertThat(message.getRecipients(Message.RecipientType.TO)[0].toString())
                .isEqualTo(RECIPIENT);
        assertThat(message.getSubject()).isEqualTo(BetaWelcomeMessage.forIssuer(ISSUER).subject());
        assertThat(message.isMimeType("multipart/*")).isTrue();
        assertThat(received.data()).contains("Content-ID: <jausi-logo>");
    }

    @Test
    void rejectedRecipientIsNotReportedAsAccepted() throws Exception {
        var received = exchange(true);
        assertThat(received.commands()).contains("RCPT TO:<" + RECIPIENT + ">");
        assertThat(received.commands()).doesNotContain("DATA");
        assertThat(received.data()).isEmpty();
    }

    private static Received exchange(boolean rejected) throws Exception {
        // TLS/auth are exercised separately by the host relay probe. Here test the actual
        // JavaMail protocol, content, and recipient acceptance without using real credentials.
        try (var socket = new ServerSocket(0, 1, InetAddress.getLoopbackAddress());
                var executor = Executors.newSingleThreadExecutor()) {
            socket.setSoTimeout(5000);
            var received = executor.submit(() -> receive(socket, rejected));
            var mail = new JavaMailSenderImpl();
            mail.setHost(socket.getInetAddress().getHostAddress());
            mail.setPort(socket.getLocalPort());
            var settings = new Properties();
            settings.setProperty("mail.smtp.from", FROM);
            settings.setProperty("mail.smtp.connectiontimeout", "3000");
            settings.setProperty("mail.smtp.timeout", "3000");
            settings.setProperty("mail.smtp.writetimeout", "3000");
            mail.setJavaMailProperties(settings);
            var sender = new SmtpBetaWelcomeMailSender(mail, BetaWelcomeMessage.forIssuer(ISSUER));
            if (rejected) {
                assertThatThrownBy(() -> sender.send(RECIPIENT))
                        .isInstanceOf(IllegalStateException.class)
                        .hasMessage("Mail submission unavailable");
            } else {
                sender.send(RECIPIENT);
            }
            return received.get(6, TimeUnit.SECONDS);
        }
    }

    private static Received receive(ServerSocket server, boolean rejected) throws Exception {
        try (Socket connection = server.accept();
                var reader =
                        new BufferedReader(
                                new InputStreamReader(
                                        connection.getInputStream(), StandardCharsets.US_ASCII));
                var writer =
                        new PrintWriter(
                                new OutputStreamWriter(
                                        connection.getOutputStream(), StandardCharsets.US_ASCII),
                                true)) {
            connection.setSoTimeout(5000);
            reply(writer, "220 jausi-fixture ESMTP");
            List<String> commands = new ArrayList<>();
            var message = new StringBuilder();
            String line;
            while ((line = reader.readLine()) != null) {
                commands.add(line);
                if (line.startsWith("EHLO ") || line.startsWith("HELO ")) {
                    reply(writer, "250 jausi-fixture");
                } else if (line.startsWith("MAIL FROM:") || line.equals("RSET")) {
                    reply(writer, "250 OK");
                } else if (line.equals("RCPT TO:<" + RECIPIENT + ">")) {
                    reply(writer, rejected ? "550 Mailbox unavailable" : "250 OK");
                } else if (line.equals("DATA") && !rejected) {
                    reply(writer, "354 End data with <CRLF>.<CRLF>");
                    while ((line = reader.readLine()) != null && !line.equals(".")) {
                        message.append(line.startsWith("..") ? line.substring(1) : line)
                                .append("\r\n");
                    }
                    reply(writer, "250 Queued");
                } else if (line.equals("QUIT")) {
                    reply(writer, "221 Bye");
                    break;
                } else {
                    reply(writer, "500 Unexpected command");
                }
            }
            return new Received(commands, message.toString());
        }
    }

    private static void reply(PrintWriter writer, String line) {
        writer.print(line + "\r\n");
        writer.flush();
    }

    private record Received(List<String> commands, String data) {}
}
