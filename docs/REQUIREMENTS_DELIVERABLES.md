# Deliverables, Verification & Evaluation Checklist

**Purpose:** This document is the **Definition of Done** and audit checklist for the Job Management Dashboard. An AI agent or human reviewer must verify every item below before declaring the project complete.

---

## 1. Repository Deliverables Check
Verify that all required files exist at the expected paths in the Git repository:

- [ ] `backend/` — Complete Django project and single application source code.
- [ ] `backend/Dockerfile` — Builds and runs the Django backend service, plus a backend entrypoint script that waits for PostgreSQL, runs committed migrations, and `exec`s the server.
- [ ] `frontend/` — Complete React + TypeScript application source code.
- [ ] `frontend/Dockerfile` — Multi-stage: builds the React app, then serves the static output with nginx.
- [ ] `frontend/nginx.conf` — Serves the SPA on port `3000`, reverse-proxies `/api/` to the backend (preserving the `Host` header), scopes the SPA fallback outside `/api/`, sets static-asset cache/gzip headers and the security headers/CSP from `docs/REQUIREMENTS_FEATURES.md` Section 2.1 (present on the SPA, static assets, and proxied API responses despite nginx `add_header` inheritance), and resolves the backend via Docker's embedded DNS so backend recreation does not strand the proxy on a stale IP.
- [ ] `e2e/` — Playwright E2E test suite and `e2e/Dockerfile` (so tests run completely inside Docker).
- [ ] `docker-compose.yml` — Orchestrates PostgreSQL, Django backend, React frontend, and Playwright test runner.
- [ ] `Makefile` — Located at the repository root with all five required targets.
- [ ] `README.md` — Located at the repository root with all required sections.
- [ ] `.gitignore` — Excludes `node_modules/`, `__pycache__/`, `.venv/`, `.env`, `.env.*`, `dist/`, `build/`, `playwright-report/`, `test-results/`, and OS artifacts.
- [ ] `.dockerignore` files — One per build context (`backend/`, `frontend/`, `e2e/`; a root `.dockerignore` does nothing when contexts are subdirectories). Keep Docker build contexts clean and repeatable (no `node_modules`, `__pycache__`, test artifacts, `.git`, or local env files such as `.env*` copied into images). No secrets are baked into images; configuration arrives via environment variables at runtime. Dependency manifests/lockfiles are copied before source in Dockerfiles so dependency layers cache across code changes.
- [ ] `docs/AI_USAGE_LOG.md` — Running log of AI use, updated as the work happens (see Section 5). The README AI usage section is written from this log at the end.

---

## 2. Makefile Targets Verification
Every target below must exist in the root `Makefile` and execute cleanly without host-side language/runtime dependencies:

- [ ] `make build` — Builds all required Docker images via `docker compose build`, including the E2E test runner image (if the E2E service is behind a Compose profile, the Makefile must include that profile explicitly).
- [ ] `make up` — Starts the entire application stack (PostgreSQL, Django backend, React frontend) detached via `docker compose up -d`, runs migrations automatically, and prints the frontend (`http://localhost:3000`) and API (`http://localhost:8000/api/jobs/`) URLs.
- [ ] `make test` — Self-contained: builds images if needed, starts the stack, waits for readiness, runs the Playwright E2E tests inside Docker, and exits with the test runner's exit code (`0` on pass, non-zero on failure). It must not assume `make up` or `make build` was run first.
- [ ] `make stop` — Stops the running containers via `docker compose stop`, preserving volumes/data.
- [ ] `make clean` — Stops containers and removes Docker volumes, networks, and orphaned containers (`docker compose down -v --remove-orphans`) for a completely clean slate.

---

## 3. Clean-Environment Gate (CRITICAL)
> **Evaluator Rule:** Evaluators clone the repo on a modern Linux or macOS machine that **only** has `make`, `docker`, `docker compose v2`, `bash`, and internet access to DockerHub. They enter the top-level directory and run `make test`. **If this fails, evaluation stops immediately.**

Verify every single condition below:
- [ ] **Zero Host Dependencies:** Neither `Makefile` nor any script invokes host-installed `python`, `pip`, `node`, `npm`, `npx`, or `playwright`. Everything runs inside Docker containers.
- [ ] **Cold-Start `make test`:** Running `make clean && make test` from a fresh state:
  1. Builds images if not already built.
  2. Starts PostgreSQL and waits until it is healthy.
  3. Runs Django migrations automatically.
  4. Starts the backend and frontend and waits until both are reachable.
  5. Runs the Playwright E2E suite inside Docker.
  6. Leaves the stack running (so repeat runs are fast and the app can be opened afterward; `make stop`/`make clean` handle teardown) and returns the exact exit code of the Playwright test container.
