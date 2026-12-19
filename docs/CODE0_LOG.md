# Code0 development log

Fill in one entry straight after each task. Choose the best 3-5 for the README. Record only what really happened, including mistakes.

## Setup

- Code0 version: CodeZero AI IDE 2.3.4 (2.3.5 was installed on 19 Dec, after the
  Code0 work)
- Agent used inside Code0: Claude Code, with Claude as the AI provider
- Other AI tools used, and for what: Claude chat, to choose the project idea,
  write the first spec and build brief, and review Code0's plans before I
  approved them. Code0 wrote the code for build items 1 to 4. Its allowance then
  ran out, and another AI coding tool did the rest.

## Entry 1

- **Date and time:** 18 Dec 2026, around 12:40 AM
- **Task:** Review the project spec and find gaps before building
- **Type:** understanding
- **What I asked Code0:** Read the build brief and SPEC.md, summarise the
  project in five sentences, list gaps and questions, and plan Phase 1 with no code.
- **What it planned or produced:** 12 gaps (G1-G12) with recommended answers,
  then SPEC decisions, a test plan with acceptance criteria, and PROGRESS.md.
- **What I changed or rejected, and why:**
  1. G5: it suggested leaving debt for deleted files as a known limitation.
     I rejected this, because the debt could never close and, once overdue,
     would block the project forever. I added removedFiles instead.
  2. G8: it made a Google API key Critical. I changed it to High, because some
     Google keys are meant to be public in browser code, and Critical can't be
     overridden.
  3. Code0 later showed that my "optional doesn't close debt" rule (D19) could
     also block a project forever. I added the setting_removed rule (D21).
- **How I checked it myself:** I reviewed its answers with Claude chat before
  deciding, and checked that SPEC.md and TEST_PLAN.md contained each decision.
- **Final outcome:** Phase 1 approved with decisions D1-D21 and 67 acceptance
  criteria. No code written.
- **Commit:** 14e1165

## Entry 2

- **Date and time:** 18 Dec 2026, 11:15 AM
- **Task:** Design the data flow and database for ReleaseGate
- **Type:** understanding / database
- **What I asked Code0:** Read the spec, test plan and progress file, then plan
  Phase 2 only, with no code.
- **What it planned or produced:** A full design: four collections, four services,
  the check flow (Flow B), error codes, screens and test setup.
- **What I changed or rejected, and why:**
  1. Secret debt stored only the first file where a secret was found. If the same
     key was in a.js and b.js, fixing only a.js would close the debt while b.js
     still had the key. I asked it to store every file, and close the debt only
     when all of them are checked or removed.
  2. Env drift only checked settings in the source environment, so a required
     setting missing from both environments would be missed. I asked it to check
     every required setting.
  3. Fake only the date in tests, not all timers.
  4. Use MongoDB in Docker for the dev and test databases.
- **How I checked it myself:** I reviewed the design with Claude chat, which
  pointed out the two-file case. I asked Code0 to add an acceptance criterion
  for it.
- **Final outcome:** DESIGN.md written with decisions D22-D27. Two new acceptance
  criteria: AC-68 (secret in two files) and AC-69 (required setting in neither
  environment).
- **Commit:** 55eb8d0

## Entry 3

- **Date and time:** 18 Dec 2026, 12:37 PM (first commit)
- **Task:** Project routes, error handling and the secret scan (build items 1 and 2)
- **Type:** implementation / bug fix
- **What I asked Code0:** Build project routes, validation and central error
  handling, then the secret scan service and its tests. Show the plan, and write
  no code until I approve.
- **What it planned or produced:** One error class and handler, the Project and
  Environment models and routes, a table of 8 secret patterns and the
  `secretScan` service. The tests found two bugs: indexes were built before the
  database connected, and `${process.env.X}` was flagged as a random string.
  Code0 fixed both.
- **What I changed or rejected, and why:** When approving the plan I set the
  limits: project names at most 100 characters, plain success responses, and a
  private key shown only as `****` (D28).
- **How I checked it myself:** I read the plan before approving it and set the
  limits I wanted. For the code itself I relied on the automated tests, which
  passed 97 of 97 after the two bugs were fixed.
- **Final outcome:** 97 of 97 server tests passed, including a 200 KB speed test.
- **Commit:** b11ea3d to cd77ad8

## Entry 4

- **Date and time:** 18 Dec 2026, 4:03 PM (first commit)
- **Task:** `.env` parsing, environments and env drift (build item 3)
- **Type:** implementation / debugging
- **What I asked Code0:** Build `parseEnv`, the environment routes and the
  `envDrift` service. Values must never reach the server or database, with a test
  that proves it.
- **What it planned or produced:** The browser parser, the environment route, the
  drift service and a test that reads the raw database to prove no value got in.
- **What I changed or rejected, and why:** Before building, I changed the plan:
  the last use of a repeated name wins, `#` starts a comment only after a space or
  a closing quote, environment names ignore case (D30), and a refused value is
  never repeated in an error.
- **How I checked it myself:** Tests started failing at random and Code0 stopped
  and reported it. I found 10 leftover dev-server processes using the same
  database and stopped them. Three clean runs then passed.
- **Final outcome:** 148 server tests and 30 client tests passed.
- **Commit:** 5d4ecdb to fcb094a

## Entry 5

- **Date and time:** 18 Dec 2026, 4:45 PM (first commit)
- **Task:** Running a check, the verdict and check history (build item 4)
- **Type:** implementation / testing
- **What I asked Code0:** Build the check route, verdict logic and check history
  from the spec and design, storing only masked previews and fingerprints.
- **What it planned or produced:** The clock, score and verdict services, the
  Check and Debt models, the routes and their tests. Later, tests failed because
  two runs shared one test database.
