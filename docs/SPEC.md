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

1. **Blocked:** a Critical or High finding has no open debt covering it, or the project has any overdue debt.
2. **Released with debt:** the release is not blocked, but the project has open debt.
3. **Safe:** there are no blocking findings and no open debt.

An override creates the debt, then the verdict for that check is worked out again.

## Privacy rules

- The browser removes `.env` values. Only setting names and an `isBlank` flag are sent.
- The server scans code in memory. Raw code is never saved or logged.
- A finding stores only its type, severity, file name, line number, masked preview and fingerprint.
- A secret's fingerprint is an HMAC-SHA256 of its type and value, using `FINGERPRINT_KEY` from the server's `.env`.
- An env finding's fingerprint uses the project, environment, problem type and setting name.

## Closing debt automatically

Debt closes when a later check no longer finds the same fingerprint, but only if that check covered the same place:

- **Secret debt:** the original file was included in the new check, and the secret is not found in any submitted file.
- **Env debt:** the same target environment was compared, and the setting is now present and filled in.

Without this rule, leaving a file out of a check would wrongly close its debt.

## Data model

| Collection | Main fields |
|---|---|
| `projects` | name, settings `[{ name, required }]` |
| `environments` | projectId, name, keys `[{ name, isBlank }]`; unique on projectId + name |
| `checks` | projectId, sourceEnvId, targetEnvId, filesChecked, findings, score, verdict, createdAt |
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
    pages/         Projects, Project, Result, Debt
    components/
    utils/         parseEnv (removes values)
docs/
  SPEC.md
  CODE0_LOG.md
```

The services do not import Express. `secretScan`, `envDrift` and `verdict` are pure functions, so they can be tested without a database.

## Tech stack

React with Vite, Node.js, Express, MongoDB, Mongoose, Vitest and Supertest.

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
