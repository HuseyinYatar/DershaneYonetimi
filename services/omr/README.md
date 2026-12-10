# omr

Reads a photo of a student's answer sheet (ProNET YKS-1, "Lise Grubu Cevap Kağıdı"), checks it and
hands the result line to exam-analysis. Python 3.14, FastAPI, OpenCV, NumPy, SQLAlchemy 2, Alembic.

## Flow (`POST /api/v1/omr/scans`, students only)

multipart `image` (JPEG or PNG, at most 15 MB) and `mockExamId`. Everything happens in the request
(one photo takes well under a second), so the student sees at once what was read or what to fix.

0. **Once.** A `scan` row for this student and exam already exists: `409 SCAN_ALREADY_UPLOADED`.
1. **Exam.** exam-analysis `GET /mock-exams/scannable` with the student's token: the exam must be in
   the list (branch, answer key loaded, scan deadline ahead), otherwise `422 EXAM_NOT_SCANNABLE`. Its
   type comes from `GET /exam-types`; only TYT and AYT fit this form (`EXAM_TYPE_NOT_SUPPORTED`).
2. **Photo.** EXIF orientation applied, 40 MP limit, blur check (`IMAGE_TOO_BLURRY`), the magenta frame
   found and warped straight (`SHEET_NOT_RECOGNIZED`), turned upright by the QR code's position, rows
   corrected with the black timing marks on the right edge.
3. **Marks.** Read in the red channel, where the magenta print almost vanishes and pencil stays dark.
   A bubble counts as marked when 45% of its inner disk is dark (`FILL_THRESHOLD`). Required, each
   marked exactly once: number (7 digit columns, blank columns only at either end), booklet (A–D),
   session (1 or 2), grade (9, 10, 11, 12, M) and section letter (A–S). Otherwise
   `STUDENT_NO_UNREADABLE`, `BOOKLET_UNREADABLE`, `SESSION_UNREADABLE`, `CLASS_SECTION_UNREADABLE`.
4. **Session.** Session 1 is TYT (Türkçe 40, Sosyal 20, Temel Matematik 40, Fen 20), session 2 is AYT
   (4 × 40). It must match the exam type (`SESSION_MISMATCH`).
5. **Number.** user `GET /api/v1/students/{sub}` with the student's token: the number on the sheet must
   be the caller's own (leading zeros ignored), otherwise `STUDENT_NO_MISMATCH`. The account's number
   is written to the line, since exam-analysis matches it exactly.
6. **Files.** As the Keycloak client `omr-service`: the photo, re-encoded as JPEG (no EXIF, no GPS), as
   `OMR_SHEET`; the line as `OMR_RESULT`. File service down: `503 FILE_SERVICE_UNAVAILABLE`.
7. **Event.** The `scan` row and `OmrResultReady` (`mockExamId`, `studentId`, `resultFileId`,
   `scannedAt`) are written in one transaction. A loop in the API process sends the outbox to SNS
   `omr-events`; exam-analysis takes it from there (its README, "Phone scans").

Rejected photos leave nothing behind: no file, no row, no event. The reason is logged (codes and ids
only, never the number or the answers).

## Result line (`omr-canonical-v2`)

| Field | Start | Length |
|---|---|---|
| student number, left aligned | 0 | 12 |
| booklet | 12 | 1 |
| grade and section, e.g. `12A ` | 13 | 4 |
| photo's file id (`OMR_SHEET`) | 17 | 36 |
| answers: `A`–`E`, blank, `*` for several marks | 53 | 160 |

TYT fills 120 answers and leaves 40 blank. The same layout is the `omr-canonical-v2` entry of
exam-analysis's `seed/catalog.json`.

## Sheet layout and calibration

Bubble positions are in `src/app/omr/layouts/pronet-yks-1.json`, in pixels of a straight 300 DPI scan
(2484 × 3512): every grid gives the centre of its first bubble and the step to the next column and
row. The scan the coordinates were measured on is ProNet's design and is not stored in this public
repository. To check a layout against a photo or scan:

```
uv run python -m app.cli calibrate <photo> overlay.png   # circles on every bubble: green empty, red marked
uv run python -m app.cli read <photo>                    # what the service would read
```

Tests draw a synthetic sheet from the layout (`tests/sheet_factory.py`) and photograph it: rotated by
0/90/180/270 degrees, at an angle, with noise.

## Running

```
uv sync
cp .env.example .env
uv run alembic upgrade head
uv run uvicorn app.main:create_app --factory --port 8005
uv run pytest                     # API tests need Docker (Testcontainers) or TEST_DATABASE_URL
uv run ruff check . && uv run ruff format --check .
```

In docker compose: `omr-migrate` and `omr-api` on `:8005`. Health `/health/live`, `/health/ready`
(database only), metrics `/metrics` (`omr_sheets_total{outcome}`, `omr_sheet_read_seconds`, outbox
counters; all with `application="omr"`).

## Known limits

- The form has no exam code: whether the sheet belongs to the chosen exam is checked only by the
  session (TYT/AYT).
- Grade and section are read and stored in the line but not compared with the student's classroom
  (classroom names are free text).
- The thresholds (`FILL_THRESHOLD`, `MIN_SHARPNESS`) are set on synthetic photos; they need tuning with
  real phone photos.
- A magenta object next to the sheet in the photo can spoil the frame detection.
- One sheet per student and exam (`409 SCAN_ALREADY_UPLOADED`): a wrong first photo cannot be
  retaken, also when exam-analysis ignored it or its import job failed. Two requests sent at the same
  instant can both pass (no unique constraint yet).
