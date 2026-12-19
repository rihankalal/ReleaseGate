# ReleaseGate: design

Phase 2. Written 18 Dec 2026. Decisions `D1`–`D35` are in `SPEC.md` → "Clarifications, risks and edge cases". Criteria `AC-n` are in `TEST_PLAN.md`.

Status: approved 18 Dec 2026, with the user's changes D22–D27. The explanation gate was dropped at the user's request.

## 1. The big picture

```text
Browser (React)                 Server (Express)                         MongoDB (Docker)
───────────────                 ────────────────                         ────────────────
parseEnv removes values ──┐
pasted/uploaded code ─────┼──►  route → validate → controller ──►        projects
                          │                         │                    environments
show verdict, findings ◄──┘                         ▼                    checks
                                pure services: secretScan,               debts
                                envDrift, score, verdict
                                debt service (uses the database)
```

There are three layers, and each has one job:

- **Routes and controllers** read the request, call services and send the response. Only this layer knows about HTTP.
- **Pure services** (`secretScan`, `envDrift`, `score`, `verdict`, due-date check) take plain data and return plain data. They use no database, no Express and no clock: "today" is passed in. That is why they can be unit tested without a database.
- **The debt service and the Mongoose models** are the only parts that read or write MongoDB.

## 2. Data model

| Collection | Fields | Notes |
|---|---|---|
| `projects` | `name`, `nameKey`, `settings [{ name, required }]`, `expectedFingerprints [text]` | `nameKey` is the name lowercased, trimmed, with spaces collapsed. A unique index on it gives 409 for duplicates (D13). |
| `environments` | `projectId`, `name`, `nameKey`, `keys [{ name, isBlank }]` | `nameKey` is the name lowercased, trimmed, with spaces collapsed. Unique on `projectId + nameKey`, so names are case-insensitive and `name` keeps the typed form for display (D30). A PUT **updates in place**, so the id never changes. Env fingerprints use the id. Keys are stored with `strict: 'throw'`: any field other than `name` and `isBlank` is refused. |
| `checks` | `projectId`, `sourceEnvId`, `targetEnvId`, `filesChecked [names]`, `filesRemoved [names]`, `findings [...]`, `score`, `debtCounts { open, overdue }`, `verdict`, `blockingReasons [text]`, `createdAt` | Findings are stored inside the check, so each finding has its own `_id` that an override points to. |
| `debts` | `projectId`, `checkId`, `findingType`, `fingerprint`, `location`, `severity`, `owner`, `reason`, `dueDate`, `status`, `closeReason`, `closedAt` | `status` is `open` or `closed`. `dueDate` is a `"YYYY-MM-DD"` string. A unique index on `projectId + fingerprint`, limited to open debts, enforces "cannot override again" (AC-36). |

**One finding**

- Secret: `{ _id, kind: "secret", type, severity, file, line, masked, fingerprint, fix, covered, expected }`
- Env: `{ _id, kind: "env", type, severity, setting, fingerprint, fix, covered, expected }`

`fix` is fixed advice text looked up from the type. `covered` means open debt matches this finding's fingerprint and the finding is not Critical. `expected` means the project has marked this Medium or Low finding as expected (D35). None of them holds user data (D27). The finding sub-schema uses `strict: 'throw'`, so an unexpected field (such as a raw value) fails the save instead of being dropped quietly.

**Debt `location`**

An explicit sub-schema with `strict: 'throw'`, not `Mixed`. A validator requires exactly one of the two shapes:

- Secret: `{ files: [{ file, line }] }`, **every file** where the secret was found in the check that was overridden (D22), plus any file where a later check finds it (D33). Each file appears once, at its first line. The list is not empty.
- Env: `{ targetEnvId, setting }`.

**Overdue is never stored.** It is `status = open` and `dueDate < today`. Both are `YYYY-MM-DD` strings, so a plain string comparison is correct.

## 3. Services

### `secretScan(files, fingerprintKey)` returns findings

