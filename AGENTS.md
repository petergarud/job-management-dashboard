# AGENTS.md — Instructions for AI Coding Agents

## 1. Mission & Source of Truth
You are building the **Job Management Dashboard** full-stack take-home assignment (Django + PostgreSQL, React + TypeScript, Docker Compose, Makefile, Playwright E2E).

Before writing or modifying code, **always read and follow**:
1. `docs/REQUIREMENTS_FEATURES.md` — Defines every required feature, model, API endpoint, UI behavior, and the confirmed stretch goal (**Job Status History View**).
2. `docs/REQUIREMENTS_DELIVERABLES.md` — Defines the repository deliverables, clean-environment `make test` gate, evaluation criteria, and README/AI documentation requirements.
3. `docs/AI_USAGE_LOG.md` — The running log of AI use on this project. Read it for context on prior decisions, and keep it updated as described in Section 5.

Do not declare the project complete until **every checklist item** in the requirements documents is verified and the AI usage log is up to date.

---

## 2. Non-Negotiable Technical Constraints
- **Clean-Environment `make test` Gate:** The evaluator will run `make test` on a fresh Linux or macOS machine with **only** `make`, `docker`, `docker compose v2`, `bash`, and DockerHub access.
  - **NEVER** require host-installed Python, Node, npm, or Playwright.
  - Run Playwright inside its own Docker container orchestrated via `docker-compose.yml`.
  - `make test` is self-contained: it builds, starts the stack, waits on healthchecks, runs the tests, and returns the test runner's exit code. It must not assume `make up` was run first.
  - Ensure `make clean && make test` works from a cold start without requiring a manual `.env` file, and verify `make test` from a fresh clone of the pushed repo before submission.
  - The frontend calls the API via a relative `/api/` path proxied by nginx to the backend service. Never hard-code `http://localhost:8000` in browser code; it breaks inside the Playwright container.
- **Serving (decided, do not improvise):** Frontend is a multi-stage build served by **nginx** (`frontend/nginx.conf`: port `3000`, `/api/` proxy with Docker embedded-DNS resolution, SPA fallback only outside `/api/`, gzip + immutable cache headers for hashed assets). Backend runs Django **`runserver --noreload`** for this take-home (README notes production would use Gunicorn); JSON-only API, no admin/browsable renderer/WhiteNoise. A backend entrypoint waits for PostgreSQL, runs committed migrations, then `exec`s the server — no separate migration service, no `makemigrations` in containers. Backend health is readiness (`GET /api/health/` including a DB check); frontend health checks nginx itself.
- **List-all plus pagination-ready (decided):** `GET /api/jobs/` returns **all** jobs as a bare array ordered by `-id`, as the assignment requires, and the frontend uses it. `GET /api/jobs/paginated/` additionally implements keyset pagination (`limit` default 50/max 100, `cursor` = last job `id`, `{results, next_cursor}` envelope, no count query, `400` on invalid parameters) sharing the same queryset/serializer logic. Never enable DRF global/offset/page-number pagination. Do not add unused pagination or virtualization code to the frontend.
- **Latest status and indexing (decided):** Each appended `JobStatus` row has its own `id`; latest status and history order are by `JobStatus.id` descending, not by timestamp. Index is `JobStatus(job, -id)` including `status_type` and `timestamp`, with `db_index=False` on the FK. Jobs order by `-id` on the primary key — no `created_at` index. PATCH locks the `Job` row inside its transaction.
- **Performance scope (decided):** No denormalized `current_status`, status filtering/search, infinite scroll, virtualization library, backend cache layer, or materialized view. Those are README scaling notes with named triggers, not code. Frontend updates local state from mutation responses (no full-list refetch) and fetches history on demand per job, caching it and refreshing/invalidating the cached history after that job's status changes.
- **Notify-before-dropping checkpoints (explicit developer instruction):** Two planned pieces were identified in planning as the most complexity-questionable, and the developer decided to **keep both** unless implementation proves genuinely difficult: (1) **frontend history caching with invalidation** (cache a job's fetched history in component state, reuse on reopen, refresh/invalidate after that job's status changes — do not silently simplify to fetch-on-open-every-time), and (2) **the covering index `INCLUDE` columns** (`JobStatus(job, -id)` including `status_type` and `timestamp` — do not silently simplify to a plain composite index). These are **not optional**. An implementation agent may only propose dropping or simplifying either one if it encounters **substantial difficulty** — meaning real implementation trouble, bug risk, or disproportionate time, not minor inconvenience or personal preference. In that case the agent **must notify the developer before dropping it**: stop on that piece, explain the specific difficulty encountered, what was tried, the tradeoff of dropping it, and the recommended simplification, then **wait for the developer's approval** before proceeding without it. Never drop either silently, never mark the related checklist items complete without it, and if the developer approves dropping one, update the requirements docs, README claims, and `docs/AI_USAGE_LOG.md` to match.
- **Single Django App:** Keep the backend to one Django project with one Django app.
- **Append-Only `JobStatus`:** `PATCH /api/jobs/<id>/` must **always create a new `JobStatus` row**—never mutate an existing `JobStatus` record.
- **Cascade Delete:** `DELETE /api/jobs/<id>/` must remove the `Job` and all associated `JobStatus` rows.
- **PostgreSQL Only:** Do not fall back to SQLite in Docker. Use PostgreSQL healthchecks before running migrations and starting Django.
- **TypeScript Strictness:** Keep `strict: true` in `tsconfig.json` and avoid `any`.
- **Security (decided, sized to a local take-home):** The API is unauthenticated by design (`AllowAny`, no authentication classes, no admin route, no superuser) and JSON-only in both directions — JSON parser and renderer, no CORS package; that combination is the CSRF defense, so do not add session auth or permissive CORS "just in case." `DEBUG` defaults to `False` (strict env parsing), `ALLOWED_HOSTS` is the explicit `localhost,127.0.0.1,backend,frontend` list (never `*`), and `SECRET_KEY`/database credentials come from the environment with clearly labeled dev-only defaults in `docker-compose.yml` (never commit the `startproject` `django-insecure-` key). Compose publishes host ports on loopback only (`127.0.0.1:3000`, `127.0.0.1:8000`) and never publishes PostgreSQL's port. Serializers list fields explicitly with server fields read-only; job names and API errors render as text only (no `dangerouslySetInnerHTML`); backend/frontend containers run non-root. Full requirements and the explicit out-of-scope list (auth, TLS, rate limiting, scanners in `make test`, etc.) are in `docs/REQUIREMENTS_FEATURES.md` Section 2.4 — do not add enterprise security complexity beyond it.

