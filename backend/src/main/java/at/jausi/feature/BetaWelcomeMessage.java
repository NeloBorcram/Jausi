package at.jausi.feature;

/** Small, accessible multipart template: no tracking, external images, login token or user data. */
record BetaWelcomeMessage(String subject, String text, String html) {
    static BetaWelcomeMessage forIssuer(String issuer) {
        String app =
                switch (issuer) {
                    case "https://auth-staging.jausi.at/realms/jausi" ->
                            "https://app-staging.jausi.at";
                    case "https://auth.jausi.at/realms/jausi" -> "https://app.jausi.at";
                    default -> throw new IllegalArgumentException("Unapproved mail environment");
                };
        return new BetaWelcomeMessage(
                "Willkommen im Jausi-Beta-Team! / Welcome to Jausi Beta!",
                """
                Willkommen bei Jausi Beta!

                Dein Konto wurde für Beta-Funktionen freigeschaltet. Entdecke neue Funktionen,
                bevor sie allgemein verfügbar sind. Melde dich wie gewohnt bei Jausi an:
                %s

                Danke, dass du Jausi mit uns weiterentwickelst!
                Diese Nachricht wurde automatisch versendet.

                Welcome to Jausi Beta!

                Your account has been granted beta access. Explore new features before they
                become generally available. Sign in to Jausi as usual:
                %s

                Thank you for helping us improve Jausi!
                This is an automated message.
                """
                        .formatted(app, app),
                """
                <!doctype html>
                <html lang="de">
                  <body style="margin:0;background:#f2f1e8;color:#173c31;font-family:Arial,sans-serif">
                    <main style="max-width:560px;margin:0 auto;padding:24px">
                      <div style="background:#173c31;color:#ffffff;padding:24px;border-radius:12px">
                        <img src="cid:jausi-logo" alt="Jausi" width="64" height="64" style="display:block;border-radius:12px">
                        <p style="font-size:20px;margin:8px 0 0">Jausi</p>
                        <h1 style="font-size:28px;line-height:1.3">Willkommen im Beta-Team!</h1>
                        <p style="background:#ffd765;color:#173c31;padding:10px;border-radius:5px">
                          Du hast Beta-Zugang.
                        </p>
                      </div>
                      <section style="background:#ffffff;padding:24px;margin-top:12px;border-radius:12px">
                        <p>Dein Konto wurde für Beta-Funktionen freigeschaltet. Entdecke neue Funktionen,
                          bevor sie allgemein verfügbar sind. Melde dich wie gewohnt bei Jausi an.</p>
                        <p><a href="%s" style="background:#173c31;color:#ffffff;padding:12px 20px;
                          display:inline-block;border-radius:6px">Jausi öffnen</a></p>
                        <p>Danke, dass du Jausi mit uns weiterentwickelst!</p>
                        <hr style="border:0;border-top:1px solid #cccccc;margin:24px 0">
                        <section lang="en">
                          <h2>Welcome to Jausi Beta!</h2>
                          <p>Your account has been granted beta access. Explore new features before
                            they become generally available. Sign in to Jausi as usual.</p>
                          <p><a href="%s" style="color:#173c31">Open Jausi</a></p>
                          <p>Thank you for helping us improve Jausi!</p>
                        </section>
                      </section>
                      <p style="font-size:14px;line-height:1.5">Automatische Nachricht / Automated message.
                        Bitte nicht antworten / Please do not reply.</p>
                    </main>
                  </body>
                </html>
                """
                        .formatted(app, app));
    }
}