1. Run each pattern over the **whole file text**. The line number is 1 plus the number of line breaks before the match. A multi-line private key block is matched once and reported on its `BEGIN` line (AC-17).
2. Patterns live in one table: type, severity, how to recognise it, mask style, fix text.
   - **Critical:** AWS access key ID (`AKIA` + 16), private key block, GitHub token (`ghp_` and similar), Stripe live key (`sk_live_`), Slack token (`xox…`).
   - **Also High (D36):** a password inside a connection URL, and an unquoted password in a config file (YAML, properties, ini, toml, shell, Dockerfile).
   - **Also Medium (D36):** a value written next to a name such as `apiKey`, `token` or `secret`.
   - **From how it is used (D37):** an environment-variable fallback and a literal jwt key (High), and a Bearer token (Medium). Saved names and reasons are scanned too and refused (D38). The API limits each address and sends security headers.
   - **High:** Google API key (`AIza` + 35). Password: a name such as `password` or `pwd`, then `=` or `:`, then a **quoted literal**, so `process.env.X` is never matched. Empty values and whole-value placeholders, ignoring case, are dropped (D16, D20).
   - **Medium:** a quoted string of 20 or more characters that looks random, judged by a simple randomness score. The threshold is a named constant.
3. **One finding per piece of text (D18):** each match knows where it starts and ends. If two matches overlap, keep only the more severe one.
4. **Fingerprint:** HMAC-SHA256 of `type + ":" + value` with `FINGERPRINT_KEY`. The same secret in two files gives the same fingerprint (AC-19).
5. **Mask (D17):** known key → first 4 characters + `****`. Password or random string → `****`. The raw value is used for steps 4 and 5, then dropped.

### `envDrift(projectId, settings, sourceEnv, targetEnv)` returns findings (D23)

| Finding | When | Severity |
|---|---|---|
| `missing_or_blank` | A setting marked **required in the project** is missing from the target or blank in it, whether or not it is in the source | High |
| `optional_missing` | A setting in the **source**, marked optional, is missing from the target | Low |
| `extra_in_target` | A setting in the **target** that is not in the **source** | Low |

Fingerprint: `projectId + targetEnvId + type + settingName`. This is a readable string, because it contains nothing secret.

Each setting gives at most one finding, at its highest severity (D29). A setting name not in the project's settings is treated as required (D5).

`isInAnyEnvironment(settingName, environments)` is true if any environment has the setting, blank included. The debt service uses it for D21 (`setting_removed`).

### `score(findings)`

Adds 40 / 25 / 10 / 3 for each finding, capped at 100. Covered findings still count: the score describes risk, not debt. Expected findings do not count (D35).

### The verdict (D34)

Three small pure functions in `verdict.js`:

1. `checkResults({ findings, filesChecked, debtCounts })` gives the status and count of each check: `secretScan`, `envDrift` and `releaseDebt`. A status is `failed`, `skipped`, `notes` or `passed`.
2. `decideVerdict(results)` turns the three statuses into one verdict. The first rule that matches wins:

   | Rule | Verdict |
   |---|---|
   | Secret scan or env drift failed | `blocked` |
   | Release debt failed (something is overdue) | `blocked_by_debt` |
   | Any check was skipped | `incomplete` |
   | Any check has notes | `passed_with_notes` |
   | All three passed | `safe` |

3. `judge(check, openDebts, today)` puts it together: `score`, `debtCounts`, `verdict` and `blockingReasons`.

The API adds `results` to each check when it is read, so the three cards and the verdict always come from the same function.

`blockingReasons` is a list so the Result screen can show why without working it out again. The reasons are:

- A secret: "AWS access key ID in app.js line 4".
- An env problem: "DB_URL is missing or blank in the target".
- Overdue debt, oldest due date first: "Overdue debt: DB_URL (due 2026-12-19)", or for a secret "Overdue debt: AWS access key ID in app.js and 1 more (due 2026-12-19)".

### `markCovered(findings, openDebts)`

Returns new finding objects with `covered = true` when an open debt has the same fingerprint **and the finding is not Critical**. Critical can never be overridden (AC-31), so it is never covered and always blocks, even if a debt with its fingerprint somehow exists.

### `markExpected(findings, expectedFingerprints)`

Returns new finding objects with `expected = true` when the project has marked that fingerprint **and the finding is Medium or Low** (D35). So a stored fingerprint can never hide a problem that blocks.

### `isDueDateAllowed(dueDate, today)`

True when `dueDate` is a real calendar date and `today ≤ dueDate ≤ today + 3 days` (D6). `2027-02-30` is refused.

### Debt: `debtRules.js` and `debt.js`

- `debtRules.js` is pure: `isDueDateAllowed`, `overrideRefusal`, `locationFor` (D22), `newFilesFor` (D33) and `closeReasonFor` (the table in Flow B step 4).
- `debt.js` is the only service that writes debts. It owns the write order in section 8: `saveCheck` for a check and `createDebt` for an override. Both finish with the same step, which works out the verdict from the debts open in the database.

