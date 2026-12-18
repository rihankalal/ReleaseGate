// How the server's verdicts and check results are shown. The server decides them; this only words them.

import { count } from './labels.js';

const VERDICTS = Object.freeze({
  blocked: {
    label: 'Blocked',
    meaning: 'Do not release yet. Fix what is listed here, or override it where that is allowed.',
    tone: 'red',
  },
  blocked_by_debt: {
    label: 'Blocked by debt',
    meaning: 'An accepted problem passed its due date. Fix it, then run a new check.',
    tone: 'red',
  },
  passed_with_notes: {
    label: 'Passed with notes',
    meaning: 'You can release. Read the notes below first.',
    tone: 'amber',
  },
  incomplete: {
    label: 'Incomplete',
    meaning: 'Settings only. No code was uploaded, so the secret scan was skipped.',
    tone: 'grey',
  },
  safe: { label: 'Safe', meaning: 'All three checks ran and found nothing.', tone: 'green' },
});

const ONLY_EXPECTED = 'All three checks ran. The only findings are ones you marked as expected.';

/** @returns {{ label: string, meaning: string, tone: 'red' | 'amber' | 'grey' | 'green' }} */
export const describeVerdict = (verdict) => VERDICTS[verdict] ?? { label: verdict, meaning: '', tone: 'grey' };

/** The sentence under a check's verdict. */
export function verdictMeaning({ verdict, findings }) {
  return verdict === 'safe' && findings.length > 0 ? ONLY_EXPECTED : describeVerdict(verdict).meaning;
}

const STATUSES = Object.freeze({
  failed: { label: 'Failed', tone: 'red' },
  skipped: { label: 'Skipped', tone: 'grey' },
  notes: { label: 'Notes', tone: 'amber' },
  passed: { label: 'Passed', tone: 'green' },
});

export const SEVERITIES = Object.freeze(['critical', 'high', 'medium', 'low']);

/** "No findings", "1 low finding", "3 findings: 1 critical, 2 low", and how many were expected. */
export function summariseFindings(findings) {
  const noted = findings.filter((finding) => !finding.expected);
  const parts = SEVERITIES.map((severity) => [noted.filter((f) => f.severity === severity).length, severity]).filter(
    ([n]) => n > 0,
  );
  const expected = findings.length - noted.length;
  const suffix = expected > 0 ? `, ${expected} expected` : '';
  if (parts.length === 0) return `No findings${suffix}`;
  if (parts.length === 1) return `${count(parts[0][0], `${parts[0][1]} finding`)}${suffix}`;
  return `${count(noted.length, 'finding')}: ${parts.map(([n, severity]) => `${n} ${severity}`).join(', ')}${suffix}`;
}

/**
 * The three cards under the verdict.
 * @param {object} check from the API, with results
 * @returns {{ id: string, title: string, status: string, tone: string, summary: string }[]}
 */
export function describeResults({ results, findings }) {
  const ofKind = (kind) => summariseFindings(findings.filter((finding) => finding.kind === kind));
  const { secretScan, envDrift, releaseDebt } = results;
  const card = (id, title, { status }, summary) => ({
    id,
    title,
    status: STATUSES[status].label,
    tone: STATUSES[status].tone,
    summary,
  });
  return [
    card('secret-scan', 'Secret scan', secretScan, secretScan.status === 'skipped' ? 'No code uploaded' : ofKind('secret')),
    card('env-drift', 'Env drift', envDrift, ofKind('env')),
    card('release-debt', 'Release debt', releaseDebt, `${releaseDebt.open} open, ${releaseDebt.overdue} overdue`),
  ];
}
