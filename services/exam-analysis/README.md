# exam-analysis

Mock exam (deneme) scoring and analysis: optical file import, nets, estimated scores, topic
analysis, weak topics and progress reports. FastAPI + SQLAlchemy 2 (sync, psycopg 3) +
pandas, PostgreSQL, optional Redis cache, events through SNS/SQS.

The data model follows the `deneme-analizi` page of `dershane-entity-uml-fk.drawio.html`;
the glossary at the end maps the Turkish UML names to the English code names.

## Run locally

```bash
docker compose -f ../../local/docker-compose.yml up -d     # postgres, redis, floci (+ init), keycloak
cp .env.example .env
uv sync
uv run alembic upgrade head
uv run python -m app.cli seed-catalog                      # TYT / AYT / YDT / LGS catalog, optical formats
uv run uvicorn app.main:create_app --factory --reload      # API on :8000, docs on /docs
uv run python -m app.worker                                # import jobs + outbox relay + user events
```

`floci-init` (Terraform, `infra/terraform`) creates the bucket, the `exam-analysis-events` topic and the
`exam-analysis-user-events` queue, so `.env.example` can name the topic ARN directly. The service
can also run in containers: `docker compose -f ../../local/docker-compose.yml --profile services up -d`
(API on :8001).

Swagger UI (`/docs`) logs in through Keycloak: **Authorize → keycloak → Authorize** (client
`dershane-swagger`, PKCE; the password grant is disabled). The first user is
`superadmin@dershane.local` / `admin`; further users are created by the user service.

## Tests

```bash
uv run ruff check . && uv run ruff format --check .
uv run pytest --cov=app                                    # Testcontainers PostgreSQL (needs Docker)
TEST_DATABASE_URL=postgresql+psycopg://... uv run pytest   # or any empty PostgreSQL database
```

`tests/unit` needs nothing; `tests/api` and `tests/integration` need PostgreSQL and are skipped
without it. AWS calls are tested with moto; nothing reaches real AWS.

## Processes

| Process | Command | Scales on |
|---|---|---|
| API | `uvicorn app.main:create_app --factory` | requests |
| Worker | `python -m app.worker` | queued import jobs (CPU-heavy pandas work; HPA target); also reads `exam-analysis-user-events` (student events and `OmrResultReady`) |
| Migrations | `alembic upgrade head` | run once per release (Job / init container) |

All three use the same image. The worker takes jobs from the `import_job` table with
`SELECT … FOR UPDATE SKIP LOCKED`, so replicas never process the same file; a job whose
worker died is requeued after `WORKER_STALE_JOB_TIMEOUT_SECONDS`. Liveness:
`python -m app.worker.healthcheck` (heartbeat file).

## Flow

1. Admin creates a mock exam (`DRAFT`), chooses the scoring source (`INSTITUTIONAL` / `NATIONAL`).
   Every exam has a `code` (printed on the answer sheet, unique in the branch, upper case; generated
   when not given) and an optional `scanDeadline` (`PATCH /mock-exams/{id}` changes both).
2. Admin uploads the answer key → `KEY_READY`. Every booklet numbers its questions 1..N.
3. Optical results arrive in two ways, both as an `ImportJob` → worker → `COMPLETED` / `FAILED` with `errorMessage`:
   - the admin uploads the reader device's file (`source=FILE_UPLOAD`, kept in this service's bucket);
   - a student scans the sheet with the phone (`source=OMR`, see "Phone scans" below).
   Matched rows become results; the rest become `UnmatchedRow`s with a reason. The exam becomes `PROCESSED`.
4. Admin matches (`STUDENT_NOT_FOUND`, `DUPLICATE_STUDENT`) or ignores unmatched rows.
5. Admin enters national statistics when the publisher announces them. They feed the standard-score
   model only (LGS); TYT/AYT/YDT scores come from coefficients and are there right after the import.
6. Admin publishes → `PUBLISHED`, `ExamResultsPublished` event, weak topics recomputed.
   Refused while an import job is waiting or running (`IMPORT_IN_PROGRESS`), and while the scan
   deadline is ahead (`SCAN_DEADLINE_NOT_PASSED`) unless a super-admin confirms publishing early with
   `?beforeDeadline=true` (the frontend asks first). Branch admins wait for the deadline. A published
   exam leaves the scannable list, so scanning ends.
   Later matches publish `StudentResultAdded` for that student only.

