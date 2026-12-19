# ReleaseGate

ReleaseGate checks a release before it goes live and gives one clear verdict, from **Blocked** to **Safe**.

It is for students and small teams with no DevOps or security person. Two mistakes slip through most often: a secret left in the code, and a setting that exists in development but is missing in production. Teams also release with known problems, promise to fix them later, and forget. ReleaseGate keeps track of that promise.

![A blocked release: a leaked AWS key and a missing DB_URL](docs/screenshots/result-blocked.png)

## What it does

1. **Secret scan:** finds API keys, private keys and passwords in uploaded or pasted code, including passwords inside database URLs and config files, and fallback values for environment variables.
2. **Env drift:** finds settings that are required but missing or blank where you are releasing.
3. **Release debt:** records each accepted problem with an owner, a reason and a due date, and follows it until a later check proves it is fixed.

### The three rules

1. **A Critical problem can never be overridden.** Once a key leaks, a written reason doesn't make it safe.
2. **A High problem can be overridden for at most 3 days.** It can't be overridden again while its debt is open.
3. **Overdue debt blocks every new release.** Each check closes fixed debt first, then looks for overdue debt.

| Verdict | When |
|---|---|
| Blocked | A Critical or High problem has not been overridden |
| Blocked by debt | An overridden problem passed its due date |
| Incomplete | A check was skipped, because no code was uploaded |
| Passed with notes | Only Medium or Low problems, or overrides that are still open |
| Safe | All three checks ran and found nothing |

The first row that matches is the verdict. A Medium or Low problem that is there on purpose can be marked as expected, and later checks remember it.

| Passed with notes | Debt and history |
|---|---|
| ![A release that passed with one open debt](docs/screenshots/result-notes.png) | ![An overdue debt and past checks](docs/screenshots/debt.png) |

## Built with

React 19, React Router and Vite on the client; Node.js, Express 5 and Mongoose on the server; MongoDB 8 in Docker; Vitest and Supertest for tests.

## Run it

