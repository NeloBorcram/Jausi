# Temporary exact-version backport of Keycloak #53313. Never used for production by this setup.
FROM quay.io/keycloak/keycloak:26.8.4 AS upstream
FROM eclipse-temurin:21-jdk AS compile
COPY --from=upstream /opt/keycloak/lib/lib/main/ /keycloak/
COPY FGAPEvaluation.java /src/FGAPEvaluation.java
RUN set -eux; \
    jar=/keycloak/org.keycloak.keycloak-server-spi-private-26.8.4.jar; \
    class=org/keycloak/authorization/fgap/evaluation/FGAPEvaluation.class; \
    test -f "$jar"; \
    jar tf "$jar" | grep -Fx "$class"; \
    mkdir /classes; \
    javac -J-Xmx256m --release 21 -cp '/keycloak/*' -d /classes /src/FGAPEvaluation.java; \
    test "$(find /classes -type f | wc -l)" -eq 1; \
    jar uf "$jar" -C /classes "$class"; \
    cp "$jar" /patched.jar
FROM upstream
COPY --from=compile --chown=1000:0 /patched.jar /opt/keycloak/lib/lib/main/org.keycloak.keycloak-server-spi-private-26.8.4.jar
LABEL org.opencontainers.image.description="Keycloak 26.8.4 with upstream FGAP scope-denial backport #53313"
