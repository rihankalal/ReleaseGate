# ReleaseGate: project spec

ReleaseGate is a working name. Search it before finalising.

## Problem

Before a release, small teams often miss two things: secrets left in the code, and settings missing from production. When they do notice a problem, they sometimes release anyway and plan to fix it later. Later often never comes.

## Solution

A web app that checks a release, decides whether it is safe, and keeps track of every risk the team chose to accept.

1. **Secret scan:** finds passwords and API keys in pasted or uploaded code.
2. **Env drift:** finds settings that are required but missing or blank in the target environment.
3. **Release debt:** records each override with an owner, a reason and a due date, then follows it until it is fixed.

## My rules

1. **Problems that can never be overridden:** every Critical problem, such as a live cloud key or private key.
   - Why: once a key leaks, anyone can use it straight away. A written reason doesn't make it safe.
2. **Time allowed to fix a High problem:** 3 days at most. The due date cannot be set later than that.
   - Why: one day may be too short for a student or small team, but after a week the problem is easily forgotten.
3. **What happens when debt is overdue:** every new release is blocked until the problem is fixed. Each check closes fixed debt first, then looks for overdue debt.
   - Why: if a missed date has no consequence, teams will ignore it, and the debt will never be cleared.

A problem with open debt cannot be overridden again, so nobody can extend the 3 days by repeating the override. If it is fixed and later returns, it counts as a new problem.

## Severity

| Severity | Example | Points | Blocks release |
|---|---|---|---|
| Critical | Live cloud key, private key | 40 | Yes |
| High | Required setting missing or blank, or a password written in the code | 25 | Yes |
| Medium | Random-looking string that may be a secret | 10 | No |
| Low | Optional setting missing, or extra setting in target | 3 | No |

The risk score is the total points, capped at 100. The score is for information. The verdict depends on severity and debt, not on the score.

## Verdict

Check these in order:

1. **Blocked:** a Critical or High finding has no open debt covering it.
2. **Blocked by debt:** the project has overdue debt.
3. **Incomplete:** a check was skipped. Today this means no code was uploaded, so the secret scan did not run.
4. **Passed with notes:** there are Medium or Low findings that are not marked as expected, or open debt.
5. **Safe:** all three checks ran and found nothing.

The verdict comes from the results of the three checks (D34). Each one is **failed**, **skipped**, **notes** or **passed**:

| Check | Failed | Skipped | Notes |
|---|---|---|---|
| Secret scan | Critical or uncovered High secret | No code uploaded | Any other secret finding |
| Env drift | Uncovered High setting | Never | Any other setting finding |
| Release debt | Any overdue debt | Never | Any open debt |

An override creates the debt, then the verdict for that check is worked out again. The same happens when a finding is marked as expected (D35).

## Privacy rules

- The browser removes `.env` values. Only setting names and an `isBlank` flag are sent.
- The server scans code in memory. Raw code is never saved or logged.
- A finding stores only its type, severity, file name, line number, masked preview and fingerprint.
- A secret's fingerprint is an HMAC-SHA256 of its type and value, using `FINGERPRINT_KEY` from the server's `.env`.
- An env finding's fingerprint uses the project, environment, problem type and setting name.

## Closing debt automatically

Debt closes when a later check no longer finds the same fingerprint, but only if that check covered the same place:

- **Secret debt:** every file where the secret was found, in the overridden check or any later one, was included in the new check (or listed as removed), and the secret is not found in any submitted file (D22, D33).
- **Env debt:** the same target environment was compared, and the setting is now present and filled in.

Without this rule, leaving a file out of a check would wrongly close its debt.

## Data model

| Collection | Main fields |
|---|---|
| `projects` | name, settings `[{ name, required }]`, expectedFingerprints (D35) |
| `environments` | projectId, name, nameKey, keys `[{ name, isBlank }]`; unique on projectId + nameKey, so names are case-insensitive (D30) |
| `checks` | projectId, sourceEnvId, targetEnvId, filesChecked, findings, score, debtCounts, verdict, createdAt |
| `debts` | projectId, checkId, fingerprint, location, severity, owner, reason, dueDate, status, closedAt |

## API

| Route | Purpose |
|---|---|
| `POST /api/projects` | Create a project |
| `GET /api/projects` | List projects |
| `GET /api/projects/:id` | Open a project |
| `PUT /api/projects/:id/settings` | Mark settings as required or optional |
| `PUT /api/projects/:id/environments/:name` | Create or replace an environment |
| `POST /api/projects/:id/checks` | Run a check |
| `GET /api/projects/:id/checks` | Show check history |
| `POST /api/checks/:id/overrides` | Override a finding and create debt |
| `PUT /api/checks/:id/findings/:findingId/expected` | Mark a Medium or Low finding as expected, or undo it (D35) |
| `GET /api/projects/:id/debts` | List open and closed debt |

