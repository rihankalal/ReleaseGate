# ReleaseGate: learning notes

One short note per part, written straight after it. Each note says what the part does and how it works in simple words.

## Phase 1: Requirements

**What it does:** decides exactly what ReleaseGate must do before any code exists. The result is `SPEC.md` (rules and decisions D1–D21) and `TEST_PLAN.md` (acceptance criteria).

**How it works, simply:** the app checks a release for two problems: secrets in the code and settings missing from the target environment. It gives a verdict. The first version had three: **Blocked**, **Released with debt** and **Safe**. There are now five (D34):
**Blocked**, **Blocked by debt**, **Incomplete**, **Passed with notes** and **Safe**.

When a team ships with a known High problem, the app records it as debt with an owner, a reason and a due date. It follows three rules:
1. Critical problems can never be overridden.
2. A High problem may be put off for 3 days at most.
3. Overdue debt blocks every new release.

## Phase 2: Design

**What it does:** decides how the app is built: layers, data, services and the order of steps in each request. The result is `DESIGN.md` and decisions D22–D27.

**How it works, simply:**
- **Three layers:** routes read requests, pure services do the logic, and models talk to MongoDB.
- **Running a check:**
  1. Validate the input.
  2. Scan the code in memory.
  3. Compare the environments.
  4. Close any debt that is now fixed.
  5. Mark findings that open debt already covers.
  6. Work out the score and verdict.
  7. Save the check.
  8. Mark the closed debts.
  9. Return the result without code or full secrets.
- **Fingerprints:** a secret's fingerprint is a keyed hash (HMAC), so the same secret can be recognised later without ever storing it.

## Phase 3: Setup

**What it does:** builds the empty frame every later part plugs into. It has three pieces:
- a database in Docker
- a server that answers "am I healthy?"
- a web page that asks the server that question

**How it works, simply:**
- **MongoDB:** runs in a Docker container. The container's port 27017 is mapped to port 27018 on this computer, because another MongoDB already uses 27017. The mapping is bound to `127.0.0.1`, so only this computer can reach it.
- **Server (Express):**
  - It reads its settings from `server/.env`. If a setting is missing, it stops at startup with a clear message.
  - It connects to MongoDB, then listens on port 4000.
  - `GET /api/health` says whether the database is connected: 200 if yes, 503 if no.
- **Web page (Vite and React):** runs on port 5180. Vite's dev server forwards any `/api` request to port 4000, so the browser only ever talks to one address and no CORS setup is needed. `strictPort` makes Vite stop with an error if 5180 is taken, instead of quietly picking another port.
- **Tests:**
  - They use a separate database, `releasegate_test`, and refuse to run against any database whose name doesn't end in `_test`. (Since item 4, each run gets its own `releasegate_<id>_test`; see D31.)
  - `app.js` builds the app without starting it, so Supertest can send requests to it directly.

## Phase 4, item 1: project routes, validation and error handling

**What it does:** lets the app create, list and open projects, and mark settings as required or optional. Every mistake gets one clear error in the same format: `{ "error": { "message", "field" } }`.

**How it works, simply:**
- **A request passes through a chain**, in this order:
  1. log (method, path, status, time; never the body)
  2. read the JSON (at most 1 MB)
  3. is the database up? (if not, 503)
  4. the route's validator (if the input is bad, 400 naming the field)
  5. the controller (does the work)
- **Any step that fails throws an `AppError`** with a status. One error handler at the end turns every error into the standard format:
  - 413 for a body that is too large
  - 400 for broken JSON
  - 409 for a duplicate name
  - 503 when the database is down
  - 500 "Something went wrong" for anything else, with no stack trace
- **Duplicate names:** each project stores a `nameKey`: the name trimmed, with spaces collapsed and in lowercase. A unique index on it makes "Shop App" and " shop  app " clash, and MongoDB itself refuses the second one, which becomes a 409.
- **Bad ids** are rejected with 400 before any query. A good id that isn't found gives 404.
- **Indexes are built after connecting.** The models are loaded before the database connects. With query buffering off, they must not try to build their indexes at load time, so `connectDb` builds them once connected.

## Phase 4, item 2: the secret scan (`secretScan`)

**What it does:** reads code text and returns a list of findings. Each finding has a type, a severity, a file, a line, a masked preview, a fingerprint and fix advice. It never returns the secret itself.

**How it works, simply:**
- **One table of patterns.** Each row has a type, a severity, a regular expression, a mask style and fix text.
  - Critical: AWS key ID, private key, GitHub token, Stripe live key, Slack token.
  - High: Google API key, and a password written in the code.
  - Medium: a quoted string that looks random.
