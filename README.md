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
- **Frontend (`frontend/`):** React + TypeScript application, built with Vite and served as static files by nginx, which also reverse-proxies relative `/api/` requests to the backend service.
- **E2E Tests (`e2e/`):** Containerized Playwright test suite verifying core user flows against the live stack.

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
- **JSON-only API, no CORS.** The frontend talks to the API same-origin through the nginx `/api/` proxy. The API accepts and returns JSON only and sends no CORS headers, which is what prevents a malicious website in your browser from writing to it cross-origin; there are no sessions or tokens to steal. Job names are rendered as text, never as HTML.
- **Safe defaults.** `DEBUG` is off by default, `ALLOWED_HOSTS` is an explicit list, error responses are generic JSON, request bodies are size-capped, nginx sends security headers and a Content-Security-Policy, and the backend/frontend containers run as non-root users.

Deliberately out of scope for this take-home: authentication and user accounts, TLS/HSTS (the app is plain HTTP on localhost), rate limiting, and secrets management. A production deployment would add those — authentication and authorization in front of the API, TLS termination, throttling at the edge, real secrets injected by the platform, and a production WSGI server (Gunicorn) instead of Django's `runserver`, as noted above.

---

## Performance Considerations (Scaling to Millions of Jobs)
*(To be finalized against the finished implementation; the structure and decisions below are settled.)*

The assignment requires `GET /api/jobs/` to list all jobs, and the frontend uses that endpoint. Returning and rendering millions of jobs in one response would not scale — the payload alone would be hundreds of megabytes — so the design below separates what is implemented now from the path to millions of jobs.

### Implemented now
1. **Indexing matched to the access patterns.** Jobs are listed newest first by `id` (insertion order), which the `Job` primary key already indexes, and a specific job is a primary-key lookup. For a specific job's latest status and history, a composite covering index on `JobStatus(job, -id)` including `status_type` and `timestamp` makes both index-only scans in the right order. Latest status is defined by the highest `JobStatus.id` — each appended status row gets its own id — so timestamp ties or clock adjustments cannot change which status is current.
2. **No N+1 queries.** Each job's `current_status` is fetched with a correlated subquery (`Subquery`/`OuterRef`) in a single SQL round trip rather than a query per job. That is not free work: PostgreSQL still probes the status index once per job returned, so the cost scales with how many jobs a response contains — which is what pagination bounds.
3. **Pagination implemented and ready.** `GET /api/jobs/paginated/` implements keyset (cursor) pagination over the same ordering and query logic as the list-all endpoint: `limit` (default 50, max 100) plus a `cursor` naming the last job id of the previous page, fetching one extra row to detect the next page and running no `COUNT(*)` query. A page costs roughly `O(log N + page size)` — an index seek plus one page of rows — instead of offset pagination's scan-and-discard of every skipped row, and pages do not shift when new jobs are inserted between fetches.
4. **Fetch only what is needed in the frontend.** The list payload contains no nested history; a job's status history is fetched on demand when its history view is opened (and refreshed after that job's status changes), and create/update/delete update local state from the API response instead of refetching the whole list. Static assets are served by nginx with gzip and immutable cache headers for hashed files; mutable API responses are not HTTP-cached.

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
- **Planning:** ~2 hours (Dec 19, 2026 — Gemini planning plus the Merlin requirements-audit, performance/serving, and security sessions; see `docs/AI_USAGE_LOG.md`)
- **Implementation, Testing, Documentation:** *[TBD]*
- **Total Time:** *[TBD — planning (~2 hours) plus the above]*

---

## AI Usage & Prompt Engineering Writeup
I used AI tooling intentionally, and I directed it rather than just accepting its output. A running, lightly structured record is kept in [`docs/AI_USAGE_LOG.md`](docs/AI_USAGE_LOG.md) and updated as the work happens; this section summarizes it. The log captures not only what the agents produced, but also my input: how I scoped the work, the prompts I gave, what I questioned or corrected, and the decisions I made. I also deliberately used multiple agents to check each other's planning and output.

### Phase 1: Planning & Specification (Gemini)
Before writing application code, I used Gemini to break down the assignment into structured, verifiable engineering artifacts:
1. **Repository & Workflow Planning:** Established a clean monorepo layout (`backend/`, `frontend/`, `e2e/`, root `docker-compose.yml`, and `Makefile`) designed around the strict clean-environment `make test` evaluation gate.
2. **Two-Document Requirements Strategy:** Rather than giving a coding agent the raw assignment, I created two explicit specification documents:
   - `docs/REQUIREMENTS_FEATURES.md` — Functional requirements, API contracts, data model constraints, and the selected stretch goal (**Job Status History View**).
   - `docs/REQUIREMENTS_DELIVERABLES.md` — A "Definition of Done" checklist covering deliverables, clean-environment Docker verification, evaluation criteria, and documentation quality.
3. **Agent Guidance (`AGENTS.md`):** Created an `AGENTS.md` file instructing coding agents to treat both requirements documents as the source of truth and to avoid host-side dependencies.

### Phase 2: Cross-checking the plan (Merlin, Dec 19, 2026)
I reviewed the planning docs myself and thought they basically satisfied the assignment, but I found a few things less than satisfactory and wanted another agent to check Gemini's planning work before any code was written. I scoped this session in steps: first I sent Merlin the assignment and repo path and told it to just process the information; then I asked it to parse the assignment and read everything in the repo thoroughly; then I asked it to audit the requirements docs against the real assignment extremely thoroughly and look for blind spots.