### `todayIST()` (`services/clock.js`)

The only place the server reads the clock. It returns today's date in IST (`Asia/Kolkata`) as `YYYY-MM-DD`, using `Intl.DateTimeFormat('en-CA')`. Controllers call it and pass the result to the pure services (D24).

### Fingerprint key

`createApp({ fingerprintKey })` throws if the key is missing or blank, and keeps it in `app.locals`. `server.js` passes `FINGERPRINT_KEY` from the server settings. The check controller hands it to `secretScan`. Tests use one fixed, fake key through `testApp()`.

## 4. Data flows

### Flow A: Save an environment

1. The user pastes a `.env`. `parseEnv` runs **in the browser** and returns `{ keys: [{ name, isBlank }], errors: [{ line, message }], warnings: [{ line, message }] }`. Values never leave it (AC-6, AC-7, AC-11).
   - `errors` are lines left out: no `=`, an invalid name, an unclosed quote, or text after a closing quote.
   - `warnings` are lines used anyway: a repeated name uses the **last** occurrence, with the warning "listed twice; the last one is used".
   - A `#` starts a comment only after whitespace in an unquoted value, or after a closing quote.
   - Messages never contain a value or the text of a line.
2. The browser sends `PUT /api/projects/:id/environments/:name` with the keys only.
3. The server rejects any key field other than `name` and `isBlank` with 400, and the error never echoes what was sent (AC-9).
4. Any setting name the project has not seen before is added to its settings as **required** (D5). This is written **before** the environment, so a failure between the two writes leaves an extra required setting (which blocks) rather than an unrequired one.
5. The environment is found by `projectId + nameKey` (D30): updated in place (200) or created (201).

### Flow B: Run a check

Request: `POST /api/projects/:id/checks` with `{ sourceEnvId, targetEnvId, files: [{ name, content }], removedFiles: [names] }`.

```mermaid
flowchart TD
    A["POST /api/projects/:id/checks"] --> B{"1. Validate input"}
    B -- "fails" --> X["400 / 404 / 413 error<br/>nothing saved, no debt closes"]
    B -- "ok" --> C["2. Load project, environments, open debts"]
    C --> D["3a. secretScan(files)<br/>code in memory only"]
    C --> E["3b. envDrift(settings, source, target)"]
    D --> F["Findings"]
    E --> F
    F --> G["4. Decide which open debts close<br/>(fixed / file_removed / setting_removed)"]
    G --> H["5. Mark findings covered by debts still open"]
    H --> I["6. score(findings)<br/>verdict(findings, debts still open, today)"]
    I --> J[("7a. Save check<br/>(blocked, if debts will close)")]
    J --> K[("7b. Close fixed debts")]
    K --> M[("7c. Save final verdict")]
    M --> L["8. 201: saved check<br/>no code, no full secrets"]
```

1. **Validate.**
   - Both environments exist, belong to this project and are different, comparing ids case-insensitively (D15, D30).
   - **20 files, 200 KB each, 1 MB total per check** (D10). 200 KB counts UTF-8 bytes. File names are 1–200 characters, case-sensitive and not repeated.
   - `removedFiles` needs at least one submitted file and cannot share a name with a submitted file (D14).
   - Any failure returns an error, and nothing else happens.
2. **Load** the project, all its environments and its open debts.
3. **Scan.** `secretScan` and `envDrift` produce the findings. Code exists only in memory, only during this request.
4. **Decide which debts close.** This is rule 3, "close fixed debt first". First, files where an open debt's secret was newly found are added to that debt (D33). Then, for each open debt:

   | Debt | Closes when | `closeReason` |
   |---|---|---|
   | Secret | **Every** file in its location was submitted, and no finding has its fingerprint (D22) | `fixed` |
   | Secret | **Every** file in its location was submitted **or** listed in `removedFiles`, at least one was in `removedFiles`, and no finding has its fingerprint (D4, D22) | `file_removed` |
   | Env | Same target environment, and the setting is present and not blank in it (D1) | `fixed` |
   | Env | Same target environment, the setting is optional, and it is in **no** environment, not even blank (D21) | `setting_removed` |

   Otherwise the debt stays open. A file left out of the check keeps its debt open (AC-40, AC-68).