Errors use one format: `{ "error": { "message": "...", "field": "..." } }`

## Structure

```text
server/
  src/
    routes/        URL to controller
    controllers/   read the request, send the response
    services/      secretScan, envDrift, verdict, debt
    models/        Mongoose schemas
    middleware/    validation and error handling
  tests/
client/
  src/
    api/           calls to the server
    pages/         Projects, Project (checks), Result, Debt, Environments
    components/    VerdictBanner, CheckCard, FindingRow, EnvForm and others
    styles/        tokens.css holds every colour
    utils/         parseEnv (removes values)
docs/
  SPEC.md
  DESIGN.md
  TEST_PLAN.md
  PROGRESS.md
  CODE0_LOG.md
```

The services do not import Express. `secretScan`, `envDrift` and `verdict` are pure functions, so they can be tested without a database.

## Tech stack

React with Vite, Node.js, Express, MongoDB, Mongoose, Vitest and Supertest. MongoDB runs in Docker (D25).

## Tests that must pass

- Each secret pattern finds a fake secret and ignores normal code.
- The full secret never appears in the API response or database.
- `parseEnv` handles comments, blank lines, quotes and values containing `=`.
- Missing and blank required settings block the release.
- A Critical finding cannot be overridden.
- A due date more than 3 days away is rejected.
- A problem with open debt cannot be overridden again.
- A check that fixes overdue debt closes it and is not blocked by it.
- Overdue debt blocks a new release, even if that release has no new problems.
- Debt does not close when the original file was left out of the check.
- Invalid input returns a clear 400 error.

Build fake secrets by joining strings inside the tests, such as `"AKIA" + "A".repeat(16)`. A realistic key written out in full may be blocked by GitHub's push protection.

## Build order

1. Server setup, database connection, project routes and error handling
2. `secretScan` and its tests
3. `parseEnv`, environment routes, `envDrift` and tests
4. Check route, verdict and history
5. Overrides, release debt and tests
6. React pages
7. Manual test of the full workflow, README and screenshots

## Out of scope

Login and roles, GitHub repository import, API change checks, automatic fixes and email reminders.

## Known limitations

- It can miss unusual secrets and flag harmless text.
- It cannot tell whether a setting's value is correct.
- It only checks the code and settings the user provides.
- Owner names are typed in and not verified, because there is no login.
- Write order: there are no transactions, because a single MongoDB container is not a replica set. If the server fails partway, the check is left blocked and must be run again (D32). An override has the same shape: the debt is saved, then the check's verdict. See `DESIGN.md` section 8.
- A secret debt that lists more than 20 files cannot be closed by submitting them all, because a check takes at most 20 files (D10, D33). Files that were deleted can still be listed in `removedFiles`.

## Clarifications, risks and edge cases

Added in Phase 1. These settle points the sections above leave open. They do not change "My rules".

### Decisions (18 Dec 2026)

| # | Decision | Why |
|---|---|---|
| D1 | Env drift has one problem type for required settings: `missing_or_blank`. The env fingerprint uses project, target environment, `missing_or_blank` and the setting name. Env debt closes only when the same target environment is compared and the setting is present and not blank (or by D21, added later). | With separate "missing" and "blank" types, a setting that went from missing to blank would change fingerprint and wrongly close its debt. |
| D2 | An override creates the debt and the same check's verdict is worked out again and returned. In later checks, open debt with a matching fingerprint covers that finding. | Matches the Verdict section. The user sees "Passed with notes" straight away and does not override the same problem on every check. |
| D3 | Safe means no blocking findings and no open debt anywhere in the project. Made stricter by D34. | Same as the Verdict section. Simple to explain and strict. |
| D4 | A check request may include `removedFiles`, a list of file names the user says were deleted. Secret debt whose original file is on that list closes with reason `file_removed` if the secret is not found in any submitted file (refined by D22: every original file must be submitted or removed). No new route. | Without it, debt on a deleted or renamed file could never close and, once overdue, would block the project forever. **The app trusts the user's statement**, which is a known limitation. |
| D5 | A setting name seen for the first time in any environment is added to the project's settings as **required**. The user can mark it optional. | Safe by default. A forgotten setting blocks rather than slips through. |
| D6 | A due date is a calendar date (`YYYY-MM-DD`). Allowed: today to today + 3, both included. Debt is overdue once its due date has ended. "Today" is always worked out in IST (`Asia/Kolkata`), on the server. | Removes time-zone surprises. The server, not the browser, decides the date, so the user cannot bend it. |
| D7 | Secret severity. **Critical:** AWS access key ID, private key block, GitHub token, Stripe live secret key, Slack token. **High:** Google API key, and a hardcoded password. **Medium:** random-looking string. | Google API keys are High because some are meant to be public in browser code. A hardcoded password matches "a password written in the code" in the Severity table. |
| D8 | The password rule ignores empty values, obvious placeholders and references such as `process.env.DB_PASSWORD`. | These are not real secrets. Flagging them would teach users to ignore the tool. |
| D9 | Add `GET /api/checks/:id` (read only). `GET /api/projects/:id` returns the project with its environments (names and `isBlank` only). | The Result screen must survive a page refresh. Returning environments with the project avoids an extra route. |
| D10 | Limits: **20 files, 200 KB each, 1 MB total per check**. Too many files or a file over 200 KB returns 400; a request over 1 MB returns 413. Both use the standard error format. | Stops very large input from slowing or crashing the server. |
| D11 | Only Critical and High findings on the project's **latest** check can be overridden. Critical is always refused. Medium and Low cannot be overridden because they never block. | An override on an old check would describe code that may no longer exist. |
| D12 | The name "ReleaseGate" was searched on 18 Dec 2026. No product with that exact name was found. Similar names exist (for example `grgate`, "deployment gate" tools). The name is kept. | Spec asked for a name search before finalising. |
| D13 | Project names are unique, ignoring case and extra spaces ("Shop App", "shop app" and " Shop  App " are the same). A duplicate returns 409. | Two projects that look the same would split their checks and debt, and the user would not know which one is real. |
| D14 | `removedFiles` is only accepted when the check also submits at least one file. A file name cannot be in both the submitted files and `removedFiles`. Either mistake returns 400. | Without a submitted file, there is nothing to prove the secret is really gone from the remaining code. A file cannot be both submitted and deleted. |
| D15 | Every check needs a source and a target environment, and they must be different. | Env drift is a comparison. Comparing an environment with itself would always look clean and hide real gaps. |
| D16 | The password rule treats these values as placeholders and ignores them: `changeme`, `your-password`, `password-here`, `example`, `xxx`, and any value inside `< >` (such as `<your password>`). | These are obvious example values in templates and docs, not real secrets. |
| D17 | Masked preview: for a known key format, show the first 4 characters followed by `****`. For a password or random-looking string, show only `****`. | The first 4 characters of a known key are its public prefix (such as `AKIA`), which helps the user find it and reveals nothing secret. A password or random string has no safe prefix. |
| D18 | One piece of text gives only one finding, at its highest severity. When matches overlap on the same line (for example `password = "<AWS key>"` matches the AWS pattern, the password rule and the random-string check), only the most severe is kept: one Critical finding. The score counts it once. | Three findings for one secret would inflate the score and make the user fix the "same" thing three times. The highest severity is the one that decides what the team must do. |
| D19 | Marking a setting as optional does not, on its own, close its open debt. Env debt closes when the same target environment is compared and the setting is present and filled in (D1), or by D21. | Otherwise a team could close debt without fixing anything, just by flipping a setting to optional. |
| D20 | Placeholder passwords (D16) must match the **whole** value, ignoring case. `example` and `EXAMPLE` are ignored; `myexample99` is still reported. A value inside `< >` counts as a placeholder only when the whole value is wrapped in `< >`. | A partial match would let a real password hide by containing a placeholder word. |
| D21 | Env debt also closes, with `closeReason: "setting_removed"`, when both are true: (1) the setting is marked optional, and (2) the setting is not in any of the project's environments (not even blank). This happens during the next check against the same target environment, in the "close fixed debt first" step of rule 3. No new route. **The app trusts what the user enters**, as with `removedFiles` (D4). | Without it, debt on a setting the team truly no longer needs could only close by adding a dummy value, and once overdue would block every release. Requiring both conditions means marking optional alone is still not enough (D19). |

### Decisions from Phase 2 design (18 Dec 2026)

Details are in `docs/DESIGN.md`.

| # | Decision | Why |
|---|---|---|
| D22 | Secret debt `location` lists **every** file where the secret was found in the overridden check. The debt closes only if every one of those files was submitted or listed in `removedFiles`, and the secret is not found in any submitted file. `closeReason` is `file_removed` if at least one of those files was in `removedFiles`, otherwise `fixed`. This refines D4. | With only the first file stored, fixing that file while leaving the other one out of the check would wrongly close the debt. |
| D23 | Env drift gives a High `missing_or_blank` finding for **every setting marked required in the project** that is missing or blank in the target, even if it is not in the source environment. `optional_missing` (Low) is an optional setting in the source that is missing from the target. `extra_in_target` (Low) is a setting in the target that is not in the source. | A required setting is required wherever it was first seen. Checking only the source's names would let a required setting slip through when the source also lacks it. |
| D24 | Pure services receive "today" as an argument. API tests fake **only** `Date`, using `vi.useFakeTimers({ toFake: ['Date'] })`. All timers are never faked. | Controlled dates without real waiting. Faking every timer would break Mongoose and Supertest, which rely on real timers. |
| D25 | MongoDB runs in one Docker container with two databases: `releasegate_dev` (development) and `releasegate_test` (automated tests). No Atlas and no `mongodb-memory-server`. Ports (Phase 3): MongoDB on host port 27018 (27017 is used by another MongoDB on the development machine), the server on 4000, and the client dev server on 5180 with `strictPort` (5173 is used by another project). | One local setup that works offline, with tests kept apart from development data. Fixed, strict ports mean a check can never reach the wrong app by accident. |
| D26 | Status codes beyond 400, 404 and the duplicate-name 409: overriding a finding on an older check, or a problem that already has open debt, returns 409; a request over 1 MB returns 413; the database being unavailable returns 503. All use the standard error format. | These are conflicts with current state, not bad input, and 413 is the standard code for a request that is too large. |
| D27 | Each stored finding also has `fix` (fixed advice text for its type) and `covered` (open debt matches its fingerprint). A check also stores `blockingReasons`. | The Result screen can show what to do and why it is blocked after a refresh. None of these contain user data. |

### Decisions from Phase 4 (18 Dec 2026)

| # | Decision | Why |
|---|---|---|
| D28 | A private key block's masked preview is `****` only. This refines D17 for this one type: other known key formats still show their first 4 characters followed by `****`. | A private key always starts with `-----BEGIN`, so its first 4 characters are dashes. `----****` tells the user nothing. The type and the `BEGIN` line number already say what and where it is. |
| D29 | Env drift gives at most **one finding per setting**, at its highest severity. A required setting that is blank in the target and not in the source gives only High `missing_or_blank`, not also Low `extra_in_target`. | The same idea as D18 for secrets: two findings for one setting inflate the score and make the user deal with the "same" thing twice. The High one decides what the team must do. |
| D30 | Environment names are **case-insensitive** within a project. Each environment stores `nameKey` (trimmed, spaces collapsed, lowercased), with a unique index on `projectId + nameKey`. The typed `name` is kept for display. A PUT to `production` when `Production` exists replaces that environment in place (same id), and the display name becomes the form typed in that PUT. | "Production" and "production" are the same place to a person. Two environments that look alike would split comparisons and debt. Updating in place keeps env fingerprints, which use the id, stable. |
| D31 | Each server test run uses **its own database**, `releasegate_<random id>_test` (12 hex characters), made from the base name in `MONGODB_URI_TEST`. It is created when first used and dropped when the run ends, pass or fail. The `_test` guard is checked on the base name, on the run's name before connecting, and again before dropping. No retries or longer timeouts. | Two runs, or a run and a dev server, shared `releasegate_test` and changed each other's data, causing random failures in items 3 and 4. A database per run removes the cause instead of hiding it. |
| D32 | A check that closes debts is saved as **blocked** first, with the reason "Check did not finish. Run it again.". Then the debts are closed, and the check's real verdict is worked out from the debts still open in the database and saved last. A check that closes nothing is written once. | There are no transactions. With the verdict saved first, a failure before the debts closed could leave a check saying "safe" while its debts were still open. Now a failure between any two writes leaves the check blocked, and running it again finishes the job. |
| D33 | When a check finds an open secret debt's fingerprint in a file the debt does not list, that file is added to the debt's `location`. This refines D22: "every file" means every file where the secret has been found since the override. | With only the original files listed, a secret moved from `a.js` to `b.js` could have its debt closed by a check that submitted only the clean `a.js`, while `b.js` still leaked. |
| D34 | There are **five verdicts**, checked in this order: Blocked, Blocked by debt, Incomplete, Passed with notes, Safe. Safe needs all three checks to have run and found nothing. Replaces "Released with debt" and tightens D3. | A check with no code said "Safe" although no code was scanned. The most serious answer comes first, so Incomplete never hides a block. Incomplete comes before Passed with notes, because "passed" would be wrong when one check never ran. |
| D35 | A **Medium or Low** finding can be **marked as expected**. It must be on the latest check. The project remembers its fingerprint, so later checks show it as expected too. An expected finding stays visible but does not count in the score or the verdict. It can be undone. Critical and High are refused. | An extra setting in one environment is often on purpose. Without this, a project with one could never be Safe again, and people would stop reading the notes. High problems already have overrides, with an owner and a due date, so this can't be used to get around them. |
| D36 | The scan also reports a password inside a connection URL and an unquoted password in a config file (**High**), and a value next to a name such as `apiKey`, `token` or `secret` (**Medium**). Extends D7. Placeholders and environment references are ignored. | A review showed that these common leaks passed unnoticed. The key rule is only Medium, because a name is a hint and not proof. |
| D37 | The scan also reports a literal that stands in for an environment variable and a key passed straight to `jwt.sign` or `jwt.verify` (**High**), and a Bearer token or an all-letter team secret (**Medium**). A label that only mentions a password or key is ignored. | These are common in Node apps, and the app was flagging its own labels. |
| D38 | A project, environment, setting or file name, an owner or a reason that holds a Critical or High secret is refused with 400, without echoing it. | This text is saved and shown again, so it could store a secret the scanner is meant to keep out. |

### Data model additions caused by these decisions

- `projects`: add `nameKey` (lowercased, trimmed, spaces collapsed), unique, needed by D13.
- `environments`: add `nameKey` (same rule), unique together with `projectId`, needed by D30.
- `checks`: add `filesRemoved` (file names only), needed by D4, and `blockingReasons`, needed by D27.
- Findings: add `fix` and `covered` (D27), and `expected` (D35).
- `checks`: add `debtCounts` `{ open, overdue }`, so an old check keeps the numbers it was judged on (D34).
- `projects`: add `expectedFingerprints` (D35). A fingerprint never reveals the secret.
- `debts`: add `findingType` and `closeReason`: `fixed`, `file_removed` (D4, D22) or `setting_removed` (D21). Secret debt `location` is `{ files: [{ file, line }] }` (D22). Env debt `location` is `{ targetEnvId, setting }`.
- `debts`: a unique index on `projectId + fingerprint` for open debts only, so a problem can never have two open debts.
- Overdue is not stored. It is worked out from `status: open` and `dueDate` (D6), so it can never go stale.

### Risks

- **False positives and negatives:** the random-string check and the password rule are guesses. Medium findings never block, so a false positive costs only attention.
- **A client that sends `.env` values anyway:** the browser removes values, but the server cannot see the browser. The server rejects any environment key field other than `name` and `isBlank`.
- **Trusted statements:** `removedFiles`, a setting marked optional and removed from every environment (D21), and owner names are typed by the user and not verified (D4, D21, no login). A team could close debt this way while their real system still needs the setting. D14 narrows the risk: a removed file only closes debt when at least one other file is submitted and the secret is not in any of them.
- **Fingerprint key:** if `FINGERPRINT_KEY` changes, old secret fingerprints no longer match, and their debt cannot close by a match. The key must stay the same for a project's lifetime.
- **Time:** overdue rules depend on the date. Tests use a controlled date, never real waiting.

### Edge cases

- A private key block spanning many lines is reported once, on its `BEGIN` line.
- The same secret in two files gives two findings with one fingerprint, so one override creates one debt. Its location lists both files (D22). Fixing one file and submitting only that file keeps the debt open.
- A secret moved to another file keeps the same fingerprint, so its debt stays open.
- A check with no files is allowed. It can be Blocked, Blocked by debt or Incomplete, never Safe (D34). Secret debt cannot close by "fixed" in it, because no original file was included, and it cannot use `removedFiles` (D14).
- A file name that appears in both the submitted files and `removedFiles` is rejected with a 400 error (D14).
- A project name that differs from an existing one only by case or spaces is a duplicate (D13).
- A check whose source and target are the same environment is rejected (D15).
- A setting that is optional but still present as blank in any environment counts as "in" that environment, so its debt stays open (D21).
- Overdue env debt can be cleared by D21 in the same check that would otherwise be blocked by it, because closing happens first (rule 3).
- A `.env` file pasted as a code file is scanned like any other code. Its values are then in the scanned text, but they are still never stored. Only masked previews are kept.
- A problem fixed and later found again is a new problem. Its old debt is closed, so it can be overridden again with a new 3-day limit.
- A check run while debt is overdue first closes any debt it fixes. Only then does it look for overdue debt (rule 3).
