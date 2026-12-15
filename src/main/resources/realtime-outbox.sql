-- ! Student event queue -------------------------------------------
CREATE TABLE IF NOT EXISTS student_event_outbox (
    event_id UUID PRIMARY KEY,
    event_type VARCHAR(40) NOT NULL,
    student_id UUID NOT NULL,
    actor_id UUID NOT NULL,
    occurred_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS student_event_outbox_delivery_order
    ON student_event_outbox (occurred_at, event_id);
