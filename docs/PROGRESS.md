# ReleaseGate: progress

Read this at the start of every session. Update it at the end of every phase.

Deadline: Sunday 20 December 2026, 2:40 PM IST (own target 12:00 PM).

## Working style (from 18 Dec 2026)

The user is short on time.

- **No explanation gates.** Skip the "explain it back" questions and gates.
- **Kept gates:** test, fix and retest. From 18 Dec 2026 the user no longer approves each plan: work goes ahead, and stops only before deleting something or when stuck.
- **After each part:**
  - Add a short note to `docs/LEARNING.md`: what the part does, how it works in simple words, and two interview questions with answers. The user studies these after the build.
  - Add 2–3 lines of facts to the end of `docs/CODE0_LOG.md`. The user writes the full entries; never overwrite them.
- **Plan checks list only commands that finish** (tests, builds, `curl`, `git status`). Never list dev servers (`npm run dev`): they never exit, so the check times out. The user starts and checks dev servers by hand.

## Phase status

| Phase | Status | Gate |
|---|---|---|
| 1. Requirements | **Done** (approved 18 Dec 2026) | Explain the three rules; approve the acceptance criteria |
| 2. Design | **Done** (approved 18 Dec 2026) | Design approved (explanation gate dropped) |
| 3. Setup | **Done** (18 Dec 2026). Automated checks pass; the user checks the client on 5180 by hand | Both apps start, health route works, one sample test passes |
| 4. Implementation | **Done** (18 Dec 2026) | Per item: plan approved, tests pass, tried by hand, LEARNING and Code0 log notes written |
| 5. System testing | **Done** (18 Dec 2026): 74 of 74 pass, run again after the redesign | Every criterion marked pass or fail with evidence |
| 6. Fix and retest | **Done**: 10 bugs found, all fixed | No Critical or High bugs remain |
| 7. Review | Not started | Agreed fixes done, all tests pass |
| 8. Documentation | **Done**: README followed in a fresh clone | README works in a fresh folder |
| 9. Final acceptance | Not started | Tests, workflow, secrets, public repo, `LEARNING.md` complete |

## Done

### Phase 1: Requirements (18 Dec 2026, approved)

- Read the brief and `docs/SPEC.md` (old version, then the replaced version).
- Searched the name "ReleaseGate": no product with that exact name found. Name kept (D12).
- Recorded decisions D1–D21 in `SPEC.md` → "Clarifications, risks and edge cases", over four rounds:
  - D1–D12: env problem type, overrides and verdict, `removedFiles`, required by default, IST due dates, secret severities, `GET /api/checks/:id`, limits, latest-check overrides, name check.
  - D13–D17: unique project names, `removedFiles` rules, source ≠ target environment, placeholder passwords, masked previews.
  - D18–D20: one finding per piece of text, optional alone does not close debt, whole-value placeholders.
  - D21: env debt closes as `setting_removed` when the setting is optional and in no environment.
- Wrote `docs/TEST_PLAN.md`: 67 acceptance criteria (AC-1 to AC-67), 6 main workflow steps, bad-input list, empty bug log. Approved.
- Gate: user explained the three rules. Corrections given: a hardcoded password is High, not Critical; an AWS access key ID alone is not usable without its secret key; each rule's actual consequence.

### Phase 2: Design (18 Dec 2026, approved)

- Proposed the design. The user approved it with four changes, recorded as decisions in `SPEC.md`:
  - D22: secret debt lists every file where the secret was found, and closes only when all of them are covered.
  - D23: env drift checks every required setting in the project, not only those in the source.
  - D24: tests fake only `Date`, or "today" is passed in.
  - D25: MongoDB in Docker, with `releasegate_dev` and `releasegate_test`.
- The user accepted the other choices, recorded as D26 (status codes 409, 413, 503) and D27 (findings store `fix` and `covered`).
- Write order (check saved before debts are closed, no transaction) recorded as a known limitation in `SPEC.md` and `DESIGN.md` section 8.
- Wrote `docs/DESIGN.md`: layers, data model, services, flows A–D with a Mermaid diagram of Flow B, errors, screens, database and tests.
- `TEST_PLAN.md`: added AC-68 (secret in two files, one fixed and submitted, debt stays open), AC-69 (required setting in neither environment is High). Updated AC-20, AC-21, AC-35, AC-36, AC-39, AC-41, AC-50 and AC-57. Now 69 criteria (AC-1 to AC-69).
- The Flow B explanation gate was dropped at the user's request. Phase 2 marked done.
- Started `docs/LEARNING.md` with notes for Phases 1 and 2.