Two things I specifically called out as needing more emphasis were: (1) AI-usage documentation should be updated as I go and should capture my own input — my scoping of the project and the agents, my prompts, and my refinements of their outputs, including that audit prompt itself — not only what the agents do; and (2) performance considerations needed more emphasis.

The audit agreed the docs basically covered the assignment, but confirmed the AI-usage tracking was too much of an end-of-project afterthought and found other blind spots: the clean-environment check did not explicitly require testing a fresh clone of the pushed commit, frontend-to-backend routing inside Docker was not decided (a hard-coded `localhost` API URL would break inside the Playwright container), and several contract details were ambiguous (PATCH semantics, history endpoint ordering, and exactly what `make test`/`make up`/`make stop` should do).

How I used that output: I pushed back on making AI-usage tracking overly formal — I wanted it emphasized and slightly structured, not a heavyweight process, which is why the log is a simple running record. I scoped the immediate edits to the AI-usage emphasis plus the clean-environment and contract blind spots, and said not to make huge edits since the docs were largely correct. I deferred the performance-considerations changes to a dedicated later session rather than mixing them into this pass. Merlin then made those scoped planning-doc updates and created the AI usage log; no application code was written in this session.

### Phase 3: Performance and serving/migration planning (Merlin, Dec 19, 2026)
Performance was the second thing I had flagged as under-emphasized in Gemini's planning, so I ran a dedicated session on it and folded serving/migration architecture into the same session, as I had scoped earlier. I directed Merlin to audit the existing performance planning extremely thoroughly before editing anything — what to implement now versus document versus explicitly not do, latest-status query strategy and indexing, pagination against the assignment's "list all jobs" requirement, frontend fetching/rendering, and what serves the frontend and backend in Docker, including migrations and healthchecks. I specifically said I was suspicious of oversimplified claims like cursor pagination being simply O(1) or a single SQL query making latest-status retrieval free, and told it to challenge assumptions and not overengineer.

The audit confirmed those suspicions (keyset pagination is an index seek plus one page, not O(1); a single query still probes the index once per job returned) and found the serving layer essentially unspecified. My refinements of its recommendations: I kept `GET /api/jobs/` returning all jobs exactly as required, with pagination implemented as a separate endpoint ready to switch the frontend to, rather than paginating the required endpoint; I accepted ordering by id once I confirmed it is each appended `JobStatus` row's own id, not the job's unchanging id; I chose Django's `runserver` as sufficient for a take-home, with the README stating production would use Gunicorn; I asked for frontend fetch-only-what-you-need/caching behavior and infrastructural decoupling to be covered as scaling notes; I deprioritized status-filtering design and heavy performance verification; and I delegated the frontend-server choice, which landed on nginx serving the built app. Merlin then made the scoped planning-doc updates; no application code was written in this session. Details are in `docs/AI_USAGE_LOG.md`.

### Phase 4: Security planning (Merlin, Dec 19, 2026)
Security was the second dedicated planning session I scoped before declaring planning done, alongside the performance session. I directed Merlin to audit the planning from a security perspective with a threat model appropriate for a take-home app running locally in Docker — explicitly no enterprise security complexity that would put the core requirements or the `make test` gate at risk, but also no obvious unsafe defaults left unspecified. The audit covered Django/DRF authentication, permissions, CSRF, and CORS against the relative `/api/` proxy architecture; `ALLOWED_HOSTS`, `DEBUG`, `SECRET_KEY`, and credential defaults; validation, XSS, SQL injection, error leakage, body size, and rate limiting; Docker/Compose port binding, container users, secrets in build contexts, ignore files, and pinning; and frontend security headers — sorted into what belongs in the plan now versus nice-to-have versus explicitly out of scope. As with the earlier sessions, I required the audit first and no file edits until I approved the direction.

This session ran in two passes, which I directed: the first audit found that the performance session's edits had not landed in the repo yet, so the serving layer was still undecided; after those edits were in, I had Merlin re-read everything and re-audit against the settled nginx/`runserver`/JSON-only architecture, then summarize. The re-audit found the performance edits had incidentally fixed several items (JSON-only API with no admin or browsable renderer, production frontend build instead of a dev server, per-directory `.dockerignore` files, bounded pagination), but the core security decisions were still unspecified: the API's unauthenticated-by-design stance and JSON-only *parser* (the actual CSRF defense), `DEBUG`/`ALLOWED_HOSTS`/secret defaults, loopback-only port publishing with PostgreSQL unpublished, labeled dev-only credentials, serializer field exposure, XSS-safe rendering, and nginx security headers. I reviewed the summary and approved the recommendations as scoped to the assignment — including explicitly *not* adding authentication, TLS, rate limiting, or vulnerability scanners in `make test` — and Merlin made the planning-doc updates and added the Security Notes section above; no application code was written in this session. Details are in `docs/AI_USAGE_LOG.md`.

### Phase 5: Implementation & Testing
- *[TBD — document key prompts used during implementation, refinements made, and any bugs/mistakes the AI made and how they were diagnosed and fixed, based on `docs/AI_USAGE_LOG.md`.]*