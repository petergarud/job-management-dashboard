# Project Feature Requirements — Job Management Dashboard

**Purpose:** This document defines the complete functional, technical, and architectural requirements for the Job Management Dashboard take-home assignment. Every item in this document must be implemented and verified before the project is considered feature-complete.

**Priority order:** Core requirements and the clean-environment `make test` gate come first. The confirmed stretch goal (Job Status History View) comes after the core works end-to-end. Other stretch goals (filtering/sorting, job details page, unit-test suites) are intentionally deferred unless the core, history view, and `make test` are already solid.

**AI usage:** AI-assisted work on this project is documented continuously in `docs/AI_USAGE_LOG.md`, including the prompts and scoping/refinement input from the developer, not just agent output. See Section 6.

---

## 1. Tech Stack & Project Constraints
- [ ] **Backend:** Python, Django, Django REST Framework (DRF), PostgreSQL.
- [ ] **Frontend:** React with TypeScript, built with Vite. The app is served at `http://localhost:3000`; the backend API is at `http://localhost:8000`.
- [ ] **Testing:** Playwright for End-to-End (E2E) testing.
- [ ] **Containerization:** Docker and Docker Compose v2.
- [ ] **Automation:** `Makefile` at the repository root.

---

## 2. Backend Requirements (Django & PostgreSQL)

