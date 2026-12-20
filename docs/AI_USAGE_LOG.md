# AI Usage Log

This is a running, lightly structured log of how AI tools were used on this project. It is updated as the work happens, not reconstructed at the end. The README's AI usage section will be written from this log at the end.

The point is not just what the agents produced. It should also capture my input: how I scoped the work, the prompts I gave, what I questioned or corrected, what I accepted or rejected, and the decisions I made. I am deliberately using multiple agents to check each other's planning and output, and those cross-checks should be recorded too. When an AI got something wrong, left a blind spot, or produced something I found less than satisfactory, note how it was caught and fixed. Keep entries short and honest; quote or excerpt key prompts where useful, and label summaries as summaries rather than presenting them as verbatim prompts.

For each session, roughly note:

- Date, tool/agent, and phase of work
- What I asked for and how I scoped it
- What the AI produced or recommended
- What I refined, corrected, accepted, or rejected, and why
- Files changed, verification done, and time spent

---

## Planning and specification — Gemini (Dec 19, 2026)

Before writing application code, I used Gemini to break the assignment down into structured planning artifacts rather than handing a coding agent the raw assignment. That produced the monorepo layout (`backend/`, `frontend/`, `e2e/`), the two requirements documents (`REQUIREMENTS_FEATURES.md` and `REQUIREMENTS_DELIVERABLES.md`), `AGENTS.md`, and a draft README. I selected the Job Status History View as the one stretch goal to pursue.

Note: the exact Gemini prompts from this phase were not captured verbatim in this log. Add excerpts here if they are still available; otherwise this entry stands as a summary.

## Requirements audit and planning-doc updates — Muse (Dec 19, 2026, evening)

I brought Muse in during the planning stage, before any implementation, specifically to have a second agent check the planning work Gemini had produced. I scoped the session deliberately in steps:

1. First, I sent the assignment screenshots and the repo path and told Muse to just process the information; I would follow up on what I wanted. Muse summarized the assignment and noted the `make test` gate, Docker constraints, and AI-disclosure requirement without touching the repo.
2. Then I asked Muse to really parse the assignment images and read everything in the repo very thoroughly. Muse inventoried the repo (planning docs only, empty `backend/`/`frontend/`/`e2e/tests/`, draft README, `AGENTS.md`, `.gitignore`) and flagged early concerns, including frontend-to-backend routing inside Docker, the aspirational README, and that Muse's own involvement would need to be disclosed.
3. Then I asked for a second, extremely thorough audit of whether the requirements docs actually satisfy the real assignment, looking for blind spots. I had already reviewed the docs myself and thought they basically satisfied the assignment. I specifically called out two things I wanted emphasized: AI-usage documentation should be updated as I go and should capture my input — my scoping of the project and the agents, my prompts, and my refinements of their outputs, including that audit prompt itself — and performance considerations needed more emphasis.

Things I had already found less than satisfactory in the Gemini-produced planning docs, and wanted checked: AI-usage documentation was under-emphasized and treated as something to write at the end, without capturing my own scoping, prompting, and refinement input; and performance considerations were present but not emphasized enough. I had reviewed the docs myself and thought they basically satisfied the assignment, so I was looking for blind spots rather than a rewrite.

Muse's audit agreed the docs basically cover the assignment, with no core requirement completely missing. Beyond the two issues I had flagged, the main blind spots it found were: the clean-environment gate did not explicitly require testing a fresh clone of the pushed commit; frontend-to-backend routing inside Docker was undecided (a hard-coded `localhost` API URL would work on the host but fail inside the Playwright container); and several contract details were ambiguous (for example PATCH semantics, history endpoint shape and ordering, and `make test`/`make up`/`make stop` semantics). The draft README also described the app as if it already existed, with placeholders, and its AI section only mentioned Gemini and Antigravity.

My refinements and decisions after that audit:

- I pushed back on making AI-usage tracking overly formal. I want it emphasized and slightly structured, but not a heavyweight process. That is why this log is a simple running record rather than a strict template.
- I scoped the immediate edits to the AI-usage emphasis plus the clean-environment/contract blind spots, and explicitly said not to make huge edits since the docs are largely correct.
- I deferred the performance-considerations changes to a dedicated later agent session, rather than mixing them into this edit pass.
- I asked Muse to make the planning-doc and `AGENTS.md` updates, create this log, and update the README to note this session, how I scoped it, and what I identified to correct. While those edits were in progress, I added a follow-up instruction to make sure the docs mention the things I found less than satisfactory and how I am scoping this and using multiple agents to check each other on the planning.

