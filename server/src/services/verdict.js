// Score, the results of the three checks, and the verdict (DESIGN §3, SPEC "Verdict").
// Pure: "today" is passed in.

import { SEVERITY } from './severity.js';

export const VERDICT = Object.freeze({
  BLOCKED: 'blocked',
  BLOCKED_BY_DEBT: 'blocked_by_debt',
  INCOMPLETE: 'incomplete',
  PASSED_WITH_NOTES: 'passed_with_notes',
  SAFE: 'safe',
});

/** How one of the three checks (secret scan, env drift, release debt) went. */
export const CHECK_STATUS = Object.freeze({
  FAILED: 'failed',
  SKIPPED: 'skipped',
  NOTES: 'notes',
  PASSED: 'passed',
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
  url_password: 'Password in a URL',
  hardcoded_secret: 'Hardcoded key or token',
  random_string: 'Random-looking string',
  missing_or_blank: 'Missing or blank setting',
  optional_missing: 'Optional setting missing',
  extra_in_target: 'Extra setting in target',
});

const labelOf = (type) => FINDING_LABEL[type] ?? type;

/**
 * Total points, capped at 100. Covered findings still count: the score describes risk, not debt.
 * Expected findings do not: the team has said they are not a problem (D35).
 */
export function score(findings) {
  const total = findings
    .filter((finding) => !finding.expected)
    .reduce((sum, finding) => sum + (SCORE_POINTS[finding.severity] ?? 0), 0);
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

/** D35: only problems that never block can be marked as expected. */
export const canBeExpected = (severity) => severity === SEVERITY.MEDIUM || severity === SEVERITY.LOW;

/** Returns new findings with `expected` set from the fingerprints the project has marked (D35). */
export function markExpected(findings, expectedFingerprints) {
  const marked = new Set(expectedFingerprints);
  return findings.map((finding) => ({
    ...finding,
    expected: canBeExpected(finding.severity) && marked.has(finding.fingerprint),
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

const blocks = (finding) => BLOCKING_SEVERITIES.has(finding.severity) && finding.covered !== true;

function findingsResult(findings) {
  const noted = findings.filter((finding) => !finding.expected);
  const result = { count: noted.length, expected: findings.length - noted.length };
  if (noted.some(blocks)) return { status: CHECK_STATUS.FAILED, ...result };
  return { status: noted.length > 0 ? CHECK_STATUS.NOTES : CHECK_STATUS.PASSED, ...result };
}

function debtResult({ open, overdue }) {
  if (overdue > 0) return { status: CHECK_STATUS.FAILED, open, overdue };
  return { status: open > 0 ? CHECK_STATUS.NOTES : CHECK_STATUS.PASSED, open, overdue };
}

/**
 * The results of the three checks. With no code there is nothing to scan, so that check is skipped.
 * @param {{ findings: object[], filesChecked: string[], debtCounts: { open: number, overdue: number } }} check
 */
export function checkResults({ findings, filesChecked, debtCounts }) {
  return {
    secretScan:
      filesChecked.length === 0
        ? { status: CHECK_STATUS.SKIPPED, count: 0, expected: 0 }
        : findingsResult(findings.filter((finding) => finding.kind === 'secret')),
    envDrift: findingsResult(findings.filter((finding) => finding.kind === 'env')),
    releaseDebt: debtResult(debtCounts),
  };
}

/**
 * The verdict (D34). The first rule that matches wins, so the most serious answer is never hidden.
 * @param {ReturnType<typeof checkResults>} results
 * @returns {string} one of VERDICT
 */
export function decideVerdict({ secretScan, envDrift, releaseDebt }) {
  const { FAILED, SKIPPED, NOTES } = CHECK_STATUS;
  const statuses = [secretScan.status, envDrift.status, releaseDebt.status];
  if (secretScan.status === FAILED || envDrift.status === FAILED) return VERDICT.BLOCKED;
  if (releaseDebt.status === FAILED) return VERDICT.BLOCKED_BY_DEBT;
  if (statuses.includes(SKIPPED)) return VERDICT.INCOMPLETE;
  if (statuses.includes(NOTES)) return VERDICT.PASSED_WITH_NOTES;
  return VERDICT.SAFE;
}

/**
 * Everything a check stores about its result.
 * @param {{ findings: object[], filesChecked: string[] }} check findings already marked covered and expected
 * @param {{ status: string, dueDate: string, findingType: string, location?: object }[]} openDebts
 * @param {string} today YYYY-MM-DD in IST
 * @returns {{ score: number, debtCounts: { open: number, overdue: number }, verdict: string, blockingReasons: string[] }}
 */
export function judge({ findings, filesChecked }, openDebts, today) {
  const overdueDebts = openDebts
    .filter((debt) => isOverdue(debt, today))
    .sort((a, b) => a.dueDate.localeCompare(b.dueDate));
  const debtCounts = { open: openDebts.length, overdue: overdueDebts.length };
  return {
    score: score(findings),
    debtCounts,
    verdict: decideVerdict(checkResults({ findings, filesChecked, debtCounts })),
    blockingReasons: [
      ...findings.filter(blocks).map(findingReason),
      ...overdueDebts.map((debt) => `Overdue debt: ${describeDebt(debt)} (due ${debt.dueDate})`),
    ],
  };
}