### Phase 3: Setup (18 Dec 2026)

- **Ports:**
  - MongoDB `mongo:8` runs in Docker on host port **27018**, because 27017 is taken by another MongoDB on this machine. Both `releasegate_dev` and `releasegate_test` are in this one container.
  - The server is on **4000**.
  - The client is on **5180** with `strictPort`, because 5173 is taken by another project. Vite had quietly moved to 5174, and the check on 5173 reached the wrong app.
- **Server skeleton:** Express 5.3, Mongoose 9.13, settings read from `server/.env`, and `GET /api/health`. `tests/setup.js` refuses any database whose name doesn't end in `_test`.
- **Client skeleton:** React 19 and Vite 8, with `/api` forwarded to the server. The page shows the health status.
- **Evidence:**
  - `docker compose ps`: the mongo container was up on `127.0.0.1:27018->27017/tcp`.
  - `npm test`: 1 of 1 server test passed. The client has no tests yet, which passes.
  - `npm run build --prefix client`: built in 266 ms.
  - `curl.exe -s http://localhost:4000/api/health`: `{"status":"ok","database":"connected"}` (server started earlier in this phase).
  - `git status`: no `.env` and no `node_modules` listed.
- **Not checked by Code0:** the client dev server on 5180 and the health route through its proxy. At the user's request, the user checks these by hand.
- **Plan checks timed out**, because `npm run dev` never exits. From now on, plan checks list only commands that finish.
- Plan revised twice, for the two port clashes. Each revision was approved by the user.

### Phase 4, item 1: project routes, validation and error handling (18 Dec 2026)

- Plan for items 1 and 2 approved. User decisions: project names at most 100 characters; plain success responses (no envelope); private key preview `****` (D28, item 2).
- **Built:**
  - `errors.js` (`AppError`) and an error handler giving the standard format, with 400 / 404 / 409 / 413 / 503 / 500
  - middleware for "database down" (503), unknown routes (404) and request logging (no bodies)
  - hand-written validators
  - `Project` model (unique `nameKey`) and `Environment` model
  - project controller and routes: `POST /api/projects`, `GET /api/projects`, `GET /api/projects/:id` (with environments), `PUT /api/projects/:id/settings`
- **Fix found by the tests:** models built indexes on import, before the connection existed. `connectDb` now builds indexes after connecting, with `autoIndex`/`autoCreate` off.
- **Test setup:** clears every collection before each test (AC-57).
- **Evidence:** `npm test --prefix server`: 3 files, 43 of 43 tests passed. This covers AC-1–5, AC-48, AC-49, AC-51, AC-60, the 413 part of AC-50 and the automated half of AC-52.
- **Not checked by Code0:** trying the routes by hand against the dev server (user).

### Phase 4, item 2: `secretScan` and its tests (18 Dec 2026)

- **D28 recorded** in `SPEC.md` (new "Decisions from Phase 4" table): a private key's preview is `****`. AC-18 in `TEST_PLAN.md` points to it.
- **Built:**
  - `services/severity.js` (shared severity names and order)
  - `services/secretPatterns.js` (one table of 8 patterns with named limits: 20 characters, entropy 4.0, 2 character classes)
  - `services/secretScan.js`, a pure function: D18 overlap removal, line numbers, HMAC fingerprints, masks
- **Fix found by the tests:** `${process.env.X}` inside a template literal was flagged as a random string. The random rule now skips `${`.
- **Evidence:** `npm test --prefix server`: 4 files, 97 of 97 tests passed (54 for `secretScan`). This covers AC-12–19 and AC-64 on the unit side, plus a 200 KB worst-case speed test.
- **Still to do in item 4:** the API half of AC-18 (no full secret in the response or the database) and passing `FINGERPRINT_KEY` from the config into the check route.

### Phase 4, item 3: `parseEnv`, environments and `envDrift` (18 Dec 2026)

- **Plan approved after the user's changes:**
  - A repeated `.env` name uses its last occurrence, with a warning.
  - `#` starts a comment only after whitespace or a closing quote.
  - Environment names are case-insensitive (**D30**).
  - A refused value is never echoed in an error.
  - **D29** accepted (one env finding per setting).