Files changed in this session: `docs/REQUIREMENTS_FEATURES.md`, `docs/REQUIREMENTS_DELIVERABLES.md`, `AGENTS.md`, `README.md`, and this log. No application code was written. Performance-section changes were intentionally left for the dedicated session.

After those edits, I asked Muse for one final flag-only pass over the planning docs — no changes, just flag anything important still missing other than performance. Muse flagged, among smaller items, that the serving/migration architecture (what serves the frontend and backend in Docker, where the `/api/` proxy config lives, and who runs migrations) and the Django/DRF security settings (auth/permissions, CSRF, `ALLOWED_HOSTS`, `DEBUG`, default secrets/credentials) were still unspecified, along with per-job accessible names for Playwright and a few verification/submission details.

My scoping decision: I do not think the planning docs need more changes right now. Before I declare planning done, I will run two separate dedicated sessions — one on performance, where I will also include the serving/migration architecture, and one on security. The remaining smaller flags can be handled during implementation or final audit.

Time: session started about 7:51pm ET on Dec 19, 2026.

## Performance and serving/migration planning — Muse (Dec 19, 2026, evening)

This was the dedicated performance session I had scoped in the previous session, with serving/migration architecture folded in, still before any application code. I opened with a long, specific prompt (paraphrased here; the structure was mine): read everything in the repo first; audit the performance planning extremely thoroughly, including what to implement now versus document versus explicitly not do given the core requirements, the `make test` gate, and the nominal ~4 hours; latest-status query strategy, indexing with tiebreakers, ordering, pagination versus the assignment saying "list all jobs," filtering by derived status, denormalized `current_status` tradeoffs, history pagination, payload size, and query-count verification; frontend fetching, pagination/infinite scroll, virtualization, rendering, and memory bounds; and serving/migration architecture. I said I was especially suspicious of oversimplified claims like cursor pagination being simply O(1) or a single SQL query making latest-status retrieval free, told Muse to challenge assumptions and not overengineer, and required the audit first with no code and no file edits until I approved the direction.

Muse's audit confirmed both suspicions: keyset pagination is an index seek plus one page of rows (roughly `O(log N + page size)`), not O(1); and a single correlated-subquery round trip still probes the status index once per job returned, so the bound on rows per response is what makes it cheap. It also found: "latest status" was defined by timestamp/id while the planned index omitted the id tiebreaker; no index supported the planned `-created_at` job ordering; pagination versus "list all jobs" was an unresolved contract; and the serving layer was essentially unspecified.

How I refined those recommendations before approving edits:

- **Ordering by id:** I accepted it only after checking my understanding — it makes sense because each new status update is a new `JobStatus` row with its own id.
- **Indexing:** I restated the access patterns in my own terms — searching for specific jobs, searching for a specific job and its statuses in order, and fetching a bunch of jobs in order. The settled design answers that: job ordering by `-id` is served by the primary key, and `JobStatus(job, -id)` covers latest status and history.
- **Pagination versus list-all:** I overrode the recommendation to paginate the main endpoint. The requirements require returning all jobs, so `GET /api/jobs/` stays exactly that and the frontend uses it; pagination is implemented as a separate endpoint, ready to turn on, and explained in the README.
- **Frontend caching / fetch only what you need:** I added this emphasis — the frontend should only request what it needs (local-state updates instead of full refetches, history on demand), backend caching should be noted as a scaling consideration rather than built, and the README scaling section should cover decoupling components infrastructurally.
- **Serving choices:** I chose `runserver` as sufficient for a take-home project, with the README noting production would differ, overriding the Gunicorn recommendation. I agreed with the JSON-only API decision, readiness healthchecks, backend entrypoint migrations, and nginx serving the built frontend.

Files changed after my approval: `docs/REQUIREMENTS_FEATURES.md`, `docs/REQUIREMENTS_DELIVERABLES.md`, `AGENTS.md`, `README.md`, and this log. No application code was written.

