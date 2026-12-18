// Score, covered and verdict (DESIGN §3, SPEC "Verdict"). Pure: "today" is passed in.

import { SEVERITY } from './severity.js';

export const VERDICT = Object.freeze({
  BLOCKED: 'blocked',
  RELEASED_WITH_DEBT: 'released_with_debt',
  SAFE: 'safe',
});

export const SCORE_POINTS = Object.freeze({
  [SEVERITY.CRITICAL]: 40,
  [SEVERITY.HIGH]: 25,
  [SEVERITY.MEDIUM]: 10,
  [SEVERITY.LOW]: 3,
});

export const MAX_SCORE = 100;

const BLOCKING_SEVERITIES = new Set([SEVERITY.CRITICAL, SEVERITY.HIGH]);

// Readable names for finding types, used in blocking reasons.
export const FINDING_LABEL = Object.freeze({
  aws_access_key_id: 'AWS access key ID',
  private_key: 'Private key',
  github_token: 'GitHub token',
  stripe_live_key: 'Stripe live secret key',
  slack_token: 'Slack token',
  google_api_key: 'Google API key',
  hardcoded_password: 'Hardcoded password',
  random_string: 'Random-looking string',
  missing_or_blank: 'Missing or blank setting',
  optional_missing: 'Optional setting missing',
  extra_in_target: 'Extra setting in target',
});

const labelOf = (type) => FINDING_LABEL[type] ?? type;

/** Total points, capped at 100. Covered findings still count: the score describes risk, not debt. */
export function score(findings) {
  const total = findings.reduce((sum, finding) => sum + (SCORE_POINTS[finding.severity] ?? 0), 0);
  return Math.min(total, MAX_SCORE);
}

/** Open debt whose due date has ended (D6). Both dates are YYYY-MM-DD, so string order is date order. */
export function isOverdue(debt, today) {
  return debt.status === 'open' && debt.dueDate < today;
}

/**
 * Returns new findings with `covered` set: an open debt has the same fingerprint AND the
 * finding is not Critical. Critical can never be overridden (rule 1), so no debt covers it.
 */
export function markCovered(findings, openDebts) {
  const debtFingerprints = new Set(openDebts.map((debt) => debt.fingerprint));
  return findings.map((finding) => ({
    ...finding,
    covered: finding.severity !== SEVERITY.CRITICAL && debtFingerprints.has(finding.fingerprint),
  }));
}

function findingReason(finding) {
  if (finding.kind === 'env') {
    return finding.type === 'missing_or_blank'
      ? `${finding.setting} is missing or blank in the target`
      : `${labelOf(finding.type)}: ${finding.setting}`;
  }
  return `${labelOf(finding.type)} in ${finding.file} line ${finding.line}`;
}

function describeDebt(debt) {
  const location = debt.location ?? {};
  if (location.setting) return location.setting;
  const files = location.files ?? [];
  if (files.length === 0) return labelOf(debt.findingType);
  const more = files.length > 1 ? ` and ${files.length - 1} more` : '';
  return `${labelOf(debt.findingType)} in ${files[0].file}${more}`;
}

/**
 * @param {{ kind: string, type: string, severity: string, covered?: boolean }[]} findings
 * @param {{ status: string, dueDate: string, findingType: string, location?: object }[]} openDebts
 * @param {string} today YYYY-MM-DD in IST
 * @returns {{ verdict: string, blockingReasons: string[] }}
 */
export function verdict(findings, openDebts, today) {
  const blockingFindings = findings.filter(
    (finding) => BLOCKING_SEVERITIES.has(finding.severity) && finding.covered !== true,
  );
  const overdueDebts = openDebts
    .filter((debt) => isOverdue(debt, today))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));

  const blockingReasons = [
    ...blockingFindings.map(findingReason),
    ...overdueDebts.map((debt) => `Overdue debt: ${describeDebt(debt)} (due ${debt.dueDate})`),
  ];

  if (blockingReasons.length > 0) return { verdict: VERDICT.BLOCKED, blockingReasons };
  if (openDebts.length > 0) return { verdict: VERDICT.RELEASED_WITH_DEBT, blockingReasons: [] };
  return { verdict: VERDICT.SAFE, blockingReasons: [] };
}