### Phone scans

1. The student's app lists `GET /mock-exams/scannable`: exams of the token's branch with the answer
   key loaded (`KEY_READY`/`PROCESSED`) and `scanDeadline` ahead. A super-admin passes `branchId`.
2. The omr service (`services/omr`) reads the photo the student uploads, checks the marked session
   against the exam type and the number against the student's account, stores the result line
   (`omr-canonical-v2`) in the file service as `OMR_RESULT` and publishes
   `OmrResultReady` (`mockExamId`, `studentId`, `resultFileId`, `scannedAt`) on `omr-events`.
3. The worker reads it from `exam-analysis-user-events` and queues an `ImportJob` (`source=OMR`) in the
   same transaction as `processed_event`. Skipped with a WARN log and
   `omr_results_ignored_total{reason}`: unknown exam, no answer key or already published, no or past
   deadline (`scannedAt` > `scanDeadline`), student of another branch, file already queued
   (`UNIQUE(file_id)`).
4. The worker downloads the file with `GET /api/v1/files/{id}/content` as the Keycloak client
   `exam-analysis-service` (client credentials; the token is kept until 30 s before it expires) and
   processes it like an uploaded file; the line is matched by the student number on the sheet.

If the file cannot be fetched (file service, Keycloak or S3 unreachable, `FILE_SERVICE_URL` not set),
the job goes back to `QUEUED` with `nextAttemptAt` after 1, 5, 15 and 60 minutes
(`IMPORT_RETRY_DELAYS_SECONDS`); the fifth failure is `FAILED`. Waiting jobs do not hold up the queue.
A missing file (404) fails at once.

Cancelling a question re-grades the stored answers (no file needed); cancelled questions are
excluded from correct/wrong/blank and topic totals. A question appears once per booklet with
different numbers, so each booklet's item is cancelled separately.

## API (`/api/v1`)

| | Endpoint | Role |
|---|---|---|
| Catalog | `GET/POST /exam-types`, `/exam-types/{id}/subjects`, `/subjects/{id}/topics`, `/exam-types/{id}/score-types`; `PUT /score-types/{id}/weights`; `GET/POST /optical-formats` | read: any, write: admin |
| Exams | `POST/GET /mock-exams`, `GET/PATCH /mock-exams/{id}`, `PUT/GET …/answer-key`, `POST …/answer-key/{itemId}/cancel`, `POST …/publish` | admin (reads: teacher) |
| Scanning | `GET /mock-exams/scannable` | any role, own branch (`branchId` for super-admin) |
| Import | `POST /mock-exams/{id}/import-jobs` (multipart: `file`, `opticalFormatId`), `GET /import-jobs/{id}`, `GET /import-jobs/{id}/unmatched-rows`, `POST /unmatched-rows/{id}/match`, `…/ignore` | admin |
| Statistics | `GET …/statistics`, `PUT …/statistics/national` | teacher / admin only |
| Reports | `GET /mock-exams/{id}/results`, `…/topic-analysis` | teacher, admin |
| Students | `GET /students/{id}/results`, `…/results/{mockExamId}`, `…/progress?examTypeId=`, `…/weak-topics` | the student, their guardian, teachers/admins of the branch |
| Settings | `GET/PUT /branches/{branchId}/weak-topic-setting` | admin |
| Temporary | `PUT /admin/student-replicas` | admin |
| Ops | `/health/live`, `/health/ready`, `/metrics` | — |

Errors are `{"code", "message", "details"}` with stable codes (`ANSWER_KEY_NOT_READY`,
`STUDENT_NOT_IN_EXAM_BRANCH`, …). Teachers and admins act only on the branch in their token's
`branch_id` claim; a `super-admin` acts on every branch. Students see published exams only.
A guardian sees the students linked to them in `guardian_link_replica` (below); any other student
is `403 GUARDIAN_NOT_LINKED`. A user with several roles keeps the access of each role.

## Authentication