## Security planning — Muse (Dec 19, 2026, evening)

This was the dedicated security session I had scoped in the requirements-audit session, run alongside the performance session, still before any application code. I directed Muse to audit the planning from a security perspective with a threat model appropriate for a take-home app running locally in Docker — no enterprise security complexity that puts the core requirements or the `make test` gate at risk, but no obvious unsafe defaults left unspecified either.

Decisions adopted from the audit: the API is explicitly unauthenticated by design (`AllowAny`, no authentication classes, no admin/superuser) with a JSON-only parser and renderer and no CORS package as the CSRF defense; `DEBUG` defaults to `False` with strict env parsing; `ALLOWED_HOSTS` is the explicit `localhost,127.0.0.1,backend,frontend` list; `SECRET_KEY` and database credentials come from the environment with clearly labeled dev-only Compose defaults; host ports publish on loopback only and PostgreSQL's port is not published; explicit serializer fields; text-only rendering with no `dangerouslySetInnerHTML`; generic JSON errors; and a ~64 KB request-body cap.

Files changed after my approval: `docs/REQUIREMENTS_FEATURES.md`, `docs/REQUIREMENTS_DELIVERABLES.md`, `AGENTS.md`, `README.md`, `.gitignore`, and this log. No application code was written.

## Scope & completeness audit (paring down the plan) — Gemini (Dec 19, 2026, ~10:20pm ET)

Before moving to implementation, I ran one final cross-check session with Gemini, providing the original assignment screenshots alongside all of the planning docs (`AGENTS.md`, `README.md`, `docs/REQUIREMENTS_FEATURES.md`, `docs/REQUIREMENTS_DELIVERABLES.md`, and `docs/AI_USAGE_LOG.md`). My prompt was specifically designed to check both sides: make sure nothing required by the assignment was left out, **and** catch anywhere I was doing too much or adding unnecessary complexity for a ~4-hour take-home.

What Gemini found:
- **Nothing from the assignment was missing**, and the core architecture (relative `/api/` proxy, containerized `make test`, append-only `JobStatus` ordered by `-id`, single-query latest status, covering index, loopback-only ports) was solid.
- **Frontend was under-specified relative to the prompt:** The assignment explicitly emphasizes React + TypeScript frontend quality, while the planning docs had grown heavily weighted toward backend/nginx/security details.
- **Subtle Docker/nginx traps:** Making the `e2e` Compose profile conditional risked `make up` launching Playwright; using a variable-based `proxy_pass` with Docker's embedded DNS resolver (`127.0.0.11`) in nginx is a common source of URI-mangling bugs; and `npm ci` requires generating and committing `package-lock.json` via Docker.
- **Over-engineering to pare down:** Frontend history caching with manual invalidation (stale-data bug risk for negligible gain), strict CSP (`style-src 'self'`) and nginx `add_header` inheritance gymnastics, treating backend non-root user setup as a hard blocker, a 7-item manual security audit checklist, and an overly long planning narrative in `README.md`.

My decisions and refinements:
- Accepted all of the simplifications to pare the plan back to an appropriate ~4-hour scope: dropped frontend history caching (fetch fresh on open, refresh if open on status change), dropped the nginx DNS variable hack in favor of plain `proxy_pass http://backend:8000;`, dropped the strict CSP and `add_header` gymnastics, made `profiles: ["test"]` mandatory for `e2e`, kept `GET /api/jobs/paginated/` minimal with a quick Playwright API check so it isn't unverified dead code, and trimmed the security checklist to the high-signal items.
- Explicitly specified **plain CSS** (not Tailwind) for the frontend, along with a `useJobs` custom hook, per-row in-flight mutation states, and locale-formatted timestamps.
- Condensed the planning narrative in `README.md` (keeping the full record here) and renamed "Merlin" to "Muse" across all docs.

Files changed in this session: `AGENTS.md`, `docs/REQUIREMENTS_FEATURES.md`, `docs/REQUIREMENTS_DELIVERABLES.md`, `README.md`, and this log. No application code was written.

**Total planning time: ~2.5 hours** (initial Gemini planning, Muse audits, and final Gemini scope-trimming audit).

## Checkpoint 1: Scaffold, infrastructure, and Django backend — Antigravity / Gemini (Dec 19, 2026, ~10:50pm ET)