- **Built:**
  - `client/src/utils/parseEnv.js`, which returns `{ keys, errors, warnings }` with no values
  - `Environment` model with `nameKey` (unique `projectId + nameKey`) and key schema `strict: 'throw'`
  - `connectDb` now uses `syncIndexes()`, which removed the old `projectId + name` index
  - validators that never echo what was sent
  - `PUT /api/projects/:id/environments/:name` (D5 settings first, then update in place or create)
  - `server/src/services/envDrift.js` with `isInAnyEnvironment` for D21
- **Docs:** D29 and D30 in `SPEC.md` (decisions table and data model); `TEST_PLAN.md` AC-8, AC-9 and AC-21 updated (range D1–D30); `DESIGN.md` §2, Flow A and `envDrift` updated.
- **Problem found:** tests failed at random, with data vanishing mid-test and timeouts, because 10 leftover dev-server processes were using the database. Code0 stopped and reported. The user stopped the processes, and then 3 clean runs passed.
- **Evidence:**
  - `npm test --prefix server`: 6 files, 148 of 148 passed in 7.4 s.
  - Client: 30 of 30 passed.
  - This covers AC-6–10, AC-20–22, AC-69, and the no-values proof (refused, not echoed, and absent from a raw database read).
- **Not checked by Code0:** AC-11 (browser network tab) needs the React page (item 6).

### Phase 4, item 4: check route, verdict and history (18 Dec 2026)

- **Plan approved after the user's changes:**
  - Critical is never covered by debt.
  - The limits are worded "20 files, 200 KB each, 1 MB total per check", with a 413 test for several large files.
  - `Debt.location` is a strict sub-schema.
  - Other choices accepted: debt is read-only until item 5; ids are sent for source and target; file names are 1–200 characters and case-sensitive; history has no paging; verdicts are `blocked` / `released_with_debt` / `safe`.
- **Built:**
  - `services/clock.js` (`todayIST`)
  - `services/verdict.js` (`score`, `isOverdue`, `markCovered`, `verdict` with `blockingReasons`)
  - `Check` and `Debt` models
  - `createApp({ fingerprintKey })`, which refuses a missing or blank key
  - `validateRunCheck`
  - `POST /api/projects/:id/checks`, `GET /api/projects/:id/checks` and `GET /api/checks/:id`
- **Problem found:** the first history run had 9 of 224 failures, because another run was using the shared `releasegate_test` at the same time. At the user's request, **D31** now gives every test run its own `releasegate_<id>_test`, dropped at the end, with the `_test` guard kept (separate approved plan). No retries or longer timeouts.
- **Docs:** `SPEC.md` D10 wording and D31; `DESIGN.md` §2, §3, Flow B, §5 and §7; `TEST_PLAN.md` AC-38, AC-50, AC-57 and AC-63.
- **Evidence:** `npm test --prefix server`: 11 files, 225 of 225 passed. This covers AC-25, AC-27, AC-28, AC-29, AC-38 (API, with Critical never covered), AC-43, AC-61, AC-62, AC-49 on the check routes, AC-50, AC-63 and the API half of AC-18 (raw database read).
- **Not checked by Code0:** trying the check routes by hand against the dev server (user).

### Phase 4, item 5: overrides, release debt and the closing rules (18 Dec 2026)

- **Built with another AI coding tool**, because Code0's allowance ran out. The plan was approved with two new decisions: **D32** (an unfinished check stays blocked) and **D33** (debt follows a secret into new files).
- **Built:**
  - `services/debtRules.js` (pure rules), `services/debtStatus.js` (shared names) and `services/debt.js` (all debt writes and their order)
  - `POST /api/checks/:id/overrides` and `GET /api/projects/:id/debts`
  - closing fixed debt during a check: `fixed`, `file_removed` and `setting_removed`
  - `npm run seed --prefix server` (`src/seed/`)
- **Choices made while building:** an owner is at most 100 characters and a reason at most 500. The debt list shows open debt by due date, then closed debt, newest first.
- **Problem found in review:** an override could settle a check that had not finished. It now returns 409.
- **Docs:** D32 and D33 in `SPEC.md`; `DESIGN.md` sections 2, 3, 4, 7 and 8; `TEST_PLAN.md` AC-47, AC-70 and AC-71 (now 71 criteria).
- **Evidence:** `npm test --prefix server`: 16 files, 302 of 302 passed. No existing test was changed. This covers AC-31 to AC-47, AC-61, AC-62, AC-65 to AC-68, AC-70 and AC-71. Six rules were broken on purpose in a scratch copy, and the tests caught each one.
- **Not checked:** running the seed script against `releasegate_dev`, and trying the routes by hand (user).