5. **Cover.** Each finding whose fingerprint matches a debt that is **still open** gets `covered = true`, except Critical, which is never covered (`markCovered`).
6. **Score and verdict**, from the findings and the debts still open. Overdue debt closed in step 4 no longer blocks (AC-44).
7. **Write.** If no debt closes, save the check once with its verdict. Otherwise (D32): save it as blocked, mark the closed debts with `closedAt` and `closeReason`, then save the final verdict.
8. **Respond** 201 with the saved check.

Only the D33 update in step 4 and step 7 write. See section 8, "Write order".

### Flow C: Override a finding

Request: `POST /api/checks/:id/overrides` with `{ findingId, owner, reason, dueDate }`.

1. **Validate, in this order:**
   - The check exists (404), and it is the project's latest check (409, D11).
   - The check finished (409, D32).
   - The finding exists on it (404).
   - Critical is refused with its own message (400, AC-31). Medium and Low are refused (400, AC-32).
   - No open debt already has this fingerprint (409, AC-36).
   - `owner` (at most 100 characters), `reason` (at most 500) and `dueDate` are present (400, AC-33).
   - `isDueDateAllowed(dueDate, today())` (400, AC-34).
2. **Create the debt.** Copy the finding's type, fingerprint and severity. For a secret, the location lists every finding on this check with the same fingerprint (D22). For an env problem, it is the target and setting.
3. **Work out this check's verdict again.** Mark the matching findings covered, reload the open debts and call `verdict()`. Save and return 201 with the updated check and the new debt (D2, AC-37).

### Flow D: Mark a finding as expected (D35)

Request: `PUT /api/checks/:id/findings/:findingId/expected` with `{ expected: true }`, or `false` to undo.

1. **Validate:** the same first three checks as an override: the check exists, is the latest and is finished, and has this finding. A Critical or High finding is refused (400).
2. **Remember it.** Add the fingerprint to the project, or remove it.
3. **Work out this check's verdict again** and return the check. Sending the same request twice changes nothing more.

### Flow E: Read

- `GET /api/projects` and `GET /api/projects/:id` (with environments: names and `isBlank` only, D9).
- `GET /api/projects/:id/checks`: history, newest first.
- `GET /api/checks/:id`: one check, so the Result screen survives a refresh.
- `GET /api/projects/:id/debts`: all debts, with `isOverdue` added when read. Open debt comes first, by due date, then closed debt, newest first.

## 5. Errors, limits and privacy

One error class carries `status`, `message` and `field`. One error middleware turns it into `{ "error": { "message": "...", "field": "..." } }` (D26).

| Case | Status |
|---|---|
| Bad input, invalid id, rule refusals | 400 |
| Unknown id, unknown route | 404 |
| Duplicate project name; override on an old check; problem already has open debt | 409 |
| Request over 1 MB (limits: 20 files, 200 KB each, 1 MB total per check) | 413 |
| Database unavailable | 503 |
| Anything unexpected | 500, "Something went wrong", no stack trace |

- **Ids:** every `:id` is checked for a valid format before any query (400). A valid id that does not exist gives 404 (AC-49).
- **Database down (AC-52):** a middleware checks the Mongoose connection before every `/api` request and returns 503 if it is down. Mongoose command buffering is off, so queries fail at once instead of hanging.
- **Logging (AC-30):** method, path, status and time only. Request bodies are never logged.
- **Validation:** small hand-written functions per route in `middleware/`. No extra library.

## 6. Screens

| Route | Screen | Main job |
|---|---|---|
| `/` | Projects | List and create projects |
| `/projects/:id` | Project (Checks) | A stepper, then 1. Add environments, until there are two, and 2. Run a check (source, target, files, removed files), locked until then |
| `/projects/:id/environments` | Environments | Add or replace an environment from a `.env`; mark settings required or optional |
| `/checks/:id` | Result | Verdict, reasons and score; a card for each of the three checks; findings with masked previews; Override on uncovered High findings, Mark as expected on Medium and Low |
| `/projects/:id/debts` | Debt and history | Open, overdue and closed debt; check history |

