package com.example.service;

import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.beans.factory.annotation.Value;
import org.springframework.http.HttpStatus;
import org.springframework.http.MediaType;
import org.springframework.http.client.JdkClientHttpRequestFactory;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.scheduling.annotation.Scheduled;
import org.springframework.stereotype.Component;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientException;

import java.net.URI;
import java.net.http.HttpClient;
import java.time.Duration;
import java.time.OffsetDateTime;
import java.time.ZoneOffset;
import java.util.UUID;

@Component
public class StudentEventOutbox {
    private static final Logger log = LoggerFactory.getLogger(StudentEventOutbox.class);

    private final JdbcClient jdbc;
    private final URI eventsUrl;
    private final RestClient client;

    public StudentEventOutbox(JdbcClient jdbc, @Value("${APP_REALTIME_EVENTS_URL:}") String eventsUrl) {
        this.jdbc = jdbc;
        this.eventsUrl = eventsUrl.isBlank() ? null : URI.create(eventsUrl);

        var http = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(2)).build();
        var requestFactory = new JdkClientHttpRequestFactory(http);
        requestFactory.setReadTimeout(Duration.ofSeconds(3));
        this.client = RestClient.builder().requestFactory(requestFactory).build();
    }

    // ! Queue the event in the student transaction -------------------------------------------
    @Transactional(propagation = Propagation.MANDATORY)
    public void enqueue(EventType type, UUID studentId, UUID actorId) {
        if (eventsUrl == null) return;

        jdbc.sql("""
                INSERT INTO student_event_outbox (event_id, event_type, student_id, actor_id, occurred_at)
                VALUES (:eventId, :type, :studentId, :actorId, :occurredAt)
                """)
            .param("eventId", UUID.randomUUID())
            .param("type", type.value)
            .param("studentId", studentId)
            .param("actorId", actorId)
            .param("occurredAt", OffsetDateTime.now(ZoneOffset.UTC))
            .update();
    }

    // ! Deliver committed events -------------------------------------------
    @Scheduled(fixedDelay = 3000)
    public void deliverPendingEvents() {
        if (eventsUrl == null) return;

        var events = jdbc.sql("""
                SELECT event_id, event_type, student_id, actor_id, occurred_at
                FROM student_event_outbox
                ORDER BY occurred_at, event_id
                LIMIT 20
                """)
            .query((row, rowNumber) -> new StudentEvent(
                row.getObject("event_id", UUID.class),
                row.getString("event_type"),
                row.getObject("student_id", UUID.class),
                row.getObject("actor_id", UUID.class),
                row.getObject("occurred_at", OffsetDateTime.class).toInstant().toString()
            ))
            .list();

        for (StudentEvent event : events) {
            if (!send(event)) return;

            jdbc.sql("DELETE FROM student_event_outbox WHERE event_id = :eventId")
                .param("eventId", event.eventId())
                .update();
        }
    }

    private boolean send(StudentEvent event) {
        try {
            var status = client.post().uri(eventsUrl)
                .contentType(MediaType.APPLICATION_JSON)
                .body(event)
                .retrieve().toBodilessEntity().getStatusCode();
            if (status.equals(HttpStatus.NO_CONTENT)) return true;

            log.warn("Student event {} is pending. Node.js responded with {}.", event.eventId(), status.value());
        } catch (RestClientException exception) {
            log.warn("Student event {} is pending. Delivery failed: {}.", event.eventId(),
                exception.getClass().getSimpleName());
        }
        return false;
    }

    enum EventType {
        CREATED("student.created"), UPDATED("student.updated"), DELETED("student.deleted");

        private final String value;

        EventType(String value) {
            this.value = value;
        }
    }

    private record StudentEvent(UUID eventId, String type, UUID studentId, UUID actorId, String occurredAt) {}
}
