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

**Total planning time: ~2.25 hours** (roughly 2 hours for the initial Gemini planning and Muse audits, plus ~15 minutes for this final Gemini scope-trimming audit).