- **What I changed or rejected, and why:** Before building, I changed the plan:
  a Critical problem is never covered by debt, the limits read "20 files, 200 KB
  each, 1 MB total per check", and a debt's location has a strict shape. For the
  failing tests I chose to give every run its own database (D31) instead of
  rerunning until they passed.
- **How I checked it myself:** I read the plan and changed it before any code
  was written. For the code itself I relied on the automated tests, including
  the one that reads the raw database to make sure no full secret is stored.
- **Final outcome:** Server tests passed, with a test proving each run uses its
  own database.
- **Commit:** 2663c60 to f8f0245

## What I checked by hand in the finished app

These checks were on screens built with another AI coding tool, not Code0.

- I loaded the demo data and used the app in my browser.
- I found the gate drawing overlapping the panel on a Safe result and reported it
  with a screenshot. It was fixed.
- I reviewed the screens and listed 14 changes, then 6 more, covering the first
  run, contrast, keyboard focus, phone width and the debt page.

## Short facts (added after each part)

- 18 Dec 2026, Phase 2: working style changed to save time. Explanation gates dropped, including Flow B. Phase 2 marked done.
  Code0 now writes a `LEARNING.md` note and 2–3 lines here after each part.
- 18 Dec 2026, Phase 3: two port clashes, each needing a plan revision. MongoDB moved to 27018 (27017 taken). The client moved to 5180 with `strictPort`, because Vite quietly switched to 5174 when 5173 was taken, and the check on 5173 reached another project's page.
  Plan checks that ran `npm run dev` timed out, because a dev server never exits. Code0 also listed dev servers as checks, which was wrong. Fix: plan checks now list only commands that finish, and the user checks dev servers by hand.
  Result: `npm test` 1 of 1 server test passed, the client build passed, and `/api/health` on 4000 returned connected.
- 18 Dec 2026, Phase 4 item 1: project routes, validation and one error handler built. Decisions: names capped at 100 characters; success responses are the plain object.
  The first test run failed: models tried to build indexes on import, before the database connected (buffering is off). This would also have left the real server without the unique-name index. Fix: `connectDb` builds indexes after connecting.
  Result: `npm test --prefix server` 43 of 43 passed.
- 18 Dec 2026, Phase 4 item 2: `secretScan` built from one pattern table. Decision D28: private keys show only `****`.
  The first test run had 4 failures: 3 from a fake Google key one character too long (test data), and 1 real bug: `${process.env.X}` was flagged as a random string. Fix: the random rule skips `${`.
  Result: `npm test --prefix server` 97 of 97 passed, including a 200 KB speed test against slow regexes.
- 18 Dec 2026, Phase 4 item 3: `parseEnv` (client), the environment route and `envDrift` built. The user changed the plan before building: last occurrence wins, `#` starts a comment only after whitespace or a closing quote, case-insensitive environment names (D30), and no echo of a refused value. They accepted D29 (one env finding per setting).
  Tests failed at random: data vanished mid-test and the database timed out, with runs of 60–134 s instead of about 7 s. Code0 stopped and reported instead of moving on. The user found 10 leftover dev-server processes using the database. After stopping them, the tests passed every time.
  Result: server 148 of 148 passed, client 30 of 30 passed (the client's first tests).
- 18 Dec 2026, Phase 4 item 4: the first run of the check history tests had 9 of 224 failures, because another run was using the shared `releasegate_test` at the same time (one test file saw a project only another file creates). Two reruns passed. The user chose to remove the cause instead of retrying: D31 gives every test run its own `releasegate_<random id>_test`, dropped at the end, with the `_test` guard kept.
  Result: `npm test --prefix server` passed with a test proving the run uses its own database.
- 18 Dec 2026, Phase 4 item 4: check route, verdict, score and history built. The user changed the plan before building: Critical is never covered by debt, the limits are worded "20 files, 200 KB each, 1 MB total per check" with a 413 test for several large files, and `Debt.location` is a strict sub-schema instead of `Mixed`. Debt stays read-only until item 5.
- 18 Dec 2026, Phase 4 item 5: Code0's allowance ran out, so this item was built with another AI coding tool. Overrides, the closing rules, the debt list and the demo seed. Two new decisions came out of planning: D32 (an unfinished check stays blocked) and D33 (debt follows a secret into new files).
  All the new tests passed on their first run, so six rules were broken on purpose in a scratch copy, one at a time. The tests caught all six.
  A code review then found that an override could settle an unfinished check. It now returns 409, with a test.
- 18 Dec 2026, Phase 4 item 6: the four React screens built with another AI coding tool. One new package: `react-router`.
  The main workflow (MW-1 to MW-6) was run in headless Chrome against a throwaway database, at 375 px and 1280 px wide. It passed.
  Looking through the forms found two ways a file could be skipped without the user knowing: pasted code not added to the list, and two files with the same name. Both fixed.
- 18 Dec 2026, UI redesign: built with another AI coding tool, not Code0. Five verdicts from one function (D34), a result for each of the three checks, Mark as expected (D35), and new first-run and Result screens.
  The reason was a real bug: a check with no code uploaded said Safe. It now says Incomplete.
  The browser run found one more: a form error pushed the button away while it was being clicked. Fixed.
- 18 Dec 2026, UI polish: 14 changes asked for by the user, built with another AI coding tool, not Code0.
  `.env` values now show as dots once the user leaves the box. A browser run using only the keyboard reached every control on every screen.
- 19 Dec 2026, review fixes: built with another AI coding tool, not Code0. The scan missed a password inside a database URL, among others (D36).
  Also added a linter, a rate limit, page tests, the browser test and CI.
- 19 Dec 2026, second review: built with another AI coding tool, not Code0. The scan no longer flags the app's own labels, catches fallback and jwt keys, and refuses secrets typed into saved text (D37, D38).
