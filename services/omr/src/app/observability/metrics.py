"""Prometheus metrics on /metrics. Every metric carries application="omr" (CLAUDE.md)."""

from prometheus_client import Counter, Gauge, Histogram

APPLICATION = "omr"

HTTP_REQUEST_DURATION = Histogram(
    "http_request_duration_seconds",
    "HTTP request duration by route template",
    ["application", "method", "route", "status"],
)
DOMAIN_ERRORS = Counter("domain_errors_total", "Rejected operations by error code", ["application", "code"])

# outcome: read / rejected (the error code is in domain_errors_total)
SHEETS_READ = Counter("omr_sheets_total", "Answer sheets uploaded by outcome", ["application", "outcome"])
SHEET_READ_SECONDS = Histogram(
    "omr_sheet_read_seconds",
    "Time spent reading one photo",
    ["application"],
    buckets=(0.1, 0.25, 0.5, 1, 2, 5),
)

OUTBOX_PUBLISHED = Counter("outbox_published_total", "Events sent to SNS", ["application", "event_type"])
OUTBOX_PUBLISH_FAILURES = Counter(
    "outbox_publish_failures_total", "Failed attempts to send an event", ["application", "event_type"]
)
OUTBOX_PENDING = Gauge("outbox_pending", "Events waiting in outbox_event", ["application"])
