FROM maven:3-eclipse-temurin-21 AS build
WORKDIR /app
COPY . .
RUN mvn -B -DskipTests package

FROM eclipse-temurin:21-jre-jammy
WORKDIR /app
COPY --from=build /app/target/*.jar ./app.jar
COPY docker/application.properties ./application.properties
COPY docker/backend-entrypoint.sh ./entrypoint.sh
RUN sed -i 's/\r$//' entrypoint.sh
RUN mkdir /app/secrets && chown 10001:10001 /app/secrets
ENV SPRING_CONFIG_LOCATION=file:/app/application.properties
USER 10001:10001
CMD ["sh", "/app/entrypoint.sh"]