### 2.1 Project Structure & Database
- [ ] Create a single Django project with a **single Django application** (e.g., `jobs`).
- [ ] Configure Django to connect to **PostgreSQL** via environment variables (no SQLite in Docker/production).
- [ ] Include a database readiness wait/healthcheck so migrations and server startup never race against PostgreSQL initialization.
- [ ] **API routing:** The frontend JavaScript calls the API through a relative `/api/` path, and the frontend server reverse-proxies `/api/` to the backend Docker service. Do not hard-code `http://localhost:8000` in browser code: that works for a human on the host but fails inside the Playwright container, where `localhost` is not the backend. The same build must work for a human at `localhost:3000` and for Playwright inside Docker. Do not install or enable CORS (no `django-cors-headers`): same-origin proxying makes it unnecessary, and permissive CORS would undo the CSRF protection described in Section 2.4.
- [ ] Include a simple `GET /api/health/` readiness endpoint so Docker Compose healthchecks can tell when the backend is actually ready. It returns `200` with body `{"status": "ok"}` only when Django is up and a cheap database check (e.g. `SELECT 1`) succeeds, and a generic `503` (no exception detail, versions, or settings) when it does not; it must not depend on authentication or session state.
- [ ] **Frontend serving:** Build the React app in a Node build stage and serve the static `dist/` output with **nginx** in the runtime image (no Vite dev/preview server in the evaluated stack). The nginx config (`frontend/nginx.conf`) listens on port `3000`, reverse-proxies `/api/` to the backend service, serves hashed static assets with long-lived immutable cache headers and `index.html` with no-cache, enables gzip for static assets, and applies the SPA fallback (`try_files ... /index.html`) only outside `/api/` so API and missing-asset requests still return real `404`s. Because nginx caches upstream DNS at startup, the config must use Docker's embedded DNS resolver (`127.0.0.11`) with a short validity period (or an equivalent mechanism) so recreating the backend container does not leave the frontend proxying to a stale IP. The `/api/` proxy sets `proxy_set_header Host $host;` (so Django sees `localhost` from a human and `frontend` from Playwright — see `ALLOWED_HOSTS` in Section 2.4), plus `X-Forwarded-For` and `X-Forwarded-Proto` for logging; Django must not trust forwarded-host headers. nginx also sets `server_tokens off`, `client_max_body_size` aligned with the Django request-body cap in Section 2.4, and security headers on the SPA, static assets, and proxied API responses: `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: same-origin`, and a Content-Security-Policy of `default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'`. Beware the nginx `add_header` inheritance trap: an `add_header` inside a `location` block overrides server-level headers, so the static-asset location (which sets cache headers) must repeat or include the security headers rather than silently dropping them. The strict `style-src 'self'` assumes status colors use CSS classes, not React inline `style` props; if implementation hits friction, relaxing `style-src` to allow `'unsafe-inline'` is acceptable — relaxing `script-src` is not.
- [ ] **Backend serving:** For this take-home, Django's `runserver` (with `--noreload`, bound to `0.0.0.0:8000`) is acceptable and keeps the stack simple. The README must state plainly that this is a take-home simplification: a production deployment would use a real WSGI server such as Gunicorn with multiple workers behind a reverse proxy / load balancer. The API is JSON-only: no Django admin, no DRF browsable API renderer, and therefore no WhiteNoise/`collectstatic` machinery.
- [ ] **Migrations:** A backend entrypoint script waits for PostgreSQL readiness, runs `python manage.py migrate --noinput`, then `exec`s the server so it receives signals directly. Migrations are committed to the repo; `makemigrations` never runs in a container. No separate migration service in Compose — with a single backend replica the entrypoint is sufficient, and repeat runs are a no-op. The README notes that multiple backend replicas would need migrations moved to a dedicated one-shot step to avoid concurrent-migration races.

### 2.2 Data Models
- [ ] **`Job` Model:**
  - `id`: Auto-generated primary key.
  - `name`: Non-empty `CharField(max_length=255)` representing the job name (e.g., `"Fluid Dynamics Simulation"`, `"ML Model Training"`). Names are trimmed of surrounding whitespace; duplicate names are allowed.
  - `created_at`: `DateTimeField(auto_now_add=True)`, automatically set on creation.
  - `updated_at`: `DateTimeField(auto_now=True)`, automatically updated on each save.
- [ ] **`JobStatus` Model:**
  - `id`: Auto-generated primary key. **Each appended status row gets its own new `id`** — this is distinct from `Job.id`, which never changes. Because clients cannot supply a timestamp and every status is appended by the server in order, `JobStatus.id` is the authoritative sequence: a job's latest status is its `JobStatus` row with the highest `id`, and history is ordered by `-id`. `timestamp` is display/audit data, not the ordering authority, so timestamp ties or clock adjustments cannot change which status is current.
  - `job`: `ForeignKey(Job, on_delete=models.CASCADE, related_name="statuses", db_index=False)` so deleting a `Job` automatically deletes all associated `JobStatus` records. `db_index=False` because the composite index below already covers lookups and cascade deletes by `job`; a second standalone FK index would only add write overhead on every status insert.
  - `status_type`: `CharField(max_length=20)` with `choices` containing at least four distinct states:
    - `PENDING`
    - `RUNNING`
    - `COMPLETED`
    - `FAILED`
  - `timestamp`: `DateTimeField(default=timezone.now)`, capturing when the status was recorded.
- [ ] **Database Indexing (Performance):** The access patterns are: (1) list jobs newest first, (2) look up one specific job, and (3) for a specific job, get its latest status or its full status history in order.
  - Patterns (1) and (2) are served by the `Job` primary key: jobs are ordered by `-id` (insertion order, i.e. newest first), so no separate `created_at`/`updated_at` index is needed. An index on `created_at` or `updated_at` would only be added if the product later sorts or filters by those fields.
  - Pattern (3) is served by one composite covering index on `JobStatus`: `Index(fields=["job", "-id"], include=["status_type", "timestamp"])`. This makes latest-status lookup and history queries for a job index-only scans in the correct order, with no extra sort and no heap fetch per row. **Notify-before-dropping checkpoint:** the `include=[...]` covering columns are required, not optional. Only if implementing them causes substantial difficulty may an implementation agent propose simplifying to a plain composite index — and it must notify the developer, explain the difficulty and tradeoff, and get approval before doing so. Never drop them silently (see `AGENTS.md`).

### 2.3 RESTful API Endpoints
All endpoints must return proper JSON responses, validate input, and return standard HTTP status codes (`200`, `201`, `204`, `400`, `404`).

- [ ] **`GET /api/jobs/`** (required contract — list **all** jobs)
  - Returns **every** job as a bare JSON array, newest first, ordered by `-id`. This endpoint is intentionally unpaginated because the assignment requires listing all jobs, and the frontend uses this endpoint.
  - Each job object **must** include:
    - `id`
    - `name`
    - `current_status` (the `status_type` from the **latest** `JobStatus` entry for that job, i.e. the entry with the highest `JobStatus.id`)
    - `created_at`
    - `updated_at`
  - **N+1 Query Prevention:** Retrieve `current_status` efficiently using a Django `Subquery`/`OuterRef` annotation (or equivalent single-query strategy) rather than querying `JobStatus` per job in a loop. Note this is one round trip, not free work: PostgreSQL still probes the `JobStatus` index once per job returned, which is exactly why the paginated endpoint below exists for scale.
- [ ] **`GET /api/jobs/paginated/`** (implemented and ready, not used by the frontend yet)
  - Keyset (cursor) pagination over the same ordering (`-id`), sharing the same queryset/serializer logic as `GET /api/jobs/` so the two endpoints cannot drift apart. This is the endpoint the frontend would switch to at scale (with a "Load more" control); it is implemented now so that switch is a frontend change, not a backend project.
  - Query parameters: `limit` (default `50`, maximum `100`; invalid or out-of-range values return `400`) and `cursor` (the `id` of the last job from the previous page; omit for the first page; invalid values return `400`). The next page is `id < cursor` ordered by `-id`, fetching `limit + 1` rows to detect whether another page exists — no `COUNT(*)` query.
  - Response envelope: `{ "results": [ ...job objects as above... ], "next_cursor": <id or null> }`, where `next_cursor` is `null` on the last page.
  - Do not use DRF's global pagination settings or offset/page-number pagination anywhere; pagination exists only on this endpoint, explicitly.
- [ ] **`POST /api/jobs/`**
  - Accepts `{ "name": "<string>" }`.
  - Validates that `name` is present and not blank/whitespace-only (`400 Bad Request` if invalid).
  - Creates the `Job` and **automatically creates an initial `JobStatus` entry** with `status_type="PENDING"` inside a database transaction (`transaction.atomic()`).
  - Returns `201 Created` with the created job payload including `current_status: "PENDING"`.
- [ ] **`PATCH /api/jobs/<id>/`**
  - Accepts `{ "status_type": "<PENDING|RUNNING|COMPLETED|FAILED>" }`. `status_type` is required; renaming a job via PATCH is out of scope.
  - Validates that `status_type` is present and one of the allowed choices (`400 Bad Request` if missing/invalid; `404 Not Found` if job does not exist).
  - **Appends a new `JobStatus` row** for the job with the new `status_type` on every valid PATCH, even if it matches the current status—must **never** overwrite or mutate previous `JobStatus` rows.
  - Locks the `Job` row (`select_for_update`) inside `transaction.atomic()` so concurrent status appends for the same job serialize and "latest status" is unambiguous, and updates `Job.updated_at` (e.g., via `job.save(update_fields=["updated_at"])`) in the same transaction.
  - Returns `200 OK` with the updated job payload reflecting the new `current_status`.
- [ ] **`DELETE /api/jobs/<id>/`**
  - Deletes the specified `Job` (`404 Not Found` if it does not exist).
  - Guarantees all associated `JobStatus` entries are deleted (via `CASCADE`).
  - Returns `204 No Content`.
- [ ] **Stretch Goal Endpoint — `GET /api/jobs/<id>/history/`**
  - Returns `404 Not Found` if the job does not exist.
  - Returns the full list of `JobStatus` entries for the specified job, newest first (ordered by `-id`), where each entry includes `id`, `status_type`, and `timestamp`. The UI labels this ordering clearly. Full history is returned for now (per-job history is small in normal use); the composite `JobStatus` index already supports keyset-paginating this endpoint later if a job's history ever grows large, and the README notes that path rather than silently capping history.

### 2.4 Security (local evaluation threat model)

This app is unauthenticated by design and runs locally in Docker for evaluation, holding synthetic data. The security requirements below are sized to that threat model: they keep an unauthenticated, destructive API off the evaluator's network, stop a malicious website in the evaluator's browser from writing to it cross-origin, prevent stored XSS via job names, and avoid unsafe Django/Docker defaults — without adding enterprise complexity that would put the core requirements or the `make test` gate at risk.

- [ ] **No authentication, explicitly:** The assignment does not require authentication, so there are no users, sessions, or tokens. DRF is configured with `permission_classes = [AllowAny]` and `authentication_classes = []`; there is no Django admin route and no superuser is created. Do not leave DRF's session/basic authentication defaults in place by accident.
- [ ] **JSON-only parser and renderer; no CORS:** DRF accepts and returns JSON only (`JSONParser` / `JSONRenderer`), and CORS is not installed or enabled (see Section 2.1). This is the CSRF defense for an unauthenticated API: a cross-origin "simple" request from a malicious website cannot set `Content-Type: application/json` without a preflight, the preflight fails because no CORS headers are returned, and form-encoded or `text/plain` posts are rejected with `415`. No CSRF tokens are needed because there is no session authentication; if authentication is ever added, this decision must be revisited.
- [ ] **`DEBUG` off by default:** `DEBUG` defaults to `False` and is env-overridable only with strict parsing (only `"true"`/`"1"` enable it — never `bool(os.getenv(...))`, where the string `"false"` is truthy). This matters because the backend runs `runserver`: a leftover `DEBUG=True` from `startproject` would serve full stack-trace error pages. With `DEBUG=False` and a JSON-only API, error responses stay generic.
- [ ] **`ALLOWED_HOSTS` is an explicit list, never `*`:** Default `localhost,127.0.0.1,backend,frontend`, env-overridable as a comma-separated list. `frontend` covers Playwright reaching the app as `frontend:3000` with the `Host` header preserved by nginx; `backend` covers direct service-name access; `localhost`/`127.0.0.1` cover the human and the backend healthcheck. An explicit list also blocks DNS-rebinding hostnames. Django does not trust `X-Forwarded-Host` (`USE_X_FORWARDED_HOST` stays off).
- [ ] **Secrets come from the environment; committed defaults are labeled dev-only:** `SECRET_KEY` and the PostgreSQL credentials are read from environment variables. Because the app must run out of the box with no manual `.env` file, `docker-compose.yml` supplies clearly labeled dev-only defaults (e.g. values prefixed `dev-only-insecure-`), using the same interpolation variables for the `db` and `backend` services so the credentials cannot drift apart. The `startproject`-generated `django-insecure-` key must not be committed. The README states these defaults are for local evaluation only and must be overridden for any real deployment.
- [ ] **Explicit serializer fields (no mass assignment):** Serializers list their fields explicitly — never `fields = "__all__"`. `id`, `created_at`, `updated_at`, and `current_status` are read-only/server-derived. Unknown fields in a request body are ignored but never applied (e.g. a `PATCH` that also sends `name` must not rename the job; renaming is out of scope).
- [ ] **ORM only:** All data access goes through the Django ORM. No raw SQL, `.extra()`, or user-supplied `order_by`/filter field names; if sorting or filtering is ever added, the allowed fields are an explicit server-side allowlist.
- [ ] **No error leakage:** API error responses are generic JSON (field-level validation messages are fine; exception strings, stack traces, settings, and versions are not). Views never return `str(exception)` to the client. The frontend displays validation messages and generic failure text, rendered as text (see Section 3.1).
- [ ] **Request body size cap:** Legitimate payloads are under 1 KB, so cap request bodies at roughly 64 KB in Django (`DATA_UPLOAD_MAX_MEMORY_SIZE`) and align nginx `client_max_body_size` with it.
- [ ] **Only the contracted surface exists:** Only the routes and methods in Section 2.3 (plus `GET /api/health/`) are exposed — no DRF API root, no `GET /api/jobs/<id>/`, no `PUT`. Anything else returns `404`/`405`.
- [ ] **Loopback-only host publishing:** Container-internal binds (`0.0.0.0:8000`, nginx on `3000`) are correct and necessary, but Compose publishes host ports on loopback only (`127.0.0.1:3000:3000`, `127.0.0.1:8000:8000`), and PostgreSQL's port is not published to the host at all. This keeps the unauthenticated API off the evaluator's LAN, including after `make test` leaves the stack running. Port-forwarding setups still work because they connect via loopback.
- [ ] **Container hygiene:** Backend and frontend containers run as non-root users (nginx listening on `3000` makes an unprivileged nginx image usable without port remapping; the backend entrypoint's wait/migrate/`exec` flow runs fine as a non-root user). No `privileged` mode, no host networking, no `docker.sock` mount. The entrypoint and healthchecks never print environment variables and never pass the database password as a command-line argument (visible in `ps`).
- [ ] **Explicitly out of scope for this take-home** (named in the README so they read as decisions, not omissions): authentication/users/roles, TLS/HSTS/secure cookies (they would break plain-HTTP localhost evaluation), rate limiting (throttling behind the proxy would bucket all requests under the proxy's IP and could trip the evaluator; a real deployment throttles at the edge), secrets management, encryption at rest, audit logging of actors, UUID primary keys, base-image digest pinning / `pip --require-hashes`, and vulnerability scanners inside `make test` (advisory flakiness must never stop evaluation; run `npm audit`/`pip-audit` manually before submission instead).

---

## 3. Frontend Requirements (React & TypeScript)

### 3.1 Setup & Type Safety
- [ ] React + TypeScript application with strict TypeScript checking enabled (`strict: true`; avoid `any` — if one is truly unavoidable, isolate it and justify it in a comment).
- [ ] Shared TypeScript types/interfaces for `Job`, `JobStatusType`, `JobStatusEntry`, and API error responses.
- [ ] Clean API client module centralizing `fetch`/HTTP calls and error parsing.
- [ ] **XSS-safe rendering:** Job names and API error text are rendered as text only (React's default escaping) — no `dangerouslySetInnerHTML` or `innerHTML` anywhere. Do not blacklist characters like `<` in job names; output encoding is the defense, and a job named `<b>test</b>` should display literally. No runtime third-party assets (CDN scripts/fonts) — everything is bundled, which also keeps evaluation working offline. API data (including the cached status history) lives in component state only; nothing is persisted to `localStorage`/`sessionStorage`, and there are no tokens to store.

### 3.2 Core UI Features
- [ ] **Job List View:**
  - Fetches and displays all jobs from `GET /api/jobs/` (the required list-all contract). The paginated endpoint exists for scale but the frontend does not use it in this take-home; do not add unused pagination/virtualization code to the frontend.
  - Each job item clearly displays its `name` and `current_status` (e.g., styled status badge).
  - Displays a clean loading state while fetching and a helpful empty state when no jobs exist.
- [ ] **Fetch only what is needed / client-side caching:**
  - Create, status-update, and delete update local React state from the API response payload — never refetch the whole job list after a mutation.
  - Status history is fetched on demand when a job's history view is opened, not for every job up front. A job's fetched history is cached in component state and reused on reopen, and must be refreshed/invalidated after that job's status changes so it never shows stale entries. **Notify-before-dropping checkpoint:** this history caching is required, not optional. Only if implementing it (especially correct invalidation) causes substantial difficulty may an implementation agent propose simplifying to fetching fresh history on every open — and it must notify the developer, explain the difficulty and tradeoff, and get approval before doing so. Never drop it silently (see `AGENTS.md`).
  - No HTTP caching of mutable API responses and no backend cache layer in this take-home; static assets are cached via nginx headers (see Section 2.1). Backend/shared caching is a README scaling note only.
- [ ] **Create Job Form:**
  - Input field and submit button to create a new job by entering a name.
  - **Client-side validation:** Prevents submitting an empty or whitespace-only name and displays a clear inline validation message.
  - Clears the input and dynamically updates the job list upon successful creation.
- [ ] **Update Job Status:**
  - Per-job control (e.g., `<select>` dropdown or status action buttons) allowing the user to change the job's status to any of the four defined states (`PENDING`, `RUNNING`, `COMPLETED`, `FAILED`).
  - Triggers `PATCH /api/jobs/<id>/` and dynamically updates the job's displayed status in the UI.
- [ ] **Delete Job:**
  - Per-job delete button that triggers `DELETE /api/jobs/<id>/` and dynamically removes the job from the UI.
- [ ] **Error Handling:**
  - Displays a clear, user-visible error banner/message if fetching, creating, updating, or deleting a job fails (network error or non-2xx API response).
- [ ] **Styling & UX:**
  - Presentable, responsive, and clean UI with clear visual hierarchy, distinct status colors, and accessible labels (`aria-label` / associated `<label>` elements for reliable Playwright selectors).

### 3.3 Confirmed Stretch Goal — Job Status History View
- [ ] For each job in the list, provide a clear trigger (e.g., `"History"` button or expandable row/modal/drawer) to view that job's full status history.
- [ ] Fetches `GET /api/jobs/<id>/history/` and displays every recorded `JobStatus` entry with its `status_type` and human-readable `timestamp`.
- [ ] Updates accurately after the user changes a job's status (showing the newly appended status entry alongside all previous entries).
- [ ] Handles loading and error states cleanly within the history view.

---

## 4. Testing Requirements (Playwright E2E)
- [ ] Include a Playwright E2E test suite in a dedicated directory (e.g., `e2e/`).
- [ ] **Required Critical Flow Test:**
  1. Navigate to the application URL.
  2. Create a new job via the form and verify it appears in the job list with initial status `PENDING`.
  3. Update that job's status to a different state (e.g., `RUNNING` or `COMPLETED`) and verify the updated status is displayed in the UI (and persists across a page reload).
- [ ] **Required Additional E2E Coverage:**
  - Verify client-side validation when submitting an empty job name.
  - Verify the **Job Status History View** displays both the initial `PENDING` entry and the newly added status entry after an update.
  - Verify deleting a job removes it from the list (and stays removed after reload).
- [ ] **Reliability Rules:**
  - Use accessible locators (`getByRole`, `getByLabel`, `getByTestId`) rather than brittle CSS classes.
  - Use Playwright's built-in auto-waiting assertions (`expect(...).toBeVisible()`, `expect(...).toHaveText(...)`)—no arbitrary `waitForTimeout` sleeps.
  - Use unique job names (e.g., with timestamps/UUIDs) so tests remain deterministic even if run repeatedly.

---

## 5. Performance Considerations

**Implemented in this take-home:**
- [ ] Composite covering index on `JobStatus(job, -id)` including `status_type` and `timestamp`; job list ordered by `-id` on the primary key; N+1-free latest-status query (one round trip, one index probe per job returned).
- [ ] `GET /api/jobs/` returns all jobs as required, and `GET /api/jobs/paginated/` implements keyset pagination (default 50, max 100, no count query) ready for the frontend to switch to. Keyset pagination seeks via the index and reads one page — roughly `O(log N + page size)` — avoiding offset pagination's scan-and-discard of skipped rows and its instability when rows are inserted between page fetches. Do not claim it is `O(1)`.
- [ ] Minimal list payload (no nested history), frontend updates local state from mutation responses instead of refetching, history fetched on demand per job, nginx serving static assets with gzip and immutable cache headers for hashed files.

**Documented in `README.md` as the scaling path to millions of jobs (not implemented):**
- [ ] Switch the frontend to the paginated endpoint with an explicit "Load more" control (deterministic and accessible; not infinite scroll), bounding each fetch and the initial payload. Add list virtualization only if many loaded rows must stay in the DOM — virtualization bounds DOM nodes, not the data held in state.
- [ ] If filtering/sorting by current status becomes a product requirement, add a denormalized `current_status` column on `Job`, updated in the same transaction as each status append, with an index such as `(current_status, -id)`, plus a backfill and reconciliation check. Filtering on the derived status is the operation that does not scale with page size; plain page fetches do not need denormalization. No materialized view — it would serve stale statuses in an interactive dashboard.
- [ ] Keyset-paginate the history endpoint using the existing index if per-job history grows large.
- [ ] Caching, only with an invalidation story: HTTP conditional requests / ETags or a shared backend cache (e.g. Redis) for read-heavy paths, added when profiling shows database reads dominating — not before, and never as a substitute for pagination and indexing.
- [ ] Decouple components infrastructurally as load grows: stateless backend replicas behind a load balancer with a production WSGI server (Gunicorn) instead of `runserver`, frontend static assets on a CDN, managed PostgreSQL with connection pooling (e.g. PgBouncer) and read replicas for read scaling, migrations as a dedicated one-shot deployment step, and background workers/queues if job execution itself ever moves into this system. The containers are already separate services; scaling means letting each tier scale and deploy independently, not splitting into microservices by default.

**Explicitly not doing:** offset/page-number pagination, DRF global pagination, infinite scroll, a virtualization library, status filtering/search, a backend cache layer, a materialized view, or seeding/benchmarking inside `make test`. The README must not claim millions of jobs were tested; it describes what is implemented, what the next steps are, and why.

---

## 6. AI Usage Documentation

AI use is part of the deliverable, not an afterthought. It is documented continuously in `docs/AI_USAGE_LOG.md` as the work happens, and the README's AI usage section is written from that log at the end.

- [ ] **Update the log as you go** — after each substantive agent session, major decision, or bug fix — rather than reconstructing it at the end.
- [ ] **Capture the developer's input, not just agent output:** how the work was scoped, the key prompts given, what was questioned, corrected, accepted, or rejected, and the decisions made. This includes using multiple agents to check each other's planning and output.
- [ ] **Note what was less than satisfactory:** AI mistakes, blind spots, or weak outputs, how they were caught, and how they were fixed.
- [ ] **Keep it lightly structured:** date/tool/phase, what was asked, what the AI produced, what the developer refined or decided, files changed, verification done, and time spent. Quote or excerpt key prompts where useful; label summaries as summaries.
- [ ] **Track time as you go** so the README time-spent breakdown is based on the log, not memory.