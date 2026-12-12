# syntax=docker/dockerfile:1.7

# ---- Build: compile and package the Spring Boot jar ----
FROM eclipse-temurin:25-jdk-noble@sha256:e1a6ad3d4280bd8c0e501c240b51c85534caf2322a2ae9156fc64ed263f3892f AS build
WORKDIR /workspace

# Dependencies first, so source changes don't invalidate the dependency layer.
COPY .mvn/ .mvn/
COPY mvnw pom.xml lombok.config checkstyle.xml ./
RUN --mount=type=cache,target=/root/.m2 ./mvnw -B -q dependency:go-offline

COPY src/ src/
# Tests, lint and formatting run in CI before the image is built.
RUN --mount=type=cache,target=/root/.m2 \
    ./mvnw -B -q package -DskipTests -Dcheckstyle.skip -Dspotless.check.skip \
 && java -Djarmode=tools -jar target/api-gateway-*.jar extract --layers --launcher \
      --destination target/extracted

# ---- Runtime: JRE only, non-root, one layer per change frequency ----
FROM eclipse-temurin:25-jre-noble@sha256:22979b66470fe2b26bfe2716793388ddcc131cc6965772f1d0383c8154138fdd

# The image tag is the commit SHA (CI passes it); /info shows it.
ARG GIT_COMMIT_SHA=unknown
ENV GIT_COMMIT_SHA=${GIT_COMMIT_SHA} \
    JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=75 -XX:+ExitOnOutOfMemoryError"

# Ubuntu security fixes the base image does not carry yet (the Trivy step fails on HIGH/CRITICAL).
# CACHE_BUST changes on every CI run, so the cached layer never keeps stale packages.
ARG CACHE_BUST=0
RUN echo "$CACHE_BUST" > /dev/null \
    && apt-get update \
    && apt-get upgrade -y --no-install-recommends \
    && rm -rf /var/lib/apt/lists/* \
    && groupadd --system app \
    && useradd --system --gid app --no-create-home --shell /usr/sbin/nologin app
WORKDIR /app

COPY --from=build /workspace/target/extracted/dependencies/ ./
COPY --from=build /workspace/target/extracted/spring-boot-loader/ ./
COPY --from=build /workspace/target/extracted/snapshot-dependencies/ ./
COPY --from=build /workspace/target/extracted/application/ ./

USER app
# 8080: API, 8081: management (metrics, health) - not exposed through the ingress.
EXPOSE 8080 8081
ENTRYPOINT ["java", "org.springframework.boot.loader.launch.JarLauncher"]
