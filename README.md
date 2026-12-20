# Job Management Dashboard

A full-stack computational Job Management Dashboard built with **Django**, **PostgreSQL**, **React**, and **TypeScript**, fully containerized with **Docker Compose** and tested end-to-end with **Playwright**.

## Features
- **Job Listing:** View all computational jobs along with their current status (`PENDING`, `RUNNING`, `COMPLETED`, `FAILED`).
- **Create Jobs:** Add new jobs with client-side and server-side validation; newly created jobs automatically receive an initial `PENDING` status entry.
- **Update Job Status:** Transition any job to a new status by appending a new `JobStatus` record (preserving full status history).
- **Delete Jobs:** Remove a job and cascade-delete all associated status records.
- **Job Status History View (Stretch Goal):** Inspect the full chronological history of status transitions for any job.

---

## Prerequisites
Only the following tools are required on the host machine:
- `make`
- `docker`
- `docker compose` (v2)
- `bash`
- Internet access to pull base images and packages during the Docker build

No local Python, Node.js, or Playwright installation is required.

---

## Quick Start (Makefile Commands)

| Command | Description |
| :--- | :--- |
| `make build` | Builds all Docker images (backend, frontend, and E2E test runner). |
| `make up` | Starts PostgreSQL, runs Django migrations, and starts the backend and frontend services (detached). |
| `make test` | Self-contained: builds images if needed, starts the full stack, waits for readiness, and runs the Playwright E2E test suite inside Docker. Does not require `make up` first, and leaves the stack running afterward. |
| `make stop` | Stops the running Docker containers, preserving data volumes. |
| `make clean` | Stops containers and removes Docker volumes and networks for a clean slate. |

### Accessing the Application
After running `make up`:
- **Frontend:** `http://localhost:3000` (the frontend proxies `/api/` requests to the backend service)
- **Backend API:** `http://localhost:8000/api/jobs/`

---

## Architecture Overview
- **Backend (`backend/`):** Single Django project and application using Django REST Framework and PostgreSQL. `Job` and `JobStatus` are modeled as an append-only status log (`JobStatus.job` uses `ON DELETE CASCADE`); each appended status row has its own id, and a job's current status is its status row with the highest id. For this take-home the backend runs Django's `runserver`; a production deployment would use a real WSGI server such as Gunicorn with multiple workers. A container entrypoint runs migrations before starting the server.
- **Frontend (`frontend/`):** React + TypeScript application (styled with plain CSS), built with Vite and served as static files by nginx, which also reverse-proxies relative `/api/` requests to the backend service.
- **E2E Tests (`e2e/`):** Containerized Playwright test suite (under Compose `profiles: ["test"]`) verifying core user flows against the live stack.

### API Endpoints
- `GET /api/jobs/` — List **all** jobs, newest first, with their latest `current_status`.
- `GET /api/jobs/paginated/?limit=50&cursor=<last-job-id>` — Keyset-paginated version of the job list (`{results, next_cursor}`), implemented and ready for the frontend to switch to at scale; the frontend currently uses the list-all endpoint above as required.
- `POST /api/jobs/` — Create a new job and automatically record an initial `PENDING` status.
- `PATCH /api/jobs/<id>/` — Append a new `JobStatus` entry for the job.
- `DELETE /api/jobs/<id>/` — Delete a job and all associated `JobStatus` entries.
- `GET /api/jobs/<id>/history/` — Retrieve the full status history for a job, newest first.
- `GET /api/health/` — Backend readiness check (including database connectivity), used by Docker Compose healthchecks.

---

## Security Notes

This application is **unauthenticated by design**: the assignment does not require authentication, and it is built to run locally in Docker for evaluation with synthetic data. The security choices are sized to that scope:

- **Loopback only.** Docker Compose publishes the frontend and backend on `127.0.0.1` (`3000` and `8000`) and does not publish PostgreSQL's port at all, so the unauthenticated API is not exposed on your local network.
- **Dev-only default credentials.** So the stack runs out of the box with no manual `.env` file, `docker-compose.yml` supplies clearly labeled dev-only defaults for Django's `SECRET_KEY` and the PostgreSQL credentials. They are not real secrets and must be overridden (via the `DJANGO_SECRET_KEY`, `POSTGRES_DB`, `POSTGRES_USER`, and `POSTGRES_PASSWORD` environment variables) for any deployment beyond local evaluation.
- **JSON-only API, no CORS.** The frontend talks to the API same-origin through the nginx `/api/` proxy. The API accepts and returns JSON only and sends no CORS headers, which prevents a malicious website in your browser from writing to it cross-origin; there are no sessions or tokens to steal. Job names are rendered as text, never as HTML.
- **Safe defaults.** `DEBUG` is off by default, `ALLOWED_HOSTS` is an explicit list, error responses are generic JSON, request bodies are size-capped, and nginx sends basic security headers without version disclosure.