---

## 3. Recommended Implementation Order
Work incrementally and verify at each step:
1. **Scaffold & Infrastructure:** Set up `backend/`, `frontend/`, `e2e/`, `docker-compose.yml`, and `Makefile`, including the serving scaffolding (nginx config, backend entrypoint with migrations, healthchecks) so the first `make test` already exercises the real stack.
2. **Backend:** Implement `Job` and `JobStatus` models, migrations (including the covering index), serializers, views (`GET/POST /api/jobs/`, `GET /api/jobs/paginated/`, `PATCH/DELETE /api/jobs/<id>/`, `GET /api/jobs/<id>/history/`, `GET /api/health/`), and the N+1-free latest-status query.
3. **Frontend:** Implement typed API client, job list (from the list-all endpoint), create job form with client-side validation, status selector, delete button, error handling, local-state updates without refetching, and the **Job Status History View** with on-demand fetching.
4. **E2E Testing:** Write deterministic Playwright tests covering create (`PENDING`), status update, status history view, and delete.
5. **End-to-End Verification:** Run `make clean && make test` and confirm exit code `0`; run `make test` a second time to confirm repeatability.
6. **Final Audit:** Walk through every checkbox in `docs/REQUIREMENTS_DELIVERABLES.md`, verify `README.md` accuracy against the finished repo, finish the README AI usage section from `docs/AI_USAGE_LOG.md`, confirm `make test` passes from a fresh clone of the pushed repo, and ensure no extraneous files are left behind.

Core requirements and the `make test` gate come first; the history view stretch goal comes after the core works. Do not let stretch work put the gate at risk.

---

## 4. Coding & Testing Standards
- Keep code modular, readable, and well-typed.
- Use accessible selectors (`getByRole`, `getByLabel`, `getByTestId`) in Playwright tests; never use arbitrary `waitForTimeout` sleeps.

---

## 5. AI Usage Log — Keep It Updated As You Go

AI usage documentation is an emphasized deliverable on this project. `docs/AI_USAGE_LOG.md` is the running record, and the README's AI usage section will be written from it at the end. Do not leave it to be reconstructed from memory.

- **Update the log after each substantive session**, major decision, or bug fix. If you cannot edit it directly, include a ready-to-paste log entry in your summary.
- **Capture the developer's input, not just your output:** how the developer scoped the work, the key prompts they gave, what they questioned, corrected, accepted, or rejected, and the decisions they made. This project deliberately uses multiple agents to check each other's planning and output; record those cross-checks.
- **Record what was less than satisfactory:** mistakes, blind spots, or weak output from any AI (including yourself), how they were caught, and how they were fixed.
- **Keep it lightly structured:** date/tool/phase, what was asked, what the AI produced, what the developer refined or decided, files changed, verification actually run, and time spent. Quote or excerpt key prompts where useful; label summaries as summaries.
- Track time in the log so the README time-spent breakdown is based on it.