Keycloak issues the tokens; this service only verifies them (`app/auth/keycloak.py`): RS256
signature with keys from Keycloak's JWKS endpoint (fetched once, cached), `iss`, `aud`, `exp`.
No request calls Keycloak. The audience is `dershane-api`, shared by all backend services. Roles come
from `realm_access.roles` (`student`, `teacher`, `guardian`, `admin`, `super-admin`).

## Observability

- **Logs:** JSON on stdout (structlog), one event name per line (`import_job.completed`,
  `unmatched_row.matched`, `request.rejected` …) with `request_id`, `import_job_id`,
  `mock_exam_id`, `trace_id`. No silent early returns: every rejected operation raises a domain
  error that is logged once with its code, and every skipped background step logs a reason and
  increments a metric. Personal data (names, student numbers, raw optical lines, answers) is
  never logged; a test enforces it.
- **Metrics:** `/metrics` (API) and `:9100/metrics` (worker): request durations by route template,
  `import_jobs_total`, `import_job_duration_seconds`, `import_job_queue_wait_seconds`,
  `import_rows_total{result,reason}`, `score_calculation_skipped_total`, `outbox_pending`, …
- **Traces:** OpenTelemetry (`OTEL_ENABLED=true`, standard `OTEL_EXPORTER_OTLP_*` variables);
  the `traceparent` is stored with each outbox event and sent as an SNS message attribute.

## Student copy (`student_replica`)

The worker fills it from the user service's events; nobody enters students by hand. Student events
wait in the queue while a large optical file is processed. Per message,
in one transaction: validate → `processed_event` (duplicates skipped) → handler → commit → delete the
message. Invalid or failing messages are not deleted; SQS moves them to
`exam-analysis-user-events-dlq` after 5 receives.

| Event | Effect |
|---|---|
| `UserUpdated`, role `STUDENT` | upsert number, branch, name, `is_active`, `record_version`; an older `recordVersion` changes nothing |
| `UserUpdated`, other roles | ignored (DEBUG log) |
| `StudentAddedToClassroom` | sets `class_id`; creates the row if `UserUpdated` has not arrived yet |
| `StudentRemovedFromClassroom` | clears `class_id` only if it is still that classroom |
| `GuardianLinked` | sets the student's guardian in `guardian_link_replica`; an event older than the stored link (`linked_at`) is ignored |
| `GuardianUnlinked` | removes the link only if it names the stored guardian and is not older; one that arrives before its link fails and is retried (DLQ after 5) |
| `OmrResultReady` (topic `omr-events`) | queues an OMR import job (see "Phone scans") |

Only active students are matched to optical rows, and only they hold a number, so a departed
student's number can be given to a new student. Their results stay. Students created before the
queue existed need the user service to publish their events again (backfill, not written yet).

`guardian_link_replica` holds one row per student (`student_id`, `guardian_id`, `linked_at`). Events
arrive unordered; `linked_at` is the envelope's `occurredAt` and only orders them, the same rules as
attendance and task. Links made before the queue received these events are not in the table (same
backfill as above); until then their guardians get `403`.

## Temporary adapters (until the other services exist)

| Today | Later (week 4) |
|---|---|
| `PUT /admin/student-replicas` and `seed-students` can still fill `student_replica` | Removed once the event path below is verified end to end |
| The reader device's file is uploaded to this service's bucket | May move to the file service (`OMR_RESULT`) like phone scans |

The `omr-canonical-v2` optical format is the contract with the omr service: 12-char student
number, booklet, 4-char class and section (`12A`, stored in the line but not used for matching),
36-char sheet image file id, 160 answer columns (`*` = multiple marks, wrong). `omr-canonical-v1`
(no class and section, 200 answers) stays in the catalog for jobs queued before v2.

## Estimated scores

Score types with `coefficientYear` (TYT, SAY, EA, SÖZ, DİL) use `app/scoring/coefficient_score.py`:

```
score = baseScore + Σ weight × max(net, 0)      capped at maxScore (500)
```

