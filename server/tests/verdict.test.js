import { describe, it, expect } from 'vitest';
import { score, verdict, markCovered, isOverdue, VERDICT } from '../src/services/verdict.js';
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

  it('Medium and Low never block', () => {
    expect(verdict([secret('medium'), env('low')], [], TODAY).verdict).toBe(VERDICT.SAFE);
  });

  it('AC-26: open debt that is not overdue gives released_with_debt', () => {
    const findings = [env('high', 'DB_URL', { covered: true })];
    expect(verdict(findings, [debt(TODAY)], TODAY)).toEqual({
      verdict: VERDICT.RELEASED_WITH_DEBT,
      blockingReasons: [],
    });
  });

  it('AC-26: open debt alone, with no findings, gives released_with_debt (D3)', () => {
    expect(verdict([], [debt('2026-12-20')], TODAY).verdict).toBe(VERDICT.RELEASED_WITH_DEBT);
  });

  it('AC-27: no findings and no debt gives safe', () => {
    expect(verdict([], [], TODAY)).toEqual({ verdict: VERDICT.SAFE, blockingReasons: [] });
  });

  it('overdue debt blocks even with no findings', () => {
    expect(verdict([], [debt('2026-12-17')], TODAY)).toEqual({
      verdict: VERDICT.BLOCKED,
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
