import { describe, it, expect } from 'vitest';
import { describeResults, describeVerdict, summariseFindings, verdictMeaning } from './verdicts.js';

const finding = (kind, severity, extra = {}) => ({ kind, severity, expected: false, ...extra });
const results = (secretScan, envDrift, releaseDebt = { status: 'passed', open: 0, overdue: 0 }) => ({
  secretScan: { status: secretScan },
  envDrift: { status: envDrift },
  releaseDebt,
});

describe('describeVerdict', () => {
  it.each([
    ['blocked', 'Blocked', 'red'],
    ['blocked_by_debt', 'Blocked by debt', 'red'],
    ['passed_with_notes', 'Passed with notes', 'amber'],
    ['incomplete', 'Incomplete', 'grey'],
    ['safe', 'Safe', 'green'],
  ])('%s is "%s" in %s', (verdict, label, tone) => {
    expect(describeVerdict(verdict)).toMatchObject({ label, tone });
  });

  it('never shows an unknown verdict in green', () => {
    expect(describeVerdict('something_new').tone).toBe('grey');
  });
});

it('a safe check with expected findings does not claim that nothing was found', () => {
  expect(verdictMeaning({ verdict: 'safe', findings: [] })).toMatch(/found nothing/);
  expect(verdictMeaning({ verdict: 'safe', findings: [finding('env', 'low', { expected: true })] })).toMatch(/expected/);
});

describe('summariseFindings', () => {
  it.each([
    [[], 'No findings'],
    [[finding('env', 'low')], '1 low finding'],
    [[finding('env', 'high'), finding('env', 'high')], '2 high findings'],
    [[finding('env', 'low'), finding('env', 'critical'), finding('env', 'low')], '3 findings: 1 critical, 2 low'],
    [[finding('env', 'low', { expected: true })], 'No findings, 1 expected'],
  ])('case %#', (findings, text) => {
    expect(summariseFindings(findings)).toBe(text);
  });
});

describe('describeResults', () => {
  it('shows a skipped scan, env findings and debt side by side', () => {
    const cards = describeResults({ results: results('skipped', 'notes'), findings: [finding('env', 'low')] });
    expect(cards.map(({ title, status, tone, summary }) => [title, status, tone, summary])).toEqual([
      ['Secret scan', 'Skipped', 'grey', 'No code uploaded'],
      ['Env drift', 'Notes', 'amber', '1 low finding'],
      ['Release debt', 'Passed', 'green', '0 open, 0 overdue'],
    ]);
  });

  it('counts each kind of finding only in its own card', () => {
    const cards = describeResults({
      results: results('failed', 'passed', { status: 'failed', open: 2, overdue: 1 }),
      findings: [finding('secret', 'critical')],
    });
    expect(cards.map((card) => card.summary)).toEqual(['1 critical finding', 'No findings', '2 open, 1 overdue']);
    expect(cards.map((card) => card.tone)).toEqual(['red', 'green', 'red']);
  });
});