You need [Node.js](https://nodejs.org) 22.9 or later, and [Docker](https://www.docker.com) for MongoDB.

1. Install the packages, from the project folder:

   ```
   npm install --prefix server
   npm install --prefix client
   ```

2. Start MongoDB:

   ```
   npm run db:up
   ```

3. Copy `server/.env.example` to `server/.env`. Make a key with this command and paste it after `FINGERPRINT_KEY=`:

   ```
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

4. Optional: add a demo project with overdue debt. This resets any project named "Demo project".

   ```
   npm run seed --prefix server
   ```

5. Start the server and the client, in two terminals:

   ```
   npm run dev --prefix server
   ```

   ```
   npm run dev --prefix client
   ```

6. Open http://localhost:5180.

The ports are 5180 (client), 4000 (server) and 27018 (MongoDB).

## Try it in two minutes

1. Open **Demo project** and run a check from Development to Production. It is **Blocked by debt**: a promised fix is overdue.
2. Under **Environments**, save Production again with `API_URL=x` and `DB_URL=x`. Run the check again with any harmless code file. The debt closes and the verdict is **Safe**. Without a code file it is **Incomplete**.
3. Paste some code containing a password, such as `password = "..."` with a made-up value, and run a check. It is **Blocked**. Override it with an owner, a reason and a date to get **Passed with notes**.

![The project screen](docs/screenshots/project.png)

## The redesign, before and after

The first version said **Safe** even when no code had been scanned. The redesign gives that its own verdict, shows each of the three checks, and guides the first run.

| Before | After |
|---|---|
| ![Before: Safe, although no code was scanned](docs/screenshots/before/result.png) | ![After: Incomplete, with a card for each check](docs/screenshots/result-incomplete.png) |
| ![Before: the project screen](docs/screenshots/before/project.png) | ![After: the first run in two steps](docs/screenshots/first-run.png) |

## Test it

MongoDB must be running. This runs the server and client tests:

```
npm test
```

Each run makes its own database and drops it at the end, so your data is never touched.

The other checks, from the project folder (run `npm install` there first):

```
npm run lint
npm run test:e2e
```

The browser test needs Google Chrome installed. Run `npm install --prefix e2e` once before it. GitHub runs all three on every push ([workflow](.github/workflows/ci.yml)). Every acceptance criterion and its result is in [docs/TEST_PLAN.md](docs/TEST_PLAN.md).

**Testing summary:** 406 server tests (94% of lines) and 105 client tests (88% of lines) pass. The [browser test](e2e/run.js) walks the main workflow at laptop and phone sizes, with accessibility checks and with the keyboard only. It has not been tried with a real screen reader or outside Chrome.

## How it works

```text
React (Vite)                    Express                              MongoDB
parseEnv removes values   ->    validate -> controller        ->     projects, environments,
code files as text              secretScan, envDrift, verdict        checks, debts
                                (pure functions, no database)
```

- **Privacy:** `.env` values are removed in the browser. Only setting names and whether each is blank are sent. Code is scanned in memory and never saved or logged. A finding keeps a masked preview and a fingerprint (HMAC-SHA256), never the secret.
- **Failing safely:** there are no database transactions, so the order of the writes is chosen to leave an interrupted check **Blocked**.
- **Closing debt:** debt closes only when a check covers every place the problem was found. Leaving a file out never closes it.

| Route | Purpose |
|---|---|
| `GET` / `POST /api/projects` | List or create projects |
| `GET /api/projects/:id` | A project with its environments |
| `PUT /api/projects/:id/settings` | Mark settings required or optional |
| `PUT /api/projects/:id/environments/:name` | Create or replace an environment |
| `GET` / `POST /api/projects/:id/checks` | Check history, or run a check |
| `GET /api/projects/:id/debts` | Open, overdue and closed debt |
| `GET /api/checks/:id` | One check |
| `POST /api/checks/:id/overrides` | Override a High problem |
| `PUT /api/checks/:id/findings/:findingId/expected` | Mark a Medium or Low problem as expected, or undo it |

More detail: [spec and decisions](docs/SPEC.md), [design](docs/DESIGN.md).

## Known limitations

- It can miss unusual secrets and flag harmless text.
- It can't tell whether a setting's value is correct, and it checks only what you give it.
- There is no login, so owner names and deleted files are taken on trust. Requests are limited to 300 a minute from one address.
- Saved names and reasons are refused only when they hold a secret the scan knows, so don't type secrets into them.
- A check takes at most 20 files, 200 KB each and 1 MB in total.

## Future work

- Logins, so that owners and overrides belong to real people.
- Run a check automatically from a CI pipeline.
- More secret patterns, and scanning a whole folder or repository.

## AI development experience

Code0 was used for the requirements, the design, the setup and the first four build steps: projects, the secret scan, environments, and checks with verdicts. Its allowance then ran out. Overrides and release debt, the React screens and their redesign, system testing and this README were done with another AI coding tool. The full record is in [docs/CODE0_LOG.md](docs/CODE0_LOG.md).

### How I used Code0

I gave Code0 one part at a time, asked for a plan first, and changed the plan before approving it. It was most useful for finding gaps in my rules before any code existed, and for tests that caught real bugs.

### Five tasks done with Code0

**1. Review the spec (understanding)**
- **How Code0 helped:** asked to summarise the project and list gaps with no code, it found 12 gaps with recommended answers.
- **What I verified:** I reviewed its answers with another AI chat, and checked that the spec and test plan held each decision. I rejected leaving debt for deleted files as a limitation, and lowered Google API keys from Critical to High.
- **Outcome:** decisions D1 to D21 and 67 acceptance criteria.

**2. Design the data flow and database (database integration)**
- **How Code0 helped:** it planned four collections, four services, the check flow and the error codes.
- **What I verified:** I reviewed the design with another AI chat. I made a secret's debt list every file holding it, and made drift check every required setting.
- **Outcome:** `docs/DESIGN.md`, decisions D22 to D27 and two new acceptance criteria.

**3. Project routes and the secret scan (API creation)**
- **How Code0 helped:** it built the error handling, models, routes and scanner. Its tests found two bugs, which it fixed.
- **What I verified:** I set the limits when approving the plan. For the code I relied on the automated tests.
- **Outcome:** 97 of 97 server tests passed.

**4. Environments and env drift (debugging)**
- **How Code0 helped:** it built the browser parser, the route and the drift service, with a test proving no `.env` value reaches the database. It stopped and reported when tests began failing at random.
- **What I verified:** I changed the parsing rules before building, then found and stopped 10 leftover server processes that caused the failures.
- **Outcome:** 148 server and 30 client tests passed.

**5. Checks, verdict and history (testing)**
- **How Code0 helped:** it built the verdict rules, models and routes with tests.
- **What I verified:** I changed the plan so a Critical problem is never covered by debt, and chose a separate database for each test run. For the code I relied on the automated tests.
- **Outcome:** stored data holds no full secret and no code.
