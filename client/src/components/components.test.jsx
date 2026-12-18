import { describe, it, expect } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router';
import { CheckCards } from './CheckCard.jsx';
import { EnvForm, SendPreview } from './EnvForm.jsx';
import { FindingList, FindingRow } from './FindingRow.jsx';
import { VerdictBanner } from './VerdictBanner.jsx';

const render = (element) => renderToStaticMarkup(<MemoryRouter>{element}</MemoryRouter>);
const finding = (changes) => ({
  id: 'f1',
  kind: 'env',
  type: 'extra_setting',
  severity: 'low',
  setting: 'DB_URL',
  fix: 'Check it is still needed.',
  ...changes,
});
const row = (changes, canChange = true) =>
  render(<FindingRow finding={finding(changes)} checkId="c1" canChange={canChange} onChanged={() => {}} />);

describe('VerdictBanner (AC-72)', () => {
  const banner = (changes) =>
    render(<VerdictBanner check={{ verdict: 'safe', score: 0, blockingReasons: [], findings: [], ...changes }} />);

  it.each([
    ['blocked', 'Blocked', 'red'],
    ['blocked_by_debt', 'Blocked by debt', 'red'],
    ['passed_with_notes', 'Passed with notes', 'amber'],
    ['incomplete', 'Incomplete', 'grey'],
    ['safe', 'Safe', 'green'],
  ])('%s is shown as "%s" in %s', (verdict, label, tone) => {
    const html = banner({ verdict });
    expect(html).toContain(`>${label}</h1>`);
    expect(html).toContain(`verdict tone-${tone}`);
  });

  it('shows the score as one block and every blocking reason', () => {
    const html = banner({ verdict: 'blocked', score: 3, blockingReasons: ['First reason', 'Second reason'] });
    expect(html).toContain('3 / 100</strong>');
    expect(html).toContain('<li>First reason</li><li>Second reason</li>');
  });
});

it('CheckCards shows three checks, each with a link to its details (AC-73)', () => {
  const html = render(
    <CheckCards
      check={{
        projectId: 'p1',
        findings: [finding()],
        results: {
          secretScan: { status: 'skipped' },
          envDrift: { status: 'notes' },
          releaseDebt: { status: 'passed', open: 0, overdue: 0 },
        },
      }}
    />,
  );
  for (const text of ['Skipped', 'No code uploaded', '1 low finding', '0 open, 0 overdue']) expect(html).toContain(text);
  for (const link of ['#secret-scan', '#env-drift', '/projects/p1/debts']) expect(html).toContain(`href="${link}"`);
});

describe('FindingRow', () => {
  it('a Critical finding has no button', () => {
    const html = row({ severity: 'critical' });
    expect(html).not.toContain('<button');
    expect(html).toContain('Fix required');
    expect(html).toContain('never be overridden');
  });

  it('a High finding can be overridden, not marked as expected', () => {
    const html = row({ severity: 'high' });
    expect(html).toContain('>Override</button>');
    expect(html).not.toContain('Mark as expected');
  });

  it('a High finding that debt already covers has no button', () => {
    const html = row({ severity: 'high', covered: true });
    expect(html).toContain('Covered by debt');
    expect(html).not.toContain('<button');
  });

  it.each(['medium', 'low'])('a %s finding can be marked as expected (AC-74)', (severity) => {
    expect(row({ severity })).toContain('>Mark as expected</button>');
  });

  it('an expected finding says so and can be changed back (AC-74)', () => {
    const html = row({ expected: true });
    expect(html).toContain('>Expected</span>');
    expect(html).toContain('>Not expected after all</button>');
  });

  it('an older check offers no buttons', () => {
    for (const severity of ['high', 'medium', 'low']) expect(row({ severity }, false)).not.toContain('<button');
  });

  it('FindingList puts the most severe first and expected ones last', () => {
    const findings = [
      finding({ id: '1', setting: 'LOW', severity: 'low' }),
      finding({ id: '2', setting: 'DONE', severity: 'medium', expected: true }),
      finding({ id: '3', setting: 'HIGH', severity: 'high' }),
    ];
    const html = render(<FindingList findings={findings} checkId="c1" canChange onChanged={() => {}} />);
    const order = ['HIGH', 'LOW', 'DONE'].map((name) => html.indexOf(`<code>${name}</code>`));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(order[0]).toBeGreaterThan(-1);
  });
});

describe('EnvForm', () => {
  it('starts with Save disabled, and says what it needs', () => {
    const html = render(<EnvForm projectId="p1" environments={[]} onSaved={() => {}} />);
    expect(html).toContain('disabled="">Save environment</button>');
    expect(html).toContain('Needs a name and at least one setting.');
  });

  it('the preview lists names with set or blank', () => {
    const html = render(
      <SendPreview
        keys={[
          { name: 'DB_URL', isBlank: false },
          { name: 'API_KEY', isBlank: true },
        ]}
      />,
    );
    expect(html).toContain('Names only.');
    expect(html).toContain('<code>DB_URL</code> (set)');
    expect(html).toContain('<code>API_KEY</code> (blank)');
  });
});
