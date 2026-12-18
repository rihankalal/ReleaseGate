import { describe, it, expect } from 'vitest';
import {
  checkResults,
  decideVerdict,
  isOverdue,
  judge,
  markCovered,
  markExpected,
  score,
  VERDICT,
} from '../src/services/verdict.js';
import { todayIST } from '../src/services/clock.js';

const TODAY = '2026-12-18';

const secret = (severity, extra = {}) => ({
  kind: 'secret',
  type: 'aws_access_key_id',
  severity,
  file: 'app.js',
  line: 4,
  fingerprint: `fp-${severity}`,
  covered: false,
  ...extra,
});
const env = (severity, setting = 'DB_URL', extra = {}) => ({
  kind: 'env',
  type: severity === 'high' ? 'missing_or_blank' : 'extra_in_target',
  severity,
  setting,
  fingerprint: `env-${setting}`,
  covered: false,
  ...extra,
});
const debt = (dueDate, extra = {}) => ({
  status: 'open',
  dueDate,
  fingerprint: 'env-DB_URL',
  findingType: 'missing_or_blank',
  location: { setting: 'DB_URL' },
  ...extra,
});

/** The verdict and reasons for a check that scanned one file, unless files says otherwise. */
function verdict(findings, openDebts, today, files = ['app.js']) {
  const result = judge({ findings, filesChecked: files }, openDebts, today);
  return { verdict: result.verdict, blockingReasons: result.blockingReasons };
}

describe('score (AC-23)', () => {
  it('adds 40 / 25 / 10 / 3', () => {
    expect(score([secret('critical'), secret('high'), secret('medium'), secret('low')])).toBe(78);
  });

  it('is capped at 100', () => {
    expect(score([secret('critical'), secret('critical'), secret('critical')])).toBe(100);
  });

  it('counts covered findings too', () => {
    expect(score([env('high', 'DB_URL', { covered: true })])).toBe(25);
  });

  it('leaves out expected findings (D35)', () => {
    expect(score([env('low', 'X', { expected: true }), env('low', 'Y')])).toBe(3);
  });

  it('is 0 with no findings', () => {
    expect(score([])).toBe(0);
  });
});

describe('verdict', () => {
  it('AC-24: an uncovered Critical blocks', () => {
    expect(verdict([secret('critical')], [], TODAY)).toEqual({
      verdict: VERDICT.BLOCKED,
      blockingReasons: ['AWS access key ID in app.js line 4'],
    });
  });

  it('AC-24: an uncovered High blocks', () => {
    expect(verdict([env('high')], [], TODAY)).toEqual({
      verdict: VERDICT.BLOCKED,
      blockingReasons: ['DB_URL is missing or blank in the target'],
    });
  });

  it('Medium and Low never block, but the release is not called safe', () => {
    expect(verdict([secret('medium'), env('low')], [], TODAY)).toEqual({
      verdict: VERDICT.PASSED_WITH_NOTES,
      blockingReasons: [],
    });
  });

  it('AC-26: open debt that is not overdue gives passed_with_notes', () => {
    const findings = [env('high', 'DB_URL', { covered: true })];
    expect(verdict(findings, [debt(TODAY)], TODAY)).toEqual({
      verdict: VERDICT.PASSED_WITH_NOTES,
      blockingReasons: [],
    });
  });

  it('AC-26: open debt alone, with no findings, gives passed_with_notes (D3)', () => {
    expect(verdict([], [debt('2026-12-20')], TODAY).verdict).toBe(VERDICT.PASSED_WITH_NOTES);
  });

  it('AC-27: no findings and no debt gives safe', () => {
    expect(verdict([], [], TODAY)).toEqual({ verdict: VERDICT.SAFE, blockingReasons: [] });
  });

  it('overdue debt blocks even with no findings', () => {
    expect(verdict([], [debt('2026-12-17')], TODAY)).toEqual({
      verdict: VERDICT.BLOCKED_BY_DEBT,
      blockingReasons: ['Overdue debt: DB_URL (due 2026-12-17)'],
    });
  });

  it('debt due today is not overdue', () => {
    expect(isOverdue(debt(TODAY), TODAY)).toBe(false);
    expect(isOverdue(debt('2026-12-17'), TODAY)).toBe(true);
    expect(isOverdue(debt('2026-12-17', { status: 'closed' }), TODAY)).toBe(false);
  });

  it('describes overdue secret debt by type and file', () => {
    const secretDebt = debt('2026-12-01', {
      findingType: 'google_api_key',
      location: { files: [{ file: 'a.js', line: 1 }, { file: 'b.js', line: 9 }] },
    });
    expect(verdict([], [secretDebt], TODAY).blockingReasons).toEqual([
      'Overdue debt: Google API key in a.js and 1 more (due 2026-12-01)',
    ]);
  });

  it('lists finding reasons first, then overdue debts oldest first', () => {
    const result = verdict(
      [secret('critical'), env('high', 'API_KEY'), secret('medium')],
      [debt('2026-12-10', { location: { setting: 'B' } }), debt('2026-12-05', { location: { setting: 'A' } })],
      TODAY,
    );
    expect(result.blockingReasons).toEqual([
      'AWS access key ID in app.js line 4',
      'API_KEY is missing or blank in the target',
      'Overdue debt: A (due 2026-12-05)',
      'Overdue debt: B (due 2026-12-10)',
    ]);
  });
});

