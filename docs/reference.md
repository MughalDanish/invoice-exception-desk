# Technical reference

Setup, API, rules and limits in detail. For what the project does and why, start with the [README](../README.md).
Run all commands from the repository root.

## Read-only demo mode

The [README](../README.md#run-the-demo) starts a separate read-only demo on http://localhost:3002. It serves a
**read-only synthetic snapshot**, including bundled source PDFs, not your private database. All mutation methods are
rejected, even with operator or integration credentials. The writable operator dashboard is separate, on
http://localhost:3000.

## Local setup with Docker

Requires Docker Desktop with its engine running, Python 3.12+ for the optional
credential-generation helper, and Git. Run from this repository root:

```powershell
python scripts/setup_local.py
docker compose up -d --build
docker compose exec backend alembic upgrade head
docker compose exec backend python -m app.seed
docker compose exec backend python -m app.smoke
```

The setup helper generates random passwords into ignored `.env`; it will never
overwrite an existing file or print secrets. Alternatively copy `.env.example`
to `.env`, replace all `CHANGE_ME` values, and use the same database password in
`POSTGRES_PASSWORD` and `DATABASE_URL` (URL-encode special characters).

Open http://localhost:8000/docs and sign in with the operator credentials in your
local `.env`. `GET /health` is public; operator routes, including API docs and
original files, require HTTP Basic. Compose publishes only localhost ports.
Health readiness becomes successful after migrations have run.

Start the dashboard after migration:

```powershell
docker compose --profile dashboard up -d --build frontend
```

Open http://localhost:3000 and sign in with the same local operator credentials.
The dashboard keeps credentials in tab memory and clears them on reload/sign-out.
Use synthetic fixtures for mock extraction. It works with n8n stopped.
For fast frontend development, run `npm.cmd ci` and `npm.cmd run dev` in `frontend/`.
See [frontend setup and browser tests](../frontend/README.md).

Optional automation: [n8n setup, credentials and smoke test](../n8n/README.md).
Neither the integration key nor the workflow can approve or post invoices.

PostgreSQL uses a named volume and port **5433** on the host; the backend connects
to `postgres:5432` within Compose. Private files use a separate named volume.
`docker compose down` stops the stack and retains both volumes.

Use the API docs to upload `fixtures/invoices/clean-001.pdf`. A repeated upload
returns `200` and the existing ID; a first upload returns `201`. Repeating the
seed command likewise returns the existing invoice. `--all` ingests every fixture,
but **does not automatically process** them. Use the authenticated
`POST /api/v1/invoices/{id}/process` endpoint to extract and validate an invoice.
`python -m app.smoke` demonstrates blocked duplicate approval/posting and rejection,
clean posting, a wrong total corrected from 2500.00 to 2300.00, current-revision
approval, idempotent posting, audit diffs and CSV. It requires mock mode and writes
synthetic internal ledger records only. Repeating it returns the same ledger IDs.

## Host development on Windows

Run PostgreSQL through Compose, then run the API and tests with the local Python
environment. These commands work without activating PowerShell scripts:

```powershell
python -m venv .venv
.\.venv\Scripts\python.exe -m pip install -r backend/requirements.txt
python scripts/setup_local.py
docker compose up -d --wait postgres
.\.venv\Scripts\python.exe scripts/dev.py migrate
.\.venv\Scripts\python.exe scripts/dev.py seed
.\.venv\Scripts\python.exe scripts/dev.py serve
```

Skip the setup helper if `.env` already exists. `scripts/dev.py` loads the root
`.env` without printing its values, translates Compose's `postgres` hostname to
`localhost:5433`, and puts private host files under ignored `storage/uploads`.
Explicit process environment values take precedence. It does not start Docker.
Use either the host API or the container API for a given demo. Their upload
directories differ; switching modes with an existing database requires copying
the private files to the corresponding storage location.

## Tests and checks

```powershell
# Non-database tests; PostgreSQL tests are explicitly skipped without TEST_DATABASE_URL.
.\.venv\Scripts\python.exe scripts/dev.py test

# All tests, using isolated temporary PostgreSQL schemas.
.\.venv\Scripts\python.exe scripts/dev.py test --postgres

.\.venv\Scripts\python.exe -m ruff check backend scripts
.\.venv\Scripts\python.exe -m ruff format --check backend scripts
```

For a container-only test run:

```powershell
docker compose exec backend python -c "import os,pytest; os.environ['TEST_DATABASE_URL']=os.environ['DATABASE_URL']; raise SystemExit(pytest.main(['-q']))"
```

On systems with GNU Make, `make up`, `make migrate`, `make seed`, `make test`,
`make demo`, and `make down` wrap the corresponding Docker commands. `make demo`
demonstrates ingestion, validation, review, posting, audit and export through the API.

Tests cover format/signature rejection, genuine images, malformed files, size
limits including chunked uploads, authentication, CORS, path traversal, migration
round trips and ORM alignment, full upload/read/download/audit flow, concurrent
identical uploads, repeatable vendor seeding, rollback/file cleanup, audit
immutability, and database ledger uniqueness. Day 2 also covers rule boundaries,
invalid AI output, the real Gemini SDK wire format with a fake HTTP transport,
bounded retries, extraction failures, idempotent processing, concurrent requests,
expired processing attempts, and protection against stale workers.
Day 3 tests cover fresh posting checks, approval blockers, revision/payload matching,
simultaneous posts/edits/approvals, ledger rollback and uniqueness, terminal states,
immutable reviews/ledger rows, snapshot-based CSV, quoting and formula protection.
Integration tests require a database
role that can create and drop schemas. They do not clear existing application tables.

`backend/requirements.txt` pins all resolved Python dependencies; `requirements.in`
records direct dependency ranges. Regenerate deterministic PDFs and answer keys
with `python scripts/generate_fixtures.py` (standard library only).

## Current API

| Route | Function |
| --- | --- |
| `GET /health` | Database/migration readiness |
| `POST /api/v1/invoices/upload` | Validate and ingest multipart `file` |
| `POST /api/v1/integrations/n8n/invoices` | Separate integration key, durable idempotency key, upload and processing |
| `POST /api/v1/invoices/{id}/process` | Extract, validate, and persist results; `?retry=true` retries failures |
| `GET /api/v1/invoices` | Filter by status/current issue, filename/vendor/invoice-number search, page and limit |
| `GET /api/v1/invoices/{id}` | Metadata, current payload and validations |
| `GET /api/v1/invoices/{id}/file` | Authenticated original attachment |
| `GET /api/v1/invoices/{id}/audit` | Append-only event history |
| `PATCH /api/v1/invoices/{id}` | Audited field corrections with expected revision |
| `POST /api/v1/invoices/{id}/revalidate` | Fresh checks for the expected revision |
| `POST /api/v1/invoices/{id}/review` | Approve/reject the expected revision; rejects require notes |
| `POST /api/v1/invoices/{id}/post` | Fresh validation and atomic, idempotent ledger posting |
| `GET /api/v1/vendors` | Supplier registry |
| `POST /api/v1/vendors` | Register supplier/policy with an audit event |
| `GET /api/v1/ledger` | Posted ledger rows with page/limit |
| `GET /api/v1/ledger/export.csv` | Download posted records with CSV formula protection |
| `GET /api/v1/stats` | State counts and separate totals per currency |

Errors use `{ "error": { "code": "...", "message": "..." } }`. Processing returns
HTTP 200 with the persisted invoice state and attempt/error code, including an
`EXTRACTION_FAILED` result. Invalid state/retry actions return HTTP 409.
Invoice detail includes current/extracted data, rules with expected/observed values,
processing/review history and linked ledger ID. Unprocessed invoices still have null
payloads. Current validation results belong to one batch; prior batches remain in
the database and their run IDs are recorded in audits.

## Corrections, review and posting

All actions require the authenticated local operator. Read the current revision
from invoice detail and send it as `expected_revision`. The server assigns reviewer
identity from authentication; caller-supplied identities and override flags are rejected.

Example bodies for a newly processed wrong-total invoice:

```json
{"expected_revision":1,"changes":{"total":"2300.00"},"notes":"Subtotal plus tax checked"}
```

Send this to `PATCH /api/v1/invoices/{id}`. Only extraction fields are editable;
nested objects/line-item arrays are replaced as complete field values. A real edit
increments the revision, preserves original extraction, records before/after diffs,
sets `review_required`, clears current validation, and enters `NEEDS_REVIEW`.
An identical-value correction records a no-change audit without incrementing revision.

Then submit to `/revalidate`, `/review`, and `/post`, respectively:

```json
{"expected_revision":2}
```

```json
{"expected_revision":2,"decision":"APPROVE","notes":"Corrected total verified"}
```

```json
{"expected_revision":2}
```

Corrections must be explicitly revalidated before approval/posting. Approval runs
fresh checks and binds the current revision and canonical payload SHA-256. It cannot
waive arithmetic, vendor, duplicate or other blockers. Corrected/flagged invoices
stay `NEEDS_REVIEW` after passing revalidation until that payload is approved.
Another real edit invalidates the previous approval by creating a new revision.

Reject with `decision: "REJECT"` and non-empty notes. A ready invoice first enters
review and is then rejected in the same audited transaction. Rejection is terminal.
Repeated identical reviews return the same decision; recorded review notes cannot
be silently changed. Stale revisions and terminal edits return HTTP 409.

Posting locks the invoice and normalized business identity, checks supplier policy
under a shared row lock, and re-runs all blocking rules inside the transaction.
Ledger insert, `POSTED` transition and audit events commit atomically. A blocker
returns 409 and persists fresh failed checks and the review state. A missing current
approval also returns 409. Database uniqueness independently protects invoice ID and
supplier/invoice number; conflicts roll back partial writes and return to review.
Retried posting returns the same ledger ID. Clean, never-flagged invoices may be
posted explicitly without a separate review decision. Automatic posting is not
implemented; keep `AUTO_POST_CLEAN=false`.

Register an approved unknown supplier with `POST /api/v1/vendors` (all synthetic):

```json
{"display_name":"Unregistered Supplier 1","expected_currency":"USD","baseline_amount_limit":"5000.00","is_approved":true}
```

Supplier names use the same exact normalization as invoice validation. Amount
thresholds require a currency; JPY thresholds must be whole yen. Registration is
audited and does not waive invoice rules. Revalidate and approve the held invoice.

Ledger rows retain the posted payload/revision snapshot, so subsequent registry
display-name changes do not alter exports. The CSV includes only posted entries,
quotes embedded commas/quotes/newlines, uses UTF-8 with BOM, and prefixes potentially
active formula cells with an apostrophe (including leading whitespace/control and
Unicode variants). Filename dates and timestamps use UTC. Export is generated in
memory for this small demo; it is not a large-ledger streaming implementation.
Statistics keep totals separated by currency and are dashboard summaries, not a
cross-currency financial aggregate.

## Extraction and retry behavior

Mock mode requires no external credentials. The adapter resolves the **actual file
SHA-256**, not its uploaded filename. Unknown files fail explicitly with
`MOCK_FIXTURE_NOT_FOUND`; the failure fixture produces `MOCK_EXTRACTION_FAILED`.
No guessed extraction is returned for an unknown document.

The processing endpoint runs synchronously. The `EXTRACTING` state and attempt are
committed before model I/O, so another request can observe processing in progress.
Concurrent requests for the same invoice return the running attempt instead of
launching another extraction. Completed extraction results are idempotent and never
overwritten by another process call. Terminal invoices reject re-extraction.

Failed extraction requires an explicit `?retry=true` request. If a worker or server
dies while extracting, wait two minutes from the attempt start and retry explicitly.
The old attempt is marked failed with `PROCESSING_INTERRUPTED`. A late old worker
cannot overwrite a newer attempt. There is no automatic retry worker in this milestone.

For optional live Gemini extraction, set these in ignored `.env`, choosing a model
supported by your account, then recreate the backend:

```dotenv
AI_MODE=gemini
GEMINI_API_KEY=YOUR_LOCAL_KEY
GEMINI_MODEL=YOUR_SUPPORTED_MODEL
GEMINI_TIMEOUT_SECONDS=10
GEMINI_MAX_ATTEMPTS=3
```

```powershell
docker compose up -d --force-recreate backend
```

The official `google-genai` SDK sends inline document bytes and a fixed structured
schema; the response is validated locally again. Money must be decimal strings,
not JSON floats. The adapter uses at most three attempts and a configured HTTP
timeout per attempt (1–15 seconds), with bounded jittered delays for transient
transport/429/5xx failures. SDK-internal retries are disabled. Allow a longer client
timeout (for example, 60 seconds) for live requests; there is no latency guarantee.
Provider exception text and raw responses are not logged or stored in attempt errors.
Missing key/model configuration becomes `GEMINI_NOT_CONFIGURED`, with no API call.

## Validation policy

Rules run in fixed order, use Decimal arithmetic, and record passed and failed checks.
They cover required fields, ISO/calendar dates and date order, quantity/price and
subtotal/total/tax arithmetic, supported currency/precision, negative values and
ledger range, approved supplier, normalized supplier/invoice duplicate identity,
supplier currency and amount threshold, and uncertainty/missing source evidence.
Missing arithmetic inputs require review; an absent tax rate is never inferred.
The simple explicit-rate calculation assumes the full subtotal is taxable.

Supported currencies are USD, EUR, GBP (two decimal places) and JPY (zero decimal
places). Three-decimal currencies are blocked because the current ledger is
`numeric(18,2)`. `MONEY_TOLERANCE` applies only to USD (0–0.01); EUR/GBP use one cent
and JPY uses exact integer comparisons after rounding. Unit prices and quantities
may contain up to six decimal places. Thresholds are never compared across currencies.

Normalization uses Unicode NFKC, case folding, and collapsed whitespace; punctuation
is preserved. There is no fuzzy supplier approval. Business duplicates are detected
against other active invoices and ledger identities, independent of total. Exact
file repeats still return the original invoice at ingestion. Rejected/failed invoice
peers are excluded from active duplicate checks. Validation is a snapshot; posting
rechecks blockers inside its transaction. An exception sets the sticky
`review_required` flag. Reject an active duplicate before trying to post its original;
if the original was flagged in the meantime, it also requires current review.

Evidence is a short source snippet, not proof of source truth or calibrated AI
confidence. Multi-rate tax, shipping/discount allocation, credit notes, and OCR
training remain outside the MVP. Reviewers are accountable for manual corrections
that disagree with the document; approval records a human decision, not authenticity.

## Limits

Synthetic demonstration only. No cloud/public deployment has been performed.
The public-mode configuration is read-only. Private operators use Argon2id-backed
login with HttpOnly JWT cookies, PostgreSQL sessions, refresh rotation and CSRF
protection. Integration intake instead requires `X-Integration-Key` and
`Idempotency-Key`; those keys do not grant operator access.
Windows filesystem permissions
inherit from the local account; POSIX modes also restrict files in Linux containers.
Normal DB failures clean up new files; crash recovery for orphaned files is pending.
Database triggers protect audit, review, and ledger rows against ordinary UPDATE/
DELETE, not an administrator changing the schema. No malware scanning, payments,
or ERP integration is provided. The operator dashboard is writable only after
authentication. Publish only the separate public-mode configuration; the writable
local stack is not public production authentication.

See [architecture](architecture.md) for decisions and
[Day 1 progress](day-1-progress.md), [Day 2 progress](day-2-progress.md),
and [Day 3 progress](day-3-progress.md), [Day 4 progress](day-4-progress.md)
and [Day 5 progress](day-5-progress.md)
for actually executed checks.

## Layout

- `backend/`: API, business rules, database migrations, and tests.
- `frontend/`: dashboard.
- `n8n/`: automation workflows.
- `infrastructure/`: deployment configuration.
- `docs/`: supplied requirements and project documentation.

The supplied requirements are preserved in `docs/PROJECT_SPEC.md` and
`docs/CODEX_START_HERE.md` for subsequent implementation.

## Configuration

`.env.example` contains placeholders only. Use the setup helper or copy it to `.env`
and replace all `CHANGE_ME` values. Never commit real secrets
or client documents.


## Durable investigation worker (Days 9–12)

After installing the pinned backend requirements and applying migrations:

```powershell
.venv/Scripts/python.exe scripts/dev.py migrate
.venv/Scripts/python.exe scripts/dev.py worker --setup-only
.venv/Scripts/python.exe scripts/dev.py worker
```

The worker initializes the official PostgreSQL checkpoint schema using its supported
setup API. No Redis or Celery is required. For Docker, build the matching backend
image, migrate it, then enable the optional worker profile:

```powershell
docker compose build backend
docker compose run --rm --no-deps backend python -m alembic upgrade head
docker compose --profile dashboard --profile automation --profile investigation up -d --no-build
```

Authenticated POST `/api/v1/invoices/{id}/investigations` enqueues the captured
revision. Poll GET `/api/v1/investigations/{run_id}` every 2–5 seconds with backoff,
stopping at a terminal status. Creator-only cancel/retry controls require the same
session and CSRF protection as existing operator actions. A newer invoice or source
version requires a new investigation. Reports contain authenticated, version-bound
`evidence_links`; their source excerpts remain untrusted advisory evidence.

The worker image must match the migrated API code. Existing local containers are
not updated merely by changing repository files. The original n8n workflow still
handles intake and notifications; it does not automatically start investigations
or post anything to the ledger.

## Live investigation and investigation UI (Days 13–14)

In private mode, open a review invoice with current validation and select the
**Investigation** tab. Start a run, inspect its progress, source citations and
uncertainties, or cancel/retry when the server permits. Findings are advisory;
the existing financial review controls remain separate. Public demo mode cannot
start investigations or read private investigation/evidence endpoints.

To opt into paid Gemini investigation, set `INVESTIGATION_MODE=gemini` alongside
the existing `GEMINI_API_KEY` and `GEMINI_MODEL` on both API and worker. This is
independent of `AI_MODE`, which controls extraction. Never put keys in frontend
environment variables. `scripts/dev.py worker` now respects configured live jobs;
the test command still strips provider keys and forces offline mock defaults.

Install `backend/requirements.txt`, apply migration `0010_live_investigation`, and
initialize the worker checkpoints before starting the matching API and worker.
For containers, build **both backend and frontend**, migrate with the new backend
image and start the dashboard/automation/investigation Compose profiles. Back up
the existing database first; preserve PostgreSQL, n8n and invoice-file volumes.
No extra MCP container or public listener is needed: the worker owns a local
stdio subprocess in the same backend image.

Live defaults: eight logical model steps, twelve generation HTTP attempts, twelve
tool requests, two maximum repairs, 24,000 cumulative tokens and a 180-second
deadline from first claim. The deadline includes retry/recovery downtime as a
conservative bound. Network calls are capped at sixty seconds, MCP calls at ten, with a separate twenty-second startup allowance;
unknown usage retains its reservation. Budgets survive retries and restarts.
No exact billing cap or exactly-once model request guarantee is claimed.

The explicitly paid synthetic verification command is:

```powershell
.venv/Scripts/python.exe scripts/run_live_investigation_smoke.py --run-paid-synthetic
```

It creates/removes its own random QA schema, uses mock extraction and genuine
Gemini investigation, checks versioned MCP evidence and compares changed evidence.
It never seeds an invented PO into an application invoice. Full results and any
failed attempts must be read in the milestone report; one pair is not an accuracy
benchmark.

## Investigation examples without a model

These use a scripted mock and need the local PostgreSQL running. Each creates and removes its own schema:

```powershell
.venv/Scripts/python.exe scripts/run_investigation_demo.py
.venv/Scripts/python.exe scripts/run_routing_demo.py
.venv/Scripts/python.exe scripts/run_parallel_demo.py
```

## Development notes

Progress records, with the checks actually run: [Day 1](day-1-progress.md), [Day 2](day-2-progress.md), [Day 3](day-3-progress.md), [Day 4](day-4-progress.md), [Day 5](day-5-progress.md), [Day 6](day-6-progress.md), [Day 7](day-7-progress.md), [Day 8](day-8-progress.md), [Day 9](day-9-progress.md), [Day 10](day-10-progress.md), [Day 11](day-11-progress.md), [Day 12](day-12-progress.md), [Day 13](day-13-progress.md), [Day 14](day-14-progress.md).
Also: [benchmark](benchmark.md), [live investigation verification](investigation-verification-2026-11-19.md),
[deployment](deployment.md).
