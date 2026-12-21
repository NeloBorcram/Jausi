# Image for the hosted demo on Render: builds the Vue frontend, packs it into the Spring Boot JAR.
FROM node:24-alpine AS frontend
WORKDIR /build/frontend
COPY frontend/package.json frontend/package-lock.json ./
RUN npm ci
COPY frontend/ ./
RUN npm run build

FROM eclipse-temurin:21-jdk AS backend
WORKDIR /build/backend
COPY backend/ ./
# The Windows checkout may have CRLF line endings, which break the wrapper script.
RUN sed -i 's/\r$//' mvnw && chmod +x mvnw
COPY --from=frontend /build/frontend/dist/ target/classes/static/
RUN ./mvnw package -B -DskipTests -Dspotless.check.skip=true -Djacoco.skip=true \
    && cp target/jausi-0.0.1-SNAPSHOT.jar /build/app.jar

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=backend /build/app.jar app.jar
COPY data/test/ data/test/
RUN useradd --system --no-create-home jausi
USER jausi
EXPOSE 8080
# Render sets PORT; the free instance has 512 MB RAM, so keep the heap small.
ENV JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=60 -XX:+UseSerialGC -Xss512k"
ENTRYPOINT ["java", "-jar", "app.jar"]