describe('decideVerdict (AC-72, D34)', () => {
  const results = (secretScan, envDrift, releaseDebt) => ({
    secretScan: { status: secretScan },
    envDrift: { status: envDrift },
    releaseDebt: { status: releaseDebt },
  });

  it.each([
    ['passed', 'passed', 'passed', VERDICT.SAFE],
    ['notes', 'passed', 'passed', VERDICT.PASSED_WITH_NOTES],
    ['passed', 'notes', 'passed', VERDICT.PASSED_WITH_NOTES],
    ['passed', 'passed', 'notes', VERDICT.PASSED_WITH_NOTES],
    ['skipped', 'passed', 'passed', VERDICT.INCOMPLETE],
    ['skipped', 'notes', 'notes', VERDICT.INCOMPLETE],
    ['passed', 'passed', 'failed', VERDICT.BLOCKED_BY_DEBT],
    ['skipped', 'notes', 'failed', VERDICT.BLOCKED_BY_DEBT],
    ['failed', 'passed', 'passed', VERDICT.BLOCKED],
    ['passed', 'failed', 'passed', VERDICT.BLOCKED],
    ['skipped', 'failed', 'passed', VERDICT.BLOCKED],
    ['failed', 'notes', 'failed', VERDICT.BLOCKED],
  ])('secret scan %s, env drift %s, release debt %s: %s', (secretScan, envDrift, releaseDebt, expected) => {
    expect(decideVerdict(results(secretScan, envDrift, releaseDebt))).toBe(expected);
  });

  it('is safe only when all three checks ran and found nothing', () => {
    const statuses = ['failed', 'skipped', 'notes', 'passed'];
    const combinations = statuses.flatMap((a) => statuses.flatMap((b) => statuses.map((c) => [a, b, c])));
    const safe = combinations.filter((each) => decideVerdict(results(...each)) === VERDICT.SAFE);
    expect(safe).toEqual([['passed', 'passed', 'passed']]);
  });

  it('no code uploaded is incomplete, never safe, even with a Low finding or open debt', () => {
    expect(verdict([], [], TODAY, []).verdict).toBe(VERDICT.INCOMPLETE);
    expect(verdict([env('low')], [debt(TODAY)], TODAY, []).verdict).toBe(VERDICT.INCOMPLETE);
  });

  it('a problem in the release comes before overdue debt, and both reasons are listed', () => {
    const result = verdict([env('high', 'API_KEY')], [debt('2026-12-17')], TODAY);
    expect(result.verdict).toBe(VERDICT.BLOCKED);
    expect(result.blockingReasons).toHaveLength(2);
  });
});

describe('checkResults (AC-73)', () => {
  const noDebt = { open: 0, overdue: 0 };

  it('reports each check on its own', () => {
    const findings = [secret('critical'), secret('medium'), env('low')];
    expect(checkResults({ findings, filesChecked: ['a.js'], debtCounts: { open: 2, overdue: 1 } })).toEqual({
      secretScan: { status: 'failed', count: 2, expected: 0 },
      envDrift: { status: 'notes', count: 1, expected: 0 },
      releaseDebt: { status: 'failed', open: 2, overdue: 1 },
    });
  });

  it('a covered High is a note, not a failure', () => {
    const findings = [env('high', 'DB_URL', { covered: true })];
    const { envDrift, secretScan } = checkResults({ findings, filesChecked: [], debtCounts: noDebt });
    expect(envDrift.status).toBe('notes');
    expect(secretScan.status).toBe('skipped');
  });

  it('an expected finding is counted apart and leaves the check passed', () => {
    const findings = [env('low', 'X', { expected: true })];
    const { envDrift } = checkResults({ findings, filesChecked: ['a.js'], debtCounts: noDebt });
    expect(envDrift).toEqual({ status: 'passed', count: 0, expected: 1 });
  });
});

describe('markExpected (D35)', () => {
  it('marks only Medium and Low, whatever the project has stored', () => {
    const all = [secret('critical'), secret('high'), secret('medium'), secret('low')];
    const marked = markExpected(all, all.map((finding) => finding.fingerprint));
    expect(marked.map((finding) => finding.expected)).toEqual([false, false, true, true]);
    expect(all[2].expected).toBeUndefined();
  });
});

describe('markCovered', () => {
  it('covers a High finding whose fingerprint matches an open debt', () => {
    const [finding] = markCovered([env('high')], [debt(TODAY)]);
    expect(finding.covered).toBe(true);
  });

  it('never covers a Critical finding, even with a matching open debt (rule 1)', () => {
    const critical = secret('critical');
    const findings = markCovered([critical], [debt(TODAY, { fingerprint: critical.fingerprint })]);

    expect(findings[0].covered).toBe(false);
    expect(verdict(findings, [debt(TODAY, { fingerprint: critical.fingerprint })], TODAY).verdict).toBe(
      VERDICT.BLOCKED,
    );
  });

  it('does not cover without a matching fingerprint', () => {
    expect(markCovered([env('high')], [debt(TODAY, { fingerprint: 'other' })])[0].covered).toBe(false);
  });

  it('returns new objects and leaves the input unchanged', () => {
    const input = [env('high')];
    const output = markCovered(input, [debt(TODAY)]);
    expect(output[0]).not.toBe(input[0]);
    expect(input[0].covered).toBe(false);
  });
});

describe('todayIST', () => {
  it('changes date at midnight IST, which is 18:30 UTC', () => {
    expect(todayIST(new Date('2026-12-18T18:29:59Z'))).toBe('2026-12-18');
    expect(todayIST(new Date('2026-12-18T18:30:00Z'))).toBe('2026-12-19');
  });

  it('returns YYYY-MM-DD for the real clock', () => {
    expect(todayIST()).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});