- [ ] **Repeatability:** Running `make test` twice in a row passes both times without port conflicts or stale-data failures.
- [ ] **No Missing `.env` Requirement:** The app runs out of the box with sensible defaults in `docker-compose.yml` (no manual `.env` creation required before `make test`). The default `SECRET_KEY` and database credentials are clearly labeled dev-only values for local evaluation, supplied via the same interpolation variables to the `db` and `backend` services, and overridable via environment variables.
- [ ] **Loopback-only port publishing:** Compose publishes the frontend and backend on loopback only (`127.0.0.1:3000:3000`, `127.0.0.1:8000:8000`) and does not publish PostgreSQL's port to the host at all, so the unauthenticated API is not exposed on the evaluator's network — including after `make test` leaves the stack running.
- [ ] **Cross-Platform Compatibility:** Shell commands in `Makefile` and container entrypoints use POSIX/standard `bash` syntax compatible with both Linux and macOS (and use LF line endings, not CRLF). Makefile recipes use real tabs; entrypoint scripts are executable or invoked via `sh`; any tools used by healthchecks/entrypoints (e.g. `curl`, `wget`, `pg_isready`) actually exist in their images.
- [ ] **Readiness via healthchecks:** PostgreSQL, backend (`GET /api/health/` readiness, including a database check), and frontend (nginx itself, e.g. a `/healthz` location — not proxied through to the backend) readiness are checked with Docker Compose healthchecks / `depends_on: condition: service_healthy`, not arbitrary sleeps. Healthcheck intervals are short enough not to add dead time to cold-start `make test` (e.g. `interval: 5s`, `timeout: 2s`, with a `start_period`), and each healthcheck uses a tool that exists in its image (`pg_isready` for PostgreSQL, busybox `wget` for nginx-alpine, a `python -c` check for the backend image). The frontend calls the API via a relative `/api/` path proxied by nginx to the backend service, so the same build works on the host and inside the Playwright container, including after the backend container is recreated (embedded-DNS resolution in `nginx.conf`).
- [ ] **Pinned, reproducible builds:** Base image versions, Python/Node/PostgreSQL versions, and dependencies are pinned, with lockfiles committed (`package-lock.json` with `npm ci`, pinned Python requirements). The Playwright Docker image version matches the `@playwright/test` package version. Base images support both Apple Silicon and x86. Build-time downloads are limited to standard registries (DockerHub, PyPI, npm).
- [ ] **Fresh-clone verification:** Before submission, commit and push everything, clone the pushed repository into a new directory, and run `make test` from that fresh clone. A pass in the working tree is not enough, since it can hide untracked files the evaluator will never receive.

---

## 4. Evaluation Criteria Audit

### 4.1 Correctness
- [ ] All core backend requirements in `docs/REQUIREMENTS_FEATURES.md` are implemented and verified.
- [ ] All core frontend requirements in `docs/REQUIREMENTS_FEATURES.md` are implemented and verified.
- [ ] Confirmed stretch goal (**Job Status History View**) is implemented and verified end-to-end, after the core requirements and `make test` gate are solid. Other stretch goals are intentionally deferred unless time remains after that.
- [ ] Deleting a `Job` deletes all associated `JobStatus` rows in PostgreSQL.
- [ ] Updating a job status appends a new `JobStatus` row rather than mutating an existing row.
- [ ] **Notify-before-dropping checkpoints honored:** Frontend history caching with invalidation and the covering index `INCLUDE` columns are both implemented as specified — or, only if substantial difficulty was encountered, the developer was notified with the difficulty and tradeoff and explicitly approved dropping/simplifying, with the requirements docs, README, and AI usage log updated to match. Neither was dropped silently or for minor inconvenience.

### 4.2 Code Quality
- [ ] **Readability:** Clear naming, consistent formatting, concise functions, and helpful comments only where intent isn't obvious.
- [ ] **Maintainability:** Logical separation of concerns (models, serializers, views, URLs on backend; API client, types, components on frontend).
- [ ] **Modularity:** Reusable React components (e.g., `JobForm`, `JobList`, `JobRow`, `StatusHistoryModal/Drawer`) and clean backend modules.
- [ ] **Error Handling:** Graceful handling of invalid input, 404s, network errors, and backend failures with clear UI feedback.
- [ ] **Type Safety:** TypeScript compiles cleanly (`tsc --noEmit`) with strict mode enabled and no unsafe `any` usage.

### 4.3 Testing
- [ ] Playwright E2E tests cover creating a job (verifying `PENDING`), updating its status (verifying change), viewing status history, and deleting a job.
- [ ] Tests are deterministic, free of flaky sleeps, and pass reliably in Docker via `make test`.

### 4.4 Setup & Deployment
- [ ] `make up` brings up a usable app at `http://localhost:3000`, with the API at `http://localhost:8000/api/jobs/`.
- [ ] `make stop` and `make clean` work cleanly without errors.