Deliberately out of scope for this take-home: authentication and user accounts, TLS/HSTS (the app is plain HTTP on localhost), rate limiting, strict CSP, and secrets management. A production deployment would add those alongside a production WSGI server (Gunicorn) instead of Django's `runserver`.

---

## Performance Considerations (Scaling to Millions of Jobs)

The assignment requires `GET /api/jobs/` to list all jobs, and the frontend uses that endpoint. Returning and rendering millions of jobs in one response would not scale — the payload alone would be hundreds of megabytes — so the design below separates what is implemented now from the path to millions of jobs.

### Implemented now
1. **Indexing matched to the access patterns.** Jobs are listed newest first by `id` (insertion order), which the `Job` primary key already indexes, and a specific job is a primary-key lookup. For a specific job's latest status and history, a composite covering index on `JobStatus(job, -id)` including `status_type` and `timestamp` makes both index-only scans in the right order. Latest status is defined by the highest `JobStatus.id` — each appended status row gets its own id — so timestamp ties or clock adjustments cannot change which status is current.
2. **No N+1 queries.** Each job's `current_status` is fetched with a correlated subquery (`Subquery`/`OuterRef`) in a single SQL round trip rather than a query per job. That is not free work: PostgreSQL still probes the status index once per job returned, so the cost scales with how many jobs a response contains — which is what pagination bounds.
3. **Pagination implemented and ready.** `GET /api/jobs/paginated/` implements keyset (cursor) pagination over the same ordering and query logic as the list-all endpoint: `limit` (default 50, max 100) plus a `cursor` naming the last job id of the previous page, fetching one extra row to detect the next page and running no `COUNT(*)` query. A page costs roughly `O(log N + page size)` — an index seek plus one page of rows — instead of offset pagination's scan-and-discard of every skipped row, and pages do not shift when new jobs are inserted between fetches.
4. **Fetch only what is needed in the frontend.** The list payload contains no nested history; a job's status history is fetched on demand when its history view is opened (and refreshed if open when that job's status changes), and create/update/delete update local state from the API response instead of refetching the whole list. Static assets are served by nginx with gzip and immutable cache headers for hashed files; mutable API responses are not HTTP-cached.

### Scaling path (documented, not implemented)
1. **Switch the frontend to the paginated endpoint** with an explicit "Load more" control, bounding each fetch and the initial payload regardless of table size. If many loaded rows must stay on screen, add list virtualization (e.g. TanStack Virtual) to bound DOM nodes — noting that virtualization bounds rendering, not the data held in client state, so the two techniques solve different problems.
2. **Denormalize `current_status` only when filtering/sorting by status is required.** Fetching a page of jobs with latest statuses already scales with page size; filtering on the derived status ("all `FAILED` jobs, newest first") is the operation that cannot use the ordering index and would evaluate the subquery across the table. At that point, maintain a `current_status` column on `Job`, updated in the same transaction as each status append, with an index such as `(current_status, -id)`, plus a backfill and reconciliation check. A materialized view is the wrong version of this idea for an interactive dashboard, since it serves stale statuses between refreshes.
3. **Paginate history** with the same keyset approach and existing index if a single job's history ever grows large; full history is returned now because per-job history is small in normal use.
4. **Add caching only with an invalidation story** — HTTP conditional requests/ETags or a shared backend cache (e.g. Redis) for read-heavy paths, once profiling shows database reads dominating. Caching is not a substitute for pagination and indexing, and no backend cache layer is included now.
5. **Decouple the tiers infrastructurally.** The services are already separate containers; at real scale each tier would scale and deploy independently: stateless backend replicas behind a load balancer running a production WSGI server (Gunicorn) instead of `runserver`, frontend static assets on a CDN, managed PostgreSQL with connection pooling (e.g. PgBouncer) and read replicas for read scaling, migrations as a dedicated one-shot deployment step rather than a container entrypoint, and background workers/queues if job execution itself ever moves into this system.

### Deliberately not done
Offset/page-number pagination, infinite scroll, a virtualization library, status filtering/search, a backend cache, and a materialized view are all excluded from this take-home: each is either the wrong tool here or unjustified complexity before the core requirements and `make test` gate are solid. Millions of jobs were not load-tested; the claims above describe the implemented design and its intended scaling path.

---