- Pages are switched with `react-router`.
- `client/src/api/` has one fetch helper that understands the error format, so every screen shows errors the same way.
- Every screen has loading, empty and error states (AC-54).
- Uploaded files are read in the browser and sent as text (AC-56). A browser gives only a file's own name, so the form says when a file replaces another with the same name. Pasted code is checked even if it was not added to the list first. Both stop a file being missed without the user knowing.
- The check form lists the files that open secret debt is waiting on (D22, D33), so the user knows what to include to close it.
- **Top bar:** Checks, Debt and Environments for the project on screen. A check's address has only its own id, so the Result page tells the bar which project it belongs to.
- **Colours** are in `styles/tokens.css` only. Red, amber, green and grey each have one meaning, and every status also has a word or an icon, so colour is never the only sign.
- **Form errors** show next to the field once the user leaves it or submits. The error takes the hint's place, so the page does not move under the mouse.
- **Values on screen:** the `.env` box shows the real text only while it is in use. After that, `maskEnv` shows dots in place of every value. Saved values can't be shown at all, because they were never sent, so the Environments page shows dots for a setting that has one.
- **A skipped scan** has an "Add code files" button. It opens the check form with the same two environments chosen (`?from=…&to=…`) and the file area in focus. "Run a check to close this" on open debt works the same way, and says what to fix first, because a check alone closes nothing.
- **File limits** are checked in the browser too, so a file that is too big is named before anything is sent. The server's check is still the rule.
- **Screen readers:** focus moves to the verdict when a result opens. After an override or an expected mark, the new verdict is announced.
- Override and Mark as expected are offered only on the latest check. An older check links to the latest one (D11).

## 7. Database and tests

- **MongoDB runs in Docker (D25):** one container.
  - `releasegate_dev`, used by `npm run dev` through `MONGODB_URI`.
  - Test databases (D31): `tests/globalSetup.js` turns the base name in `MONGODB_URI_TEST` (`releasegate_test`) into a run-only `releasegate_<12 hex>_test`, hands it to the test files with Vitest `provide`/`inject`, and drops it when the run ends. The `_test` guard is checked before connecting and before dropping. A run killed hard can leave an empty one behind, which is safe to drop by hand.
- There is no Atlas and no `mongodb-memory-server`.
- **Ports** (set in Phase 3):
  - MongoDB is on host port **27018**, mapped to 27017 inside the container and bound to `127.0.0.1`, because 27017 is used by another MongoDB on the development machine.
  - The server is on **4000**.
  - The client dev server is on **5180** with `strictPort`. 5173 is used by another project, and without `strictPort` Vite quietly moves to another port.
- `app.js` builds the Express app. `server.js` connects and listens. Supertest uses `app.js` directly.
- The API tests clear the run's own test database before each test (AC-57, D31).
- **Controlled date (D24):**
  - Pure services get `today` as an argument.
  - API tests fake **only** `Date`: `vi.useFakeTimers({ toFake: ['Date'] })`.
  - All timers are never faked, because Mongoose and Supertest rely on real timers.
- Fake secrets are built by joining strings inside the tests.
- `npm test` runs every automated test with one command (AC-58).
- **Seed script:** it finds or creates "Demo project", then deletes and recreates that project's environments, checks and debts, including one debt due two days ago. It leaves every other project alone, but the name "Demo project" belongs to the script: a project you made with that name is reset. Run it with `npm run seed --prefix server`. Running it twice gives the same result (AC-47).

## 8. Write order

There are no transactions: a single MongoDB container is not a replica set, and transactions need one. So every sequence of writes is ordered to leave a failure **blocked**.

| Action | Order | If it fails partway |
|---|---|---|
| Check that closes debt (D32) | 1. Add newly found files to open debts (D33)<br>2. Save the check as blocked, "Check did not finish. Run it again."<br>3. Close the debts<br>4. Save the final verdict | After 1: no check was saved, and a debt lists more files, which only makes it harder to close. After 2 or 3: the check stays blocked. Running it again closes what is left. |
| Check that closes nothing | 1. Add newly found files (D33)<br>2. Save the check with its verdict | As above: no check was saved. |
| Override | 1. Create the debt<br>2. Save the check's new verdict | The debt exists and the check still says blocked. Overriding again gives 409. The next check counts the debt. |

**Two requests at once:**

- Two overrides of one problem: the unique index on open debts lets only one through. The other gets 409.
- An override and an expected mark on one check: each save needs the version of the check it started from (`__v`). The slower one starts again from what the other saved, so neither is lost. After five tries it gives 409.
- A debt gains a file (D33) while another check is closing it: the close only applies if the number of files has not changed, so the debt stays open. The final verdict is read from the database, so it counts that debt.
- A check that closes nothing reads the open debts just before it is saved. If another check closes one of them in that instant, the saved verdict can still count it as open. The next check corrects this. Accepted as a known limitation.