### 4.5 Attention to Detail
- [ ] No leftover debug `console.log` / `print` statements, unused boilerplate files, or dead code.
- [ ] No real secrets, `.env` files, `node_modules`, `__pycache__`, or build artifacts committed to Git. The only credential-like values in the repo are the clearly labeled dev-only defaults in `docker-compose.yml`; in particular, no `django-insecure-` key from `startproject` survives anywhere.
- [ ] Clean, meaningful Git commit history.

### 4.6 Security
Verify the Section 2.4 requirements in `docs/REQUIREMENTS_FEATURES.md` against the running stack (final-audit checks, not additions to the Playwright gate):
- [ ] `DEBUG` is off by default, `ALLOWED_HOSTS` is the explicit list (not `*`), and error responses are generic JSON with no stack traces or exception text.
- [ ] No authentication surface exists: no admin route (`GET /admin/` returns `404`), no login/session endpoints, and the API works with no credentials or cookies.
- [ ] Cross-origin writes are blocked: a CORS preflight to `/api/jobs/` returns no `Access-Control-Allow-Origin` header, and a `POST` with `Content-Type: text/plain` or form encoding returns `415` (JSON-only parser).
- [ ] Oversized request bodies (over the ~64 KB cap) are rejected; only the contracted routes/methods respond (e.g. `GET /api/jobs/<id>/` and `PUT /api/jobs/<id>/` return `404`/`405`).
- [ ] A job created with an HTML/script payload as its name (e.g. `<img src=x onerror=...>`) renders as inert literal text in the UI — no script execution, no injected elements.
- [ ] `docker compose ps` shows frontend/backend published on `127.0.0.1` only and no published PostgreSQL port; backend and frontend containers run as non-root users; no service uses `privileged`, host networking, or a `docker.sock` mount.
- [ ] nginx responses (SPA, static assets, and proxied API) carry the security headers/CSP and do not disclose the nginx version; `GET /api/health/` returns only `{"status": "ok"}`.

---

## 5. README.md & AI Usage Documentation Audit
Verify that `README.md` is complete, accurate, and contains all required sections:

- [ ] **Project Overview:** Concise summary of the application and implemented stretch goal (Job Status History View).
- [ ] **Prerequisites:** Explicitly notes that only `make`, `docker`, `docker compose v2`, and `bash` are required on the host, plus internet access to pull images/packages during the Docker build.
- [ ] **Setup, Build, Run, and Test Instructions:** Clear documentation for `make build`, `make up`, `make test`, `make stop`, and `make clean`, plus the URLs to access the frontend and API.
- [ ] **Architecture & API Summary:** Brief overview of the stack, data model (`Job` + append-only `JobStatus`), and REST endpoints.
- [ ] **Security Notes:** States plainly that the app is unauthenticated by design for local evaluation, binds host ports on loopback only, ships clearly labeled dev-only default credentials with the environment variables to override them, and names what a production deployment would add (authentication, TLS, edge rate limiting, real secrets management) versus what was deliberately left out and why. Claims must match the shipped configuration.
- [ ] **Performance Considerations:** Clear, thoughtful explanation of how to efficiently fetch and display **millions of jobs**, structured as what is implemented (covering index, N+1-free latest-status query, list-all endpoint plus the implemented keyset-paginated endpoint ready to switch the frontend to, on-demand history fetching, local-state updates without refetching, nginx static serving), what the scaling path is (frontend switch to pagination + Load more, virtualization bounds, denormalized `current_status` triggered by status filtering/sorting, history pagination, caching with invalidation, infrastructural decoupling of tiers, production WSGI server instead of `runserver`), and what was deliberately not done. Every claim must match the shipped code: no `O(1)` pagination claim, no implied filtering/virtualization/caching that does not exist, no claim that millions of jobs were tested. The paginated endpoint's contract (limit bounds, cursor, envelope, `400`s) and the `JobStatus` index must be verified against the implementation/migrations.
- [ ] **Time Spent:** Explicitly states the total amount of time spent on the assignment, based on time tracked in `docs/AI_USAGE_LOG.md` as the work went, not reconstructed from memory at the end.
- [ ] **AI Usage & Prompt Engineering Writeup:** Written from `docs/AI_USAGE_LOG.md`, which is updated continuously during the project. The writeup is not complete if the log has gaps or TBDs.
  - Documents every AI tool/agent used (e.g., Gemini, Merlin, Antigravity) and what each was used for, including using multiple agents to check each other's planning and output.
  - Documents the actual prompts and planning workflow, with key prompts quoted or excerpted.
  - Shows the developer's own input throughout: how the work was scoped, prompt refinements and thought process, and what was accepted, corrected, or rejected and why.
  - Includes honest discussion of **anything the AI got wrong or that was less than satisfactory, how it was caught, and how it was fixed**.