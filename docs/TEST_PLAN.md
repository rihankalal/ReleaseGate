# ReleaseGate: test plan

## 1. The problem in my own words

Students and small teams release software without a DevOps or security person. Two mistakes slip through most often: a secret (API key, private key, password) left in the code, and a setting that exists in development but is missing or empty in production. Sometimes the team notices and releases anyway, promising to fix it later, and then forgets.

ReleaseGate checks a release before it goes live. It scans pasted or uploaded code for secrets and compares the setting names of two environments. It then gives one of five verdicts: **Blocked**, **Blocked by debt**, **Incomplete**, **Passed with notes** or **Safe**. When a team accepts a risk, ReleaseGate records it as debt with an owner, a reason and a due date, and keeps watching until the problem is really fixed. Overdue debt blocks every new release.

**Users:** students and small teams with no dedicated DevOps or security person. There is no login.

**In scope:** projects, environments, secret scan, env drift, verdict and score, overrides, release debt, check history, five screens. **Out of scope:** see `SPEC.md`.

## 2. How to read this plan

- **Auto (unit):** an automated test of a pure function, with no database.
- **Auto (API):** an automated test through HTTP with Supertest, against a separate test database.
- **Manual:** a person follows the steps and records what they see.
- `D1`–`D35` refer to decisions in `SPEC.md` → "Clarifications, risks and edge cases". The design is in `DESIGN.md`.
- IDs never change once written. Criteria added later get the next free number and sit in their topic's table, so numbers are not always in order.
- Status starts empty. In Phase 5 each criterion gets **Pass** or **Fail** and a pointer to its evidence. A name in `code` is a test file in `server/tests` or `client/src`. "Browser run" is explained in section 7.

## 3. Acceptance criteria

### Projects

| ID | Criterion | How checked | Status |
|---|---|---|---|
| AC-1 | `POST /api/projects` with a valid name creates a project and returns 201 with its id, name and empty settings. | Auto (API) | Pass: `projects` |
| AC-2 | A missing, empty or whitespace-only name returns 400 with `field: "name"`. | Auto (API) | Pass: `projects` |
| AC-3 | `GET /api/projects` lists projects. With none, it returns an empty list, not an error. | Auto (API) | Pass: `projects` |
| AC-4 | `GET /api/projects/:id` returns the project, its settings and its environments. Environments contain only setting names and `isBlank`. | Auto (API) | Pass: `projects` |
| AC-5 | `PUT /api/projects/:id/settings` marks settings required or optional. An unknown setting name returns 400. | Auto (API) | Pass: `projects` |
| AC-60 | A project name that matches an existing one, ignoring case and extra spaces, returns 409 (D13). | Auto (API) | Pass: `projects` |

### Environments and `parseEnv`

| ID | Criterion | How checked | Status |
|---|---|---|---|
| AC-6 | `parseEnv` handles comments, blank lines, single and double quotes, and values containing `=`. It returns only `{ name, isBlank }` for each setting. | Auto (unit) | Pass: `parseEnv` |
| AC-7 | `parseEnv` reports malformed lines (no `=`, invalid name) and does not include them. | Auto (unit) | Pass: `parseEnv` |
| AC-8 | `PUT /api/projects/:id/environments/:name` creates an environment. A second call with the same name replaces it and does not create a duplicate. Names are case-insensitive: `production` replaces `Production`, with the same id (D30). | Auto (API) | Pass: `environments` |
| AC-9 | The server rejects an environment key with any field other than `name` and `isBlank` (for example `value`) with 400. The error response does not contain the value, and nothing is saved. | Auto (API) | Pass: `environments` |
| AC-10 | A setting name seen for the first time is added to the project's settings as required (D5). | Auto (API) | Pass: `environments` |
| AC-11 | When a user pastes a `.env`, the request sent by the browser contains no values. | Manual (browser network tab) | Pass: browser run (every request body read) |

### Secret scan

| ID | Criterion | How checked | Status |
|---|---|---|---|
| AC-12 | Each Critical pattern finds a fake secret: AWS access key ID, private key block, GitHub token, Stripe live secret key, Slack token (D7). | Auto (unit) | Pass: `secretScan` |
| AC-13 | A Google API key and a hardcoded password are found as High (D7). | Auto (unit) | Pass: `secretScan` |
| AC-14 | The password rule ignores empty values, references such as `process.env.DB_PASSWORD`, and the placeholders `changeme`, `your-password`, `password-here`, `example`, `xxx` and any value wrapped in `< >` (D8, D16). A placeholder must match the whole value, ignoring case: `example` and `EXAMPLE` are ignored, but `myexample99` is still reported (D20). | Auto (unit) | Pass: `secretScan` |
| AC-15 | A random-looking string is found as Medium. | Auto (unit) | Pass: `secretScan` |
| AC-16 | Normal code with no secrets produces no findings. | Auto (unit) | Pass: `secretScan` |
| AC-17 | Each finding reports the correct file name and line number. A private key block is reported on its `BEGIN` line. | Auto (unit) | Pass: `secretScan` |
| AC-18 | Each finding has a masked preview and a fix. A known key shows its first 4 characters then `****`; a password or random-looking string shows only `****` (D17). A private key shows only `****` (D28). The full secret never appears in the API response or the database. | Auto (unit + API) + Manual (database inspection) | Pass: `checks`, `secretScan` (raw database read) |
| AC-19 | The same secret in two files gives the same fingerprint. | Auto (unit) | Pass: `secretScan` |
| AC-64 | One piece of text gives only one finding, at its highest severity. `password = "<fake AWS key>"` gives one Critical finding, not a Critical, a High and a Medium, and the score counts it once (D18). | Auto (unit) | Pass: `secretScan` |

### Env drift

| ID | Criterion | How checked | Status |
|---|---|---|---|
| AC-20 | A setting marked required in the project that is missing from the target, or blank in it, gives one High finding of type `missing_or_blank` (D1, D23). | Auto (unit) | Pass: `envDrift` |
| AC-69 | A setting marked required in the project that is in neither the source nor the target still gives a High `missing_or_blank` finding (D23). | Auto (unit) | Pass: `envDrift` |
| AC-21 | An optional setting in the source that is missing from the target gives a Low `optional_missing` finding. A setting in the target that is not in the source gives a Low `extra_in_target` finding (D23). Each setting gives at most one finding, at its highest severity (D29). | Auto (unit) | Pass: `envDrift` |
| AC-22 | The env fingerprint is the same for the same project, target environment, type and setting name, and different if any of these changes. | Auto (unit) | Pass: `envDrift` |

### Check, score and verdict

| ID | Criterion | How checked | Status |
|---|---|---|---|
| AC-23 | The score is the total points (40 / 25 / 10 / 3), capped at 100. | Auto (unit) | Pass: `verdict` |
| AC-24 | A Critical or High finding with no open debt covering it gives **Blocked**. | Auto (unit) | Pass: `verdict` |
| AC-25 | Missing and blank required settings block the release. | Auto (API) | Pass: `checks` |
| AC-26 | Not blocked, code was scanned, and the project has open debt, gives **Passed with notes** (D34). | Auto (unit) | Pass: `verdict` |
| AC-27 | All three checks ran, with no findings and no open debt, gives **Safe** (D34). | Auto (unit) | Pass: `verdict`, `checks` |
| AC-28 | `POST /api/projects/:id/checks` saves the check with files checked, files removed, findings, score and verdict. It stores no raw code. | Auto (API) + Manual (database inspection) | Pass: `checks` (raw database read) |
| AC-29 | `GET /api/projects/:id/checks` returns history, newest first. `GET /api/checks/:id` returns one check (D9). | Auto (API) | Pass: `checkHistory` |
| AC-30 | Raw code and `.env` values never appear in server logs. | Manual (read logs during the main workflow) | Pass: browser run (server log read) |
| AC-72 | The verdict is one of five, by the order in D34. No code uploaded is **Incomplete** unless something blocks, and is never Safe. | Auto (unit + API) | Pass: `verdict`, `checks`, `verdicts`, `components` |
| AC-73 | Each check returns the result of the secret scan, env drift and release debt: a status and a count. The Result screen shows them as three cards with a link to the details. | Auto (unit + API) + Manual | Pass: `verdict`, `checks`, `components`, browser run |
| AC-74 | A Medium or Low finding on the latest check can be marked as expected and undone. It then does not count in the score or verdict, also in later checks. Critical and High are refused (D35). | Auto (API) + Manual | Pass: `expected`, `components`, browser run |
| AC-75 | A password in a connection URL or an unquoted password in a config file is High. A value beside a name such as `apiKey` or `token` is Medium (D36). | Auto (unit) | Pass: `secretScanMore` |
| AC-76 | An environment-variable fallback and a literal jwt key are High. A Bearer token and an all-letter team secret are Medium. Labels and the app's own source give no finding (D37). | Auto (unit) | Pass: `secretScanUse`, `ownCode` |
| AC-77 | A secret typed into a name, owner or reason is refused with 400 and not echoed (D38). | Auto (API) | Pass: `refuseSecrets` |
| AC-78 | More than 300 requests a minute from one address get 429, and API answers carry security headers. | Auto (API) | Pass: `rateLimit` |
| AC-63 | A check without a source or target environment returns 400. A check whose source and target are the same environment returns 400 (D15), including the same id in different letter case (D30). | Auto (API) | Pass: `checks` |

### Overrides and release debt

All date tests use a controlled "today", never real waiting.

| ID | Criterion | How checked | Status |
|---|---|---|---|
| AC-31 | Overriding a Critical finding is refused with a clear message. No debt is created. | Auto (API) | Pass: `overrides` |
| AC-32 | Overriding a Medium or Low finding is refused (D11). | Auto (API) | Pass: `overrides` |
| AC-33 | An override needs an owner, a reason and a due date. Each missing field returns 400 with that field named. | Auto (API) | Pass: `overrides` |
| AC-34 | A due date before today, or more than 3 days after today (IST), is rejected. Today and today + 3 are accepted (D6). | Auto (unit + API) | Pass: `debtRules`, `overrides` |
| AC-35 | Only a finding on the project's latest check can be overridden. A finding on an older check returns 409 (D11, D26). | Auto (API) | Pass: `overrides` |
| AC-36 | A problem with open debt cannot be overridden again. It returns 409 (D26). | Auto (API) | Pass: `models`, `overrides` |
| AC-37 | A valid override creates debt, works out the same check's verdict again and returns it (D2). | Auto (API) | Pass: `overrides` |
| AC-38 | In a later check, open debt with a matching fingerprint covers the finding, so it does not block (D2). A Critical finding is never covered: with a matching open debt it still gives Blocked. | Auto (API) | Pass: `checks`, `debtClosing` |
| AC-39 | Secret debt closes (`fixed`) when every file where the secret was found is in the new check and the secret is not found in any submitted file (D22). | Auto (API) | Pass: `debtClosing` |
| AC-40 | Secret debt does **not** close when its original file was left out of the check. | Auto (API) | Pass: `debtClosing` |
| AC-68 | A secret found in two files gets one debt listing both files. In a later check where only one file is fixed and only that file is submitted, the debt stays open (D22). | Auto (API) | Pass: `debtClosing` |
| AC-41 | Secret debt closes (`file_removed`) when each of its files is either submitted or in `removedFiles`, at least one is in `removedFiles`, at least one file is submitted, and the secret is not found in any submitted file (D4, D22). | Auto (API) | Pass: `debtClosing` |
| AC-61 | A check with `removedFiles` but no submitted files returns 400, and no debt closes (D14). | Auto (API) | Pass: `checks`, `debtClosing` |
| AC-62 | A check where a file name is in both the submitted files and `removedFiles` returns 400, and no debt closes (D14). | Auto (API) | Pass: `checks`, `debtClosing` |
| AC-42 | Env debt closes when the same target environment is compared and the setting is present and filled. It stays open for a different target environment, or if the setting is still blank (D1). | Auto (API) | Pass: `debtClosing` |
| AC-65 | Marking a setting as optional does not close its open debt. The debt closes only when the same target environment is compared and the setting is present and filled in, or by AC-66 (D19). | Auto (API) | Pass: `debtClosing` |
| AC-66 | Env debt closes with reason `setting_removed` during the next check against the same target environment, when the setting is marked optional and is not in any of the project's environments (D21). | Auto (API) | Pass: `debtClosing` |
| AC-67 | Env debt stays open when the setting is marked optional but is still in any of the project's environments, including as a blank value (D21). | Auto (API) | Pass: `debtClosing` |
| AC-43 | Overdue debt blocks a new release, even if that release has no new problems. The verdict is **Blocked by debt** (D34). | Auto (API) | Pass: `checks`, `debtClosing`, `demoSeed` |
| AC-44 | A check that fixes overdue debt closes it first and is not blocked by it. | Auto (API) | Pass: `debtClosing` |
| AC-45 | A problem that was fixed and returns is a new problem and can be overridden again. | Auto (API) | Pass: `debtClosing` |
| AC-46 | `GET /api/projects/:id/debts` lists open, overdue and closed debt, with closing date and reason (`fixed`, `file_removed` or `setting_removed`). | Auto (API) | Pass: `debtList` |
| AC-47 | The seed script creates a demo project with overdue debt, and running it twice does not create duplicates. | Auto (API) + Manual (run the script) | Pass: `demoSeed`; script run by the user |
| AC-70 | If the server fails while closing debt or before the final verdict is saved, the check is left **Blocked** with "Check did not finish. Run it again.". Running it again gives the correct verdict (D32). If it fails after an override's debt is saved, the check stays **Blocked**. | Auto (API) | Pass: `debtClosing`, `overrides` |
| AC-71 | When a later check finds an open debt's secret in a new file, that file is added to the debt, and the debt does not close until the new file is also covered (D33). | Auto (API) | Pass: `debtClosing` |

### Validation and errors

| ID | Criterion | How checked | Status |
|---|---|---|---|
| AC-48 | Every error uses `{ "error": { "message": "...", "field": "..." } }`. | Auto (API) | Pass: `projects` |
| AC-49 | An invalid id returns 400. A valid but unknown id returns 404. | Auto (API) | Pass: `checkHistory`, `projects` |
| AC-50 | Limits: 20 files, 200 KB each, 1 MB total per check. More than 20 files or a file over 200 KB returns 400. A request over 1 MB returns 413, including several files each under 200 KB that together pass 1 MB. Both use the standard error format (D10, D26). | Auto (API) | Pass: `checks`, `projects` |
| AC-51 | An unknown route returns 404 in the standard format. | Auto (API) | Pass: `projects` |
| AC-52 | With the database stopped, the API returns a clear error (no stack trace) and the server keeps running. | Manual | Pass: `errorHandler`; database connection cut while running, see section 7 |

### Screens

| ID | Criterion | How checked | Status |
|---|---|---|---|
| AC-53 | The Projects, Project, Environments, Result and Debt and history screens can all be reached and do their job. | Manual | Pass: browser run |
| AC-54 | Each screen shows a loading state, an empty state and an error state. | Manual | Pass: browser run |
| AC-55 | Each screen is readable and usable at phone width (375 px, and 390 px after the redesign) and laptop width (1280 px). | Manual | Pass: browser run (no sideways scroll) and screenshots looked at |
| AC-56 | Code can be pasted or uploaded. Uploaded files are read in the browser and sent as text. | Manual | Pass: browser run |

### Process

| ID | Criterion | How checked | Status |
|---|---|---|---|
| AC-57 | Automated tests use a test database separate from `releasegate_dev`, in the Docker MongoDB container (D25): each run gets its own `releasegate_<random id>_test`, dropped when the run ends (D31, checked by `testDatabase.test.js`). Dates are controlled by passing "today" in or by faking only `Date` with `vi.useFakeTimers({ toFake: ['Date'] })`. All timers are never faked (D24). | Review of test setup | Pass: `testDatabase`, and setup reviewed |
| AC-58 | All automated tests pass with one command. | Run test command | Pass: `npm test`, in a fresh clone |
| AC-59 | No real secret is in the files or Git history. | Manual (search before submitting) | Pass: files and full Git history searched for key patterns and `.env` files |

## 4. Main workflow (manual)

| ID | Step | Expected | Status |
|---|---|---|---|
| MW-1 | Create "Shop App". Add Development and Production environments. `DB_URL` is in Development only. | Project appears. `DB_URL` is required by default (D5). | Pass: browser run |
| MW-2 | Run a check with a fake leaked AWS key in a file, Development → Production. | **Blocked**: one Critical (key) and one High (`DB_URL` missing_or_blank). | Pass: browser run |
| MW-3 | Try to override the leaked key. | Refused, because it is Critical. | Pass: browser run |
| MW-4 | Remove the key and check again. Override `DB_URL` with an owner, a reason and a due date within 3 days. | Check is Blocked by `DB_URL` until the override. After it, **Passed with notes**. | Pass: browser run |
| MW-5 | Open the demo project (from the seed script) and run a check. | **Blocked by debt**. With no code uploaded too, because a block comes before Incomplete. | Pass: browser run |
| MW-6 | Back in Shop App, add `DB_URL` to Production and check again, with a code file. | `DB_URL` debt closes. Verdict is **Safe**. | Pass: browser run |

## 5. Bad input to try in Phase 5

Empty forms; invalid and unknown ids; very large text; more than 20 files; duplicate environment names; duplicate project names; malformed `.env` lines; a key object with a `value` field; due dates in the past and more than 3 days ahead; a file in both the submitted files and `removedFiles`; `removedFiles` with no submitted files; a check with no source environment, or with the same source and target; a password set to a placeholder; the database stopped.

## 6. Bug log

| # | Found in | Steps | Expected | Actual | Severity | Status |
|---|---|---|---|---|---|---|
| 1 | Code review, item 5 | Server fails while closing debt, then a High finding on that unfinished check is overridden | Refused | The check became Released with debt | High | Fixed, tested |
| 2 | Reading the check form | Paste code, then press Run check without adding it to the list | Code is checked | Code was skipped and the result could be Safe | High | Fixed, in the browser run |
| 3 | Reading the check form | Upload `index.js` from two folders | Both checked, or a warning | The second silently replaced the first | Medium | Fixed with a warning, in the browser run |
| 4 | Code review, item 6 | Run a check with no files | Result says no code was scanned | Safe, with no mention of it | High | Fixed, in the browser run |
| 5 | Code review, item 6 | Choose a `.env` file in the code file picker | Refused | Its values were sent to the server (never stored) | Medium | Fixed, in the browser run |
| 6 | Used by hand | Open a Safe result | The raised gate stays inside the verdict panel | The gate covered the project name above it, and the heading below the yellow note had no space | Low | Fixed, the browser run now checks the gate position |
| 7 | Used by hand | Run a check with no code and one Low finding | Not called safe, because the secret scan never ran | The verdict was Safe, with a note | High | Fixed: five verdicts (D34), tested |
| 8 | Browser run, redesign | In the override form, fill Owner with spaces and press the button | Both errors show | Leaving the field showed its error, which moved the button away from the click, so nothing happened | Medium | Fixed: the error takes the hint's place, in the browser run |
| 9 | Code review, redesign | Choose `prod.env` as a code file | Refused, like `.env` | Its values would have been sent (never stored) | Medium | Fixed, tested |
| 10 | Code review, redesign | Override one finding and mark another as expected at the same moment | Both are kept | The slower save could undo the other, leaving the check Blocked with its debt open | Medium | Fixed: a save needs the version it started from, tested |
| 11 | Strict review | Scan `mongodb://user:password@host`, an unquoted YAML password, or a repetitive `apiKey` | Reported | All three passed unnoticed | High | Fixed (D36), tested |

## 7. Phase 5 results (18 Dec 2026)

Run again after the redesign. All 74 criteria of that day and all 6 workflow steps pass. AC-75 to AC-78 were added after the review on 19 Dec.

- **Automated:** 406 server tests and 105 client tests (335 and 92 before the review fixes of 19 Dec).
- **Browser run:** a script (now `e2e/`, run with `npm run test:e2e`) served the built client and the server on a throwaway `_test` database, and used them in headless Chrome at 1280 px and 390 px (375 px before the UI polish). It did MW-1 to MW-6 and checked AC-11, AC-30, AC-53 to AC-56, AC-73 and AC-74.
- **Accessibility:** axe-core found no problems against WCAG 2.2 A and AA on any screen at both sizes, contrast included. With the keyboard only, the run created a project and two environments, ran a check and overrode a problem. Tab reached every control on all five screens, each one showed a focus ring, and the Run check bar never covered it. No real screen reader was used.
- **Still to do:** A person should still look at the screens once.
- **One unexplained failure:** after fix 6, one browser run stopped when a click timed out on the Demo project screen. The next 8 runs passed and the cause was not found.
- **Database stopped (AC-52):** the connection to MongoDB was cut while the server ran. Reads, writes and the health route returned 503 "Database unavailable" in the standard format. The first request after the cut took 5 seconds to fail, and later ones failed at once. The server kept running and worked again when the connection returned.
- **Bad input (section 5):** every item is covered by the automated tests or the browser run.