`baseScore` is the score at zero net, `weight` the points per net (2026 estimates, see
`_scoreTypes` in `seed/catalog.json`). A score type needs `minimumNet` (0,5) in one of its
`minimumNetGroups`, otherwise it stays empty with `not_computed_reason`. AYT/YDT score types also
count the TYT tests (`"TYT:MAT"`): the nets come from the student's latest published TYT of the
branch dated on or before the exam (`student_score.linked_mock_exam_id`); no TYT, or a TYT without a
score, leaves the AYT/YDT score empty. LGS has no coefficients yet and keeps the standard-score model
(`app/scoring/standard_score.py`, placeholder weights, `weightsVerified: false`).

After changing the coefficients:

```bash
uv run python -m app.cli seed-catalog
uv run python -m app.cli rescore        # every exam with results, oldest first (TYT before AYT)
```

## Open points

- Known limits of phone scans: a job waiting for a retry blocks publishing until it finishes or
  fails (up to about 80 minutes); the student in the event is only checked against the branch, the
  result is matched by the number on the sheet; the optical reading service has no IAM role yet.

- LGS coefficients (MEB) are missing; until then LGS uses placeholder weights.
- An AYT/YDT score is refreshed when that exam is recalculated; a late match in the linked TYT
  shows up after the next recalculation or `rescore`.

## Glossary (UML → code)

| UML (Turkish) | Code | Table |
|---|---|---|
| SinavTuru | `ExamType` | `exam_type` |
| Ders | `Subject` | `subject` |
| Konu (`ustKonuId`) | `Topic` (`parent_topic_id`) | `topic` |
| PuanTuru / PuanTuruAgirligi | `ScoreType` / `ScoreTypeWeight` | `score_type` / `score_type_weight` |
| Deneme (`puanlamaKaynagi`) | `MockExam` (`scoring_source`) | `mock_exam` |
| AnahtarSoru (`iptal`) | `AnswerKeyItem` (`is_cancelled`) | `answer_key_item` |
| OptikFormat (`alanTanimi`) | `OpticalFormat` (`field_definition`) | `optical_format` |
| IceAktarmaIsi | `ImportJob` | `import_job` |
| EslesmeyenSatir (`hataNedeni`, `eslestirenId`) | `UnmatchedRow` (`reason`, `resolved_by`) | `unmatched_row` |
| OgrenciKopya | `StudentReplica` | `student_replica` |
| VeliOgrenciKopya | `GuardianLinkReplica` | `guardian_link_replica` |
| OgrenciSonuc (`subeSirasi`) | `StudentResult` (`branch_rank`) | `student_result` |
| OgrenciPuani (`tahminiPuan`) | `StudentScore` (`estimated_score`) | `student_score` |
| OgrenciCevap | `StudentAnswer` | `student_answer` |
| DersSonuc / KonuSonuc | `SubjectResult` / `TopicResult` | `subject_result` / `topic_result` |
| DenemeDersIstatistigi | `ExamSubjectStatistic` | `exam_subject_statistic` |
| OgrenciKonuDurumu | `StudentTopicStatus` | `student_topic_status` |
| ZayifKonuAyari (`pencereDeneme`, `basariEsigi`) | `WeakTopicSetting` (`window_size`, `success_threshold`) | `weak_topic_setting` |
| — | `OutboxEvent` | `outbox_event` |
| DenemeDurumu: TASLAK, ANAHTAR_HAZIR, ISLENDI, ACIKLANDI | `ExamStatus`: DRAFT, KEY_READY, PROCESSED, PUBLISHED | |
| IsDurumu: KUYRUKTA, ISLENIYOR, TAMAM, HATA | `JobStatus`: QUEUED, PROCESSING, COMPLETED, FAILED | |
| CevapDurumu: DOGRU, YANLIS, BOS, IPTAL | `AnswerStatus`: CORRECT, WRONG, BLANK, CANCELLED | |
| PuanlamaKaynagi: KURUM_ICI, ULKE_GENELI | `ScoringSource`: INSTITUTIONAL, NATIONAL | |
| EslesmeDurumu: BEKLIYOR, ESLESTIRILDI, YOKSAYILDI | `MatchStatus`: PENDING, MATCHED, IGNORED | |
| DenemeSonucuAciklandi / OgrenciSonucuEklendi / OgrenciSinifaEklendi | `ExamResultsPublished` / `StudentResultAdded` / `StudentAddedToClassroom` (user) | events |