- **Each match records where the secret starts and ends** (the regex `d` flag).
- **One finding per piece of text (D18):** sort the matches from most to least severe, then keep a match only if it doesn't overlap one already kept. `password = "AKIA..."` therefore gives one Critical finding.
- **Line number:** the start position of every line is worked out once, then a binary search finds the line for a position.
- **Fingerprint:** a keyed hash, HMAC-SHA256 of `type:value` with `FINGERPRINT_KEY`. The same secret anywhere gives the same fingerprint, so debt can follow it, but it can't be reversed.
- **Mask:** known keys show their first 4 characters then `****`. Passwords, random strings and private keys show only `****` (D17, D28).
- **"Looks random"** means at least 20 characters, no spaces, at least two kinds of characters, and a high Shannon entropy (how evenly the characters are spread). URLs, paths and `${...}` references are skipped.
- **Safe on big files:** no regex has a repeat inside a repeat. The password name is checked in code rather than in the regex, so a 200 KB file can't make the scanner hang.

## Phase 4, item 3: `parseEnv`, environments and `envDrift`

**What it does:** lets a team save each environment's setting names, never the values, and compares two environments to find settings missing from the one being released to.

**How it works, simply:**
- **`parseEnv` (in the browser)** reads a pasted `.env` line by line:
  - It skips comments and blank lines and splits at the first `=`.
  - It reads the value only to decide "is it blank?", then throws it away.
  - Bad lines go into `errors`. A repeated name uses its last line and adds a warning.
  - No message ever contains a value.
- **Saving (`PUT .../environments/:name`):** the server accepts exactly `{ keys: [{ name, isBlank }] }`. Anything else, such as a `value` field, gets 400, and the error never repeats what was sent. Behind that, the database model refuses to store any other field (`strict: 'throw'`). That is two locks on the same door.
- **New setting names** are added to the project as required (safe by default).
- **Environment names ignore case:** `production` and `Production` are the same environment, found by a lowercase `nameKey`, and saving again updates it in place, so its id (used in fingerprints) never changes.
- **`envDrift`** compares source and target:
  - High: a required setting missing or blank in the target.
  - Low: an optional setting missing from the target, or an extra setting in the target.
  - Each setting gives one finding at most (D29).
  - The fingerprint is `project:target:type:setting`, so the same problem is recognised in a later check.
- **The proof:** a test sends values in four sneaky ways. Then it reads every document in the test database straight from the MongoDB driver and checks that the value is nowhere.

## Phase 4, item 4: running a check, the verdict and check history

**What it does:** `POST /api/projects/:id/checks` takes code files and two environments, finds secrets and missing settings, scores the risk and decides Blocked, Released with debt or Safe. `GET /api/projects/:id/checks` lists past checks, newest first, and `GET /api/checks/:id` reopens one.

**How it works, simply:**
- **Validate first:** source and target are required and different, even in different letter case. The limits are 20 files, 200 KB each and 1 MB total per check. Errors never repeat what was sent.
- **Scan in memory:** `secretScan` gets the files and the `FINGERPRINT_KEY`, which `createApp` requires at start-up. `envDrift` compares the two environments. Only masked previews and fingerprints come out.
- **Cover:** a finding is covered when open debt has the same fingerprint, except Critical, which is never covered.
- **Verdict:**
  - Blocked: any uncovered Critical or High finding, or any overdue debt.
  - Released with debt: no Blocked reason, but some debt is open.
  - Safe: neither.
  - The reasons are saved with the check.
- **Score:** 40 / 25 / 10 / 3 per finding, capped at 100. It is information only and never decides the verdict.
- **Today** comes from `todayIST()` in one place. The pure services take it as an argument.
- **Two locks again:** findings and debt locations use `strict: 'throw'` sub-schemas, and a test reads the raw database to prove no full secret and no code got in.
- **Test isolation (D31):** each test run makes its own `releasegate_<id>_test` database and drops it at the end.

## Phase 4, item 5: overrides, release debt and the closing rules

**What it does:** `POST /api/checks/:id/overrides` accepts a High problem for at most 3 days and records it as debt. Every later check closes the debts it proves are fixed, then blocks if any debt is overdue. `GET /api/projects/:id/debts` lists the debt, and `npm run seed --prefix server` makes a demo project with overdue debt.

