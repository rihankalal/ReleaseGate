# ReleaseGate: progress

Read this at the start of every session. Update it at the end of every phase.

Deadline: Sunday 20 December 2026, 2:40 PM IST (own target 12:00 PM).

## Phase status

| Phase | Status | Gate |
|---|---|---|
| 1. Requirements | **Done** (approved 18 Dec 2026) | Explain the three rules; approve the acceptance criteria |
| 2. Design | Not started | Explain the data flow |
| 3. Setup | Not started | Both apps start, health route works, one sample test passes |
| 4. Implementation | Not started | Per item: tests pass, tried by hand, two questions answered |
| 5. System testing | Not started | Every criterion marked pass or fail with evidence |
| 6. Fix and retest | Not started | No Critical or High bugs remain |
| 7. Review | Not started | Agreed fixes done, all tests pass |
| 8. Documentation | Not started | README works in a fresh folder |
| 9. Final acceptance | Not started | Tests, workflow, secrets, public repo, interview questions |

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

## Open questions

None. Design details already decided for Phase 2: D15 (source environment), D16 and D20 (placeholders), D17 (masking), D18 (one finding per text).

## Open bugs

None yet.

## Next step

Phase 2: Design. Wait for the user before starting the plan.