To keep implementation controlled and verifiable, I split implementation into three explicit checkpoints (Checkpoint 1: repo scaffold, Docker/Makefile infrastructure, and Django backend; Checkpoint 2: React + TypeScript frontend; Checkpoint 3: Playwright E2E and final audit) and instructed the agent to read `AGENTS.md`, `docs/REQUIREMENTS_FEATURES.md`, `docs/REQUIREMENTS_DELIVERABLES.md`, and this log as the single source of truth without adding unspecified features or dependencies.

What the agent produced:
- Root `docker-compose.yml` (PostgreSQL 16, Django backend, nginx frontend stub, Playwright `e2e` under `profiles: ["test"]`, loopback-only `127.0.0.1` ports, PostgreSQL port unpublished, clearly labeled dev-only default credentials) and root `Makefile` (`build`, `up`, `test`, `stop`, `clean`).
- `.dockerignore` files for `backend/`, `frontend/`, and `e2e/`, plus `frontend/nginx.conf` ready for Checkpoint 2.
- Complete Django 5.1 + DRF 3.15 + `psycopg[binary]` backend (`config` project + single `jobs` app): `Job` and `JobStatus` models with `ON DELETE CASCADE`, `db_index=False` on the FK, and the covering composite index `(job_id, id DESC) INCLUDE (status_type, timestamp)`; `GET /api/health/` readiness check; `GET/POST /api/jobs/`; `GET /api/jobs/paginated/` keyset pagination sharing queryset/serializer logic; row-locked `PATCH /api/jobs/<id>/`; `DELETE /api/jobs/<id>/`; and `GET /api/jobs/<id>/history/`.
- `backend/Dockerfile` (non-root `appuser`, pinned requirements) and `backend/entrypoint.sh` (waits for Postgres, runs committed migrations, `exec`s `runserver --noreload`).
- Generated `backend/jobs/migrations/0001_initial.py` inside the Docker container (zero host Python dependency).

Snags encountered and resolved:
- Docker Desktop was initially stopped on the host; I started it so the agent could proceed.
- One layer of `postgres:16-alpine` stalled during the initial pull; canceling and retrying `docker compose up -d --build --wait db backend` completed cleanly.

Verification run:
- Brought up `db` and `backend` via Docker Compose and confirmed both passed healthchecks and applied `jobs.0001_initial`.
- Smoke-tested all endpoints (`GET /api/health/`, `GET /admin/` 404, non-JSON `POST` 415, `POST /api/jobs/` 400 and 201, `GET /api/jobs/`, `GET /api/jobs/paginated/` with `limit`/`cursor` and 400s, `PATCH /api/jobs/<id>/` with 200/400/404, `GET /api/jobs/<id>/history/` with 200/404, `DELETE /api/jobs/<id>/` with 204/404) and verified `0` orphaned `JobStatus` rows and the exact covering index in PostgreSQL via `psql`.

Time spent: ~10 minutes.

## Checkpoint 2: React + TypeScript frontend and nginx serving — Antigravity / Gemini (Dec 19, 2026, ~11:01pm ET)

After reviewing Checkpoint 1, I approved moving to Checkpoint 2 to build the React + TypeScript + plain CSS frontend and nginx reverse-proxy container.

