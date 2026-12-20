# Deliverables, Verification & Evaluation Checklist

**Purpose:** This document is the **Definition of Done** and audit checklist for the Job Management Dashboard. An AI agent or human reviewer must verify every item below before declaring the project complete.

---

## 1. Repository Deliverables Check
Verify that all required files exist at the expected paths in the Git repository:

- [ ] `backend/` — Complete Django project and single application source code.
- [ ] `backend/Dockerfile` — Builds and runs the Django backend service, plus a backend entrypoint script that waits for PostgreSQL, runs committed migrations, and `exec`s the server.
- [ ] `frontend/` — Complete React + TypeScript application source code (using plain CSS) with committed `package-lock.json`.
- [ ] `frontend/Dockerfile` — Multi-stage: builds the React app, then serves the static output with `nginxinc/nginx-unprivileged`.
- [ ] `frontend/nginx.conf` — Serves the SPA on port `3000`, reverse-proxies `/api/` using a plain `proxy_pass http://backend:8000;` (preserving the `Host` header), scopes the SPA fallback outside `/api/`, sets static-asset cache/gzip headers, `server_tokens off`, `client_max_body_size 64k`, and basic security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`).
- [ ] `e2e/` — Playwright E2E test suite, `e2e/Dockerfile`, and committed `package-lock.json` (so tests run completely inside Docker).
- [ ] `docker-compose.yml` — Orchestrates PostgreSQL, Django backend, React frontend, and the Playwright test runner under `profiles: ["test"]`.
- [ ] `Makefile` — Located at the repository root with all five required targets.
- [ ] `README.md` — Located at the repository root with all required sections.
- [ ] `.gitignore` — Excludes `node_modules/`, `__pycache__/`, `.venv/`, `.env`, `.env.*`, `dist/`, `build/`, `playwright-report/`, `test-results/`, and OS artifacts.
- [ ] `.dockerignore` files — One per build context (`backend/`, `frontend/`, `e2e/`). Keep Docker build contexts clean and repeatable (no `node_modules`, `__pycache__`, test artifacts, `.git`, or `.env*` copied into images). Dependency manifests/lockfiles are copied before source in Dockerfiles so dependency layers cache across code changes.
- [ ] `docs/AI_USAGE_LOG.md` — Running log of AI use, updated as the work happens (see Section 5). The README AI usage section is written from this log at the end.

---

## 2. Makefile Targets Verification
Every target below must exist in the root `Makefile` and execute cleanly without host-side language/runtime dependencies:

- [ ] `make build` — Builds all required Docker images including the E2E runner via `docker compose --profile test build`.
- [ ] `make up` — Starts the application stack (PostgreSQL, Django backend, React frontend — not the E2E container) detached via `docker compose up -d`, runs migrations automatically, and prints the frontend (`http://localhost:3000`) and API (`http://localhost:8000/api/jobs/`) URLs.
- [ ] `make test` — Self-contained: builds images if needed, starts the stack, waits for readiness, runs the Playwright E2E tests via `docker compose --profile test run --rm e2e`, and exits with the test runner's exit code (`0` on pass, non-zero on failure). It must not assume `make up` or `make build` was run first.
- [ ] `make stop` — Stops the running containers via `docker compose stop`, preserving volumes/data.
- [ ] `make clean` — Stops containers and removes Docker volumes, networks, and orphaned containers (`docker compose --profile test down -v --remove-orphans`) for a completely clean slate.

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
  5. Runs the Playwright E2E suite inside Docker via `docker compose --profile test run --rm e2e`.
  6. Leaves the stack running (so repeat runs are fast and the app can be opened afterward; `make stop`/`make clean` handle teardown) and returns the exact exit code of the Playwright test container.
- [ ] **Repeatability:** Running `make test` twice in a row passes both times without port conflicts or stale-data failures.
- [ ] **No Missing `.env` Requirement:** The app runs out of the box with sensible, clearly labeled dev-only defaults in `docker-compose.yml` (no manual `.env` creation required before `make test`), supplied via the same interpolation variables to `db` and `backend` and overridable via environment variables.
- [ ] **Loopback-only port publishing:** Compose publishes the frontend and backend on loopback only (`127.0.0.1:3000:3000`, `127.0.0.1:8000:8000`) and does not publish PostgreSQL's port to the host at all.
- [ ] **Cross-Platform Compatibility:** Shell commands in `Makefile` and container entrypoints use POSIX/standard `bash` syntax compatible with both Linux and macOS (and use LF line endings, not CRLF). Makefile recipes use real tabs; entrypoint scripts are executable or invoked via `sh`; any tools used by healthchecks/entrypoints actually exist in their images.
- [ ] **Readiness via healthchecks:** PostgreSQL, backend (`GET /api/health/` readiness, including a database check), and frontend (nginx itself, e.g. `/healthz`) readiness are checked with Docker Compose healthchecks / `depends_on: condition: service_healthy`, not arbitrary sleeps.
- [ ] **Pinned, reproducible builds:** Base image versions, Python/Node/PostgreSQL versions, and dependencies are pinned, with lockfiles committed (`package-lock.json` with `npm ci`, pinned Python requirements). The Playwright Docker image version matches the `@playwright/test` package version. Base images support both Apple Silicon and x86.
- [ ] **Fresh-clone verification:** Before submission, commit and push everything, clone the pushed repository into a new directory, and run `make test` from that fresh clone.