**How it works, simply:**
- **Override:** only a High finding on the latest check. It needs an owner, a reason and a real date from today to today + 3 in IST. The debt is saved, then the same check's verdict is worked out again.
- **No repeat overrides:** the code looks for open debt first, and a unique database index catches two requests that arrive together. Both give 409.
- **Closing a secret debt:** every file it lists must be in the check (or listed as removed), and the secret must be in none of the submitted files. Leaving a file out never closes it.
- **Closing a setting debt:** the same target environment now has a value (`fixed`), or the setting is optional and in no environment at all (`setting_removed`).
- **A secret that moves (D33):** if a later check finds it in a new file, that file joins the debt's list.
- **Order matters:** fixed debt closes first, then overdue debt is looked for. So the check that fixes overdue debt is not blocked by it.
- **Failing safely (D32):** a check that closes debt is saved as blocked, then the debts close, then the real verdict is saved. A crash at any point leaves "blocked".
- **Pure rules, separate writes:** `debtRules.js` decides and `debt.js` saves, so the rules are tested without a database.

## Phase 4, item 6: the React pages

**What it does:** four screens. Projects lists and creates projects. Project saves environments, marks settings required and runs a check. Result shows the verdict and lets you override High problems. Debt and history shows open, overdue and closed debt and past checks.

**How it works, simply:**
- **One way to call the server:** `api/client.js` turns every failure into an `ApiError` with a message a person can read, even when the server is down and sends back nothing useful.
- **One way to load:** the `useLoad` hook gives each page its data or its error. A page shows loading, then an error with "Try again", or the content. If you leave a page before the answer arrives, the answer is ignored.
- **One way to submit:** `useSubmit` blocks a second click while the first is running and keeps the error next to the form.
- **`.env` values stay in the browser:** the text sits in the form only. `parseEnv` gives names and `isBlank`, only those are sent, and the box is cleared after saving.
- **The server stays in charge:** the date picker limits the due date to 3 days, but only as a help. The server checks it again.
- **After an override** the server returns the check with its new verdict, so the page updates without loading again.

## UI redesign: five verdicts and clearer screens

**What it does:** the verdict has five states instead of three, the Result page shows each of the three checks on its own, and the first run is guided in two steps. The older notes above say "Released with debt"; that is now "Passed with notes".

**How it works, simply:**
- **One path to the verdict:** `checkResults` gives each check a status (failed, skipped, notes or passed). `decideVerdict` reads only those three statuses and returns the first rule that matches: Blocked, Blocked by debt, Incomplete, Passed with notes, Safe. The cards on the page use the same statuses, so they can't disagree with the verdict.
- **Safe has to be earned:** it is the last rule, reached only when all three checks ran and found nothing.
- **Mark as expected (D35):** for Medium and Low findings only. The project remembers the finding's fingerprint, so later checks know it too. It can be undone.
- **Same shape, many uses:** `VerdictBanner`, `CheckCard`, `FindingRow` and `EnvForm` each do one job. Colours are CSS variables in one file, so a status looks the same everywhere.
- **Errors at the right time:** `useFieldErrors` shows a field's error after the user leaves it or submits, then moves to the first one.
- **Works without a mouse:** the drop area is a label around a real file input, so the keyboard and screen readers can use it.

**Added in the polish:**
- **Dots for `.env` values:** `maskEnv` reuses `parseEnv`, so both agree on what is a name and what is a value. A line it can't read is hidden completely, because it may be part of a secret. The dots always have one length, so they don't show how long a value is.
- **Days late:** counted in calendar days in IST, not in hours, so it changes at midnight like the overdue rule does.

## Fixes after a review

**What it does:** catches three more kinds of leak, limits how often one address can call the API, and adds a linter, page tests, a browser test and CI.

**How it works, simply:**
- **Password in a URL:** `mongodb://user:password@host` is found by its scheme and the `:...@` part.
- **Unquoted passwords** are looked for only in config files. In code, `password: req.body.password` is normal.
- **Keys next to a name:** a repetitive key doesn't look random, but `apiKey = "..."` says what it is.
- **Rate limit:** more than 300 requests a minute from one address gets 429.
- **Page tests** render each page in a simulated browser (jsdom) with the server's answers faked.
- **Browser test** (`e2e/`) uses a real Chrome and a throwaway database.

**Added after the second review:**
- **Fallbacks:** `process.env.JWT_SECRET || "abc"` puts a real key in the code, and the app runs with it without anyone noticing.
- **False alarms matter:** the scan flagged its own label `'Hardcoded password'`. A test now scans the app's own source and expects nothing.
- **Saved text:** names and reasons are stored, so they are scanned first and refused if they hold a secret.