What the agent produced:
- Vite + React 18 + TypeScript 5.7 (`strict: true`, zero `any`) setup in `frontend/`, with `frontend/package-lock.json` generated inside a `node:22-alpine` Docker container (no host Node required).
- Modular frontend architecture: `src/types/job.ts`, `src/api/jobsApi.ts` (relative `/api/` paths, centralized error parsing), `src/utils/formatDate.ts` (`Intl.DateTimeFormat`), `src/hooks/useJobs.ts` (local state updates from mutation responses without full-list refetching, per-job in-flight tracking, dismissible error banner), and components `JobForm`, `JobList`, `JobRow`, `StatusBadge`, and `StatusHistoryModal` (on-demand history fetch on open, auto-refresh if open when that job's status changes, Escape/backdrop close, no client-side history cache).
- Plain CSS styling (`src/index.css`, `src/App.css`) using CSS custom properties, distinct status badge colors, responsive layout, and accessible labels (`aria-label`, `role="dialog"`, `role="alert"`).
- Multi-stage `frontend/Dockerfile` (`node:22-alpine` running `npm ci` and `tsc --noEmit && vite build`, then `nginxinc/nginx-unprivileged:1.27-alpine` serving on port 3000).

Verification run:
- `docker compose up -d --build --wait` -> `tsc --noEmit` and `vite build` succeeded cleanly; `db`, `backend`, and `frontend` all reached `Healthy`.
- Verified via `curl` against `http://127.0.0.1:3000`: HTML served with `Cache-Control: no-cache` and security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Server: nginx` without version); `/healthz` returns `200 ok`; `/api/jobs/` proxies to backend; `/api/does-not-exist/` returns `404` JSON and `/assets/missing.js` returns `404`; hashed JS bundle returns `Cache-Control: public, max-age=31536000, immutable` and `Content-Encoding: gzip`.

Time spent: ~5 minutes.

## Checkpoint 3: Playwright E2E suite, verification gate, and final audit — Antigravity / Gemini (Dec 19, 2026, ~11:05pm ET)

After reviewing Checkpoint 2, I approved moving to Checkpoint 3 to implement the containerized Playwright E2E test suite, run the full `make clean && make test` gate and repeat verification, and finalize `README.md`.

What the agent produced:
- `e2e/package.json`, `e2e/package-lock.json` (generated in `node:22-alpine` Docker container), `e2e/playwright.config.ts`, `e2e/Dockerfile` (`mcr.microsoft.com/playwright:v1.50.0-noble` matching `@playwright/test` `1.50.0`), and `e2e/tests/jobs.spec.ts`.
- E2E tests covering: (1) full job lifecycle (create with `PENDING`, update to `RUNNING` and `COMPLETED`, reload persistence, Job Status History modal showing all 3 entries newest first, delete and reload persistence), (2) client-side empty/whitespace validation, (3) XSS-safe inert text rendering of `<img src=x onerror=...>` job names, and (4) Playwright `request` API check on `GET /api/jobs/paginated/` (`limit`, `cursor`, `{results, next_cursor}`, and `400` on invalid params).
- Finalized `README.md` (removed planning placeholders, recorded time spent and staged implementation summary matching this log).

Verification run:
- `make clean && make test` -> cold start succeeded with exit code `0` (4/4 Playwright tests passed in 2.5s).
- Repeat `make test`, `make stop`, and `make up` -> all succeeded cleanly with no port conflicts or stale-data issues.

Time spent: ~10 minutes.

## Final deep review & edge-case verification — Antigravity / Gemini (Dec 19, 2026, ~11:18pm ET)

Before pushing, I asked the agent to do one more full pass over every requirement and edge case to make sure nothing was missed or subtly broken.

What the review verified and caught:
- **Live query-count and edge-case audit:** Verified via Django `CaptureQueriesContext` inside Docker that `GET /api/jobs/` and `GET /api/jobs/paginated/` each execute **exactly 1 SQL query** (no N+1, no `COUNT(*)`), same-status `PATCH` appends a new `JobStatus` row, unknown fields on `POST`/`PATCH` are ignored, disallowed `Host` headers return `400`, zero `Access-Control-*` headers are sent on cross-origin requests, and oversized (>64 KB) payloads are rejected by both nginx (`413`) and Django (`400`).
- **Minor UI/test polish caught during review:** Fixed a potential single-frame flash of a previous job's status history when opening `StatusHistoryModal` for a different job (by keying/mounting the modal per `selectedHistoryJob.id` with `isLoading` starting `true`), avoided shifting the `Delete` button label to `"Working..."` during status updates (keeping all row controls disabled with `aria-busy`), and tightened the `GET /api/jobs/paginated/` Playwright cursor assertions to check exact created IDs without a non-null `!` assertion.

Time spent: ~5 minutes.

## Manual walkthrough & final verification — Developer (Dec 19, 2026)

After the coding agent finished implementation, automated Playwright E2E tests, edge-case query/security checks, and fresh-clone `make test` verification, I manually went through the running application, codebase, README, and tests myself (~30 minutes) to verify everything end-to-end before submission.

**Total project time: ~3.75 hours** (~2.5 hours planning + ~45 minutes implementation & agent audits + ~30 minutes manual testing and final review).