## Time Spent
- **Planning:** ~2.5 hours (Dec 19, 2026 — initial Gemini planning, Muse cross-check/performance/security audits, and final Gemini scope-trimming audit; see `docs/AI_USAGE_LOG.md`)
- **Implementation:** ~45 minutes (three staged checkpoints: backend + infrastructure, React + TypeScript frontend + nginx, and containerized Playwright E2E suite)
- **Manual Testing & Final Review:** ~30 minutes (full manual walkthrough of the UI, API, codebase, and tests after the agent's automated verification)
- **Total Time:** ~3.75 hours (3 hours 45 minutes)

---

## AI Usage & Prompt Engineering Writeup
I used AI tooling intentionally and directed it rather than passively accepting output, deliberately using multiple agents (**Gemini** and **Muse**) to cross-check each other's planning and catch blind spots or over-engineering. A full running record of prompts, refinements, and decisions is kept in [`docs/AI_USAGE_LOG.md`](docs/AI_USAGE_LOG.md); this section summarizes it.

### Planning & Multi-Agent Cross-Checking (Gemini & Muse)
1. **Initial Specification (Gemini):** Rather than handing a coding agent the raw assignment, I used Gemini to break the requirements into a clean monorepo layout (`backend/`, `frontend/`, `e2e/`), two specification/checklist docs (`docs/REQUIREMENTS_FEATURES.md` and `docs/REQUIREMENTS_DELIVERABLES.md`), and `AGENTS.md`, selecting **Job Status History View** as the single stretch goal.
2. **Requirements, Performance & Security Audits (Muse):** I brought Muse in to audit Gemini's planning docs before writing code. I flagged that AI-usage tracking and performance considerations were under-emphasized, and Muse caught additional blind spots: frontend-to-backend routing inside Docker (relative `/api/` proxy via nginx so Playwright works inside Docker), fresh-clone verification for `make test`, `JobStatus.id` ordering with a covering index, and local-evaluation security defaults (`DEBUG=False`, loopback-only ports, JSON-only API with no CORS). I pushed back where Muse over-reached—keeping `GET /api/jobs/` unpaginated as required (with a separate `/api/jobs/paginated/` endpoint ready for scale), keeping Django `runserver` for the take-home, and keeping the AI log lightweight.
3. **Final Scope-Trimming Audit (Gemini):** Before starting implementation, I ran one more Gemini session against the original assignment screenshots to verify both **completeness** (nothing required was missed) and **scope** (nothing was overcomplicated). That audit caught that the frontend had become under-specified relative to the prompt's React/TypeScript emphasis, and helped pare down fragile or unnecessary complexity: dropping client-side history caching/invalidation, dropping a variable-based nginx DNS resolver hack, dropping strict CSP/`add_header` gymnastics, making the `e2e` Compose profile mandatory, and explicitly specifying plain CSS, a `useJobs` hook, and per-row in-flight mutation states.

### Staged Implementation & Verification (Antigravity / Gemini)
Rather than generating the entire repository in one pass, I directed the coding agent through three explicit checkpoints with verification gates between each:
1. **Checkpoint 1 (Infrastructure & Django Backend):** Scaffolded `docker-compose.yml`, `Makefile`, `.dockerignore` files, `frontend/nginx.conf`, and the Django/DRF/PostgreSQL backend (`config` project + single `jobs` app). Generated the committed initial migration inside Docker so no host Python was required, and verified every API endpoint, covering index, and cascade delete against live PostgreSQL before approving Checkpoint 2.
2. **Checkpoint 2 (React + TypeScript Frontend & nginx):** Implemented the strict TypeScript frontend (`types/`, `api/jobsApi.ts`, `hooks/useJobs.ts`, modular components including `StatusHistoryModal`, and plain CSS) and generated `frontend/package-lock.json` inside a Node Docker container. Verified `tsc --noEmit && vite build`, nginx serving, `/api/` proxying, cache/gzip headers, and non-SPA `404`s for missing `/api/` and `/assets/` paths before approving Checkpoint 3.
3. **Checkpoint 3 (Playwright E2E & Final Audit):** Built the containerized Playwright E2E suite (`e2e/` with pinned `@playwright/test` matching `mcr.microsoft.com/playwright:v1.50.0-noble`), generated `e2e/package-lock.json` inside Docker, and verified cold-start `make clean && make test`, repeat `make test`, `make stop`, `make up`, and a fresh-clone `make test`.
4. **Final Edge-Case Audit & Manual Verification:** Before submitting, I had the agent run a deeper edge-case audit (verifying 1-query SQL counts via `CaptureQueriesContext`, same-status `PATCH` appends, 64 KB body caps, and absence of CORS headers — which also caught a minor single-frame stale flash in `StatusHistoryModal` and a shifting button label in `JobRow`). After the agent finished and its automated checks passed, I also manually went through the entire application, codebase, documentation, and test flows myself to verify everything end-to-end.

Minor snags caught and resolved along the way: Docker Desktop was initially stopped on the host during Checkpoint 1, a single `postgres:16-alpine` image layer stalled on first pull and succeeded on retry, an unquoted `?limit=2` query string in a zsh smoke-test command triggered globbing before quoting the URL, and the final review caught and fixed the `StatusHistoryModal` stale-frame flash and `JobRow` pending button label shift.
