# Jausi ohne lokales Java und Node: baut Frontend und Backend im Container.
# Tests laufen in der CI, hier werden sie übersprungen.

FROM node:24-alpine AS frontend
WORKDIR /build/frontend
COPY VERSION /build/VERSION
COPY frontend/package.json frontend/package-lock.json ./
RUN --mount=type=cache,target=/root/.npm npm ci
COPY frontend/ ./
RUN npm run build

FROM eclipse-temurin:21-jdk AS backend
WORKDIR /build/backend
COPY VERSION /build/VERSION
COPY backend/mvnw backend/pom.xml ./
COPY backend/.mvn .mvn
RUN --mount=type=cache,target=/root/.m2 bash mvnw -B -q dependency:go-offline
COPY api/openapi.yaml /build/api/openapi.yaml
COPY backend/src src
COPY --from=frontend /build/frontend/dist target/classes/static
RUN --mount=type=cache,target=/root/.m2 \
    bash mvnw -B -q package -DskipTests -Dspotless.check.skip=true \
    && cp "target/jausi-$(cat /build/VERSION).jar" /build/jausi.jar

FROM eclipse-temurin:21-jre-alpine
RUN addgroup -S jausi && adduser -S -G jausi jausi
USER jausi
WORKDIR /app
COPY --from=backend /build/jausi.jar jausi.jar
EXPOSE 8080
HEALTHCHECK --interval=10s --timeout=3s --start-period=40s --retries=6 \
    CMD wget -q -O /dev/null http://127.0.0.1:8080/actuator/health || exit 1
ENTRYPOINT ["java", "-jar", "/app/jausi.jar"]