---

## 4. Evaluation Criteria Audit

### 4.1 Correctness
- [ ] All core backend requirements in `docs/REQUIREMENTS_FEATURES.md` are implemented and verified.
- [ ] All core frontend requirements in `docs/REQUIREMENTS_FEATURES.md` are implemented and verified.
- [ ] Confirmed stretch goal (**Job Status History View**) is implemented and verified end-to-end, after the core requirements and `make test` gate are solid.
- [ ] Deleting a `Job` deletes all associated `JobStatus` rows in PostgreSQL.
- [ ] Updating a job status appends a new `JobStatus` row rather than mutating an existing row.

### 4.2 Code Quality
- [ ] **Readability:** Clear naming, consistent formatting, concise functions, and helpful comments only where intent isn't obvious.
- [ ] **Maintainability:** Logical separation of concerns (models, serializers, views, URLs on backend; API client, types, `useJobs` hook, components, plain CSS on frontend).
- [ ] **Modularity:** Reusable React components (`JobForm`, `JobList`, `JobRow`, `StatusHistoryModal/Drawer`) with per-row in-flight mutation states and locale-formatted timestamps.
- [ ] **Error Handling:** Graceful handling of invalid input, 404s, network errors, and backend failures with clear UI feedback.
- [ ] **Type Safety:** TypeScript compiles cleanly (`tsc --noEmit`) with strict mode enabled and no unsafe `any` usage.

### 4.3 Testing
- [ ] Playwright E2E tests cover creating a job (verifying `PENDING`), updating its status (verifying change and persistence), viewing status history, deleting a job, client-side validation, and a quick API check on `GET /api/jobs/paginated/`.
- [ ] Tests are deterministic, free of flaky sleeps, and pass reliably in Docker via `make test`.

### 4.4 Setup & Deployment
- [ ] `make up` brings up a usable app at `http://localhost:3000`, with the API at `http://localhost:8000/api/jobs/`.
- [ ] `make stop` and `make clean` work cleanly without errors.

### 4.5 Attention to Detail
- [ ] No leftover debug `console.log` / `print` statements, unused boilerplate files, or dead code.
- [ ] No real secrets, `.env` files, `node_modules`, `__pycache__`, or build artifacts committed to Git. No `django-insecure-` key from `startproject` survives anywhere.
- [ ] Clean, meaningful Git commit history.

### 4.6 Security (Quick Final-Audit Checks)
- [ ] `DEBUG` is off by default, `ALLOWED_HOSTS` is the explicit list (not `*`), and `GET /admin/` returns `404`.
- [ ] `docker compose ps` shows frontend/backend published on `127.0.0.1` only and no published PostgreSQL port.
- [ ] A job created with an HTML/script payload as its name (e.g. `<img src=x onerror=...>`) renders as inert literal text in the UI.
- [ ] `GET /api/health/` returns only `{"status": "ok"}`.

---

## 5. README.md & AI Usage Documentation Audit
Verify that `README.md` is complete, accurate, and contains all required sections:

- [ ] **Project Overview:** Concise summary of the application and implemented stretch goal (Job Status History View).
- [ ] **Prerequisites:** Explicitly notes that only `make`, `docker`, `docker compose v2`, and `bash` are required on the host, plus internet access to pull images/packages during the Docker build.
- [ ] **Setup, Build, Run, and Test Instructions:** Clear documentation for `make build`, `make up`, `make test`, `make stop`, and `make clean`, plus the URLs to access the frontend and API.
- [ ] **Architecture & API Summary:** Brief overview of the stack, data model (`Job` + append-only `JobStatus`), and REST endpoints.
- [ ] **Security Notes:** States plainly that the app is unauthenticated by design for local evaluation, binds host ports on loopback only, ships clearly labeled dev-only default credentials with the environment variables to override them, and names what a production deployment would add versus what was deliberately left out.
- [ ] **Performance Considerations:** Clear, thoughtful explanation of how to efficiently fetch and display **millions of jobs**, structured as what is implemented, what the scaling path is, and what was deliberately not done. Every claim must match the shipped code.
- [ ] **Time Spent:** Explicitly states the total amount of time spent on the assignment, based on time tracked in `docs/AI_USAGE_LOG.md` as the work went.
- [ ] **AI Usage & Prompt Engineering Writeup:** Concise summary written from `docs/AI_USAGE_LOG.md` (with the full detailed log in `docs/AI_USAGE_LOG.md`), covering the AI tools used (Gemini, Muse, etc.), key prompts/refinements, multi-agent cross-checking, and honest discussion of what AI got wrong or overcomplicated and how it was fixed.