### Phase 4, item 6: React pages (18 Dec 2026)

- **Built with another AI coding tool:** Projects, Project, Result, and Debt and history screens; `api/client.js`; the `useLoad` and `useSubmit` hooks; `react-router` for pages.
- **Problems found and fixed:** pasted code that was not added to the list was left out of the check, and a file with the same name as another replaced it silently. An environment could not be saved with no settings, which D21 can need. A code review then found that a check with no files could say Safe without saying that no code was scanned. The Result screen now says so. A `.env` file is refused in the code file picker.
- **Evidence:**
  - `npm test --prefix client`: 42 of 42 passed. `npm run build --prefix client` passed.
  - A script ran the built app on a throwaway `_test` database in headless Chrome, then exited. It passed MW-1 to MW-6, AC-11 (no `.env` value in any request), AC-30 (no code or values in the server log), AC-54 (loading, error and retry on every screen) and AC-56. No screen scrolls sideways at 375 px or 1280 px (AC-55).
- **Not checked:** the dev server on 5180, and the screens by a person (user).

### Phase 4, item 7, and Phase 5 (18 Dec 2026)

- `README.md` written, with screenshots in `docs/screenshots/`.
- Every criterion marked in `TEST_PLAN.md`, with evidence. The bug log has 5 bugs found while building items 5 and 6, and 1 found by using the app. Section 7 says how the manual criteria were checked.
- The README was followed in a fresh clone: install, test and build passed. MongoDB was already running, so `npm run db:up` was not run there.

### UI redesign (18 Dec 2026)

- **Asked for by the user, built with another AI coding tool.** Not a Code0 activity.
- **Verdict:** five states from one tested function (D34). Reason: a check with no code said Safe.
- **New:** results for each of the three checks, and Mark as expected (D35), with one new route.
- **Screens:** top bar, Environments page, two first-run steps, drag and drop with limits, `.env` preview, errors next to fields, Run check bar, three cards on the Result page.
- **Evidence:** `TEST_PLAN.md` section 7. Before and after screenshots are in `docs/screenshots/`.
- **Repeated after the redesign:** a fresh clone from GitHub, following the README (install, 335 server and 85 client tests, build, seed, start) passed, again with MongoDB already running. The database-stopped check (AC-52) passed too.
- **Known small gaps, left as they are:** files dropped while earlier ones are still being read are ignored (the count shows what was added), and a failed reload after saving an environment on the Project page loses what was typed in the check form.
- **Not tested:** a real screen reader, browsers other than Chrome, and many users at once.

### UI polish (18 Dec 2026)

- **Asked for by the user (14 points), built with another AI coding tool.** Not a Code0 activity.
- **Result page:** a larger barrier on a round badge, a stronger Incomplete banner, an "Add code files" button when the scan was skipped, pills instead of thick coloured edges, and "Fix required" on Critical problems.
- **First run:** a welcome line and stepper, the drop area before the paste box, dots in place of `.env` values, and step 2 locked until two environments exist.
- **Debt page:** overdue debt looks like Blocked and says how many days late it is.
- **Phone (390 px):** cards stack and buttons are full width.
- **Second round (6 points):** the gate is centred in a smaller circle, banner borders are 1px, the repeated first-run heading is gone, past checks show their environments and seconds with one View link, and open debt has a "Run a check to close this" button that says what to fix first.
- **Evidence:** 335 server and 92 client tests, and the browser run in `TEST_PLAN.md` section 7.

## Open questions

None.

## Open bugs

None. Fixed bugs are in `TEST_PLAN.md` section 6.

## Next step

**User checks by hand (item 1):** run `npm run dev --prefix server`, then try `POST /api/projects` with a new name and again with the same name in different case (expect 201, then 409).

**Before running tests:** each test run now has its own database (D31), so other runs can't change its data. Still close leftover dev servers: they slowed MongoDB in item 3. A run killed hard can leave an empty `releasegate_<id>_test`, which is safe to drop by hand.

**User checks by hand (item 5):** run `npm run seed --prefix server`, then open `GET /api/projects` and the demo project's `/debts` and `/checks`.

**User checks by hand (item 6):** run `npm run dev --prefix server` and `npm run dev --prefix client` in two terminals, then open http://localhost:5180.

Then Phase 7 (final review) and Phase 9 (final acceptance).

**Only the user can do:** correct the Setup part of `CODE0_LOG.md`, which says "All code is written through Code0" (true for items 1–4 only); write the full log entries; and submit.
