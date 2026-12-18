// The rules of release debt (DESIGN Flow B step 4, Flow C). Pure: no database, no clock.

import { SEVERITY } from './severity.js';
import { isInAnyEnvironment } from './envDrift.js';
import { CLOSE_REASON } from './debtStatus.js';

/** Rule 2: at most 3 days to fix a High problem. */
export const MAX_DEBT_DAYS = 3;

const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const toUtcDate = (date) => new Date(`${date}T00:00:00Z`);
const toDateText = (date) => date.toISOString().slice(0, 10);

/** True for a calendar date that exists: 2027-02-30 has the right shape but does not. */
function isRealDate(value) {
  if (typeof value !== 'string' || !DATE_PATTERN.test(value)) return false;
  const date = toUtcDate(value);
  return !Number.isNaN(date.getTime()) && toDateText(date) === value;
}

/**
 * @param {string} date YYYY-MM-DD
 * @param {number} days may be negative
 * @returns {string} YYYY-MM-DD
 */
export function addDays(date, days) {
  const start = toUtcDate(date);
  return toDateText(new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() + days)));
}

/**
 * D6: today to today + 3, both included.
 * @param {unknown} dueDate
 * @param {string} today YYYY-MM-DD in IST
 * @returns {boolean}
 */
export function isDueDateAllowed(dueDate, today) {
  return isRealDate(dueDate) && dueDate >= today && dueDate <= addDays(today, MAX_DEBT_DAYS);
}

/**
 * Only High can be overridden (rule 1, D11).
 * @param {string} severity
 * @returns {string | null} why it is refused, or null if it is allowed
 */
export function overrideRefusal(severity) {
  if (severity === SEVERITY.HIGH) return null;
  return severity === SEVERITY.CRITICAL
    ? 'A Critical problem can never be overridden. Fix it, then run a new check'
    : 'Only High problems can be overridden. This one does not block the release';
}

/** Each file with this fingerprint once, at its first line. */
function filesWith(fingerprint, findings) {
  const firstByFile = new Map();
  for (const { fingerprint: found, file, line } of findings) {
    if (found === fingerprint && file && !firstByFile.has(file)) firstByFile.set(file, { file, line });
  }
  return [...firstByFile.values()];
}

/**
 * Where a debt lives: every file holding the secret (D22), or the target and setting (D1).
 * @param {object} finding
 * @param {{ findings: object[], targetEnvId: unknown }} check
 */
export function locationFor(finding, check) {
  return finding.kind === 'env'
    ? { targetEnvId: check.targetEnvId, setting: finding.setting }
    : { files: filesWith(finding.fingerprint, check.findings) };
}

/**
 * D33: files where this check found the debt's secret that the debt does not list yet.
 * @returns {{ file: string, line: number }[]}
 */
export function newFilesFor(debt, findings) {
  const known = new Set((debt.location.files ?? []).map(({ file }) => file));
  return filesWith(debt.fingerprint, findings).filter(({ file }) => !known.has(file));
}

function secretCloseReason(debt, { findings, filesChecked, filesRemoved }) {
  if (findings.some((finding) => finding.fingerprint === debt.fingerprint)) return null;
  const checked = new Set(filesChecked);
  const removed = new Set(filesRemoved);
  const names = debt.location.files.map(({ file }) => file);
  if (!names.every((name) => checked.has(name) || removed.has(name))) return null;
  return names.some((name) => removed.has(name)) ? CLOSE_REASON.FILE_REMOVED : CLOSE_REASON.FIXED;
}

function envCloseReason(debt, { target, settings, environments }) {
  const { targetEnvId, setting } = debt.location;
  if (String(targetEnvId) !== String(target.id)) return null;
  if (target.keys.some((key) => key.name === setting && !key.isBlank)) return CLOSE_REASON.FIXED;
  // D21. A setting the project does not know counts as required (D5), so it stays open.
  const isOptional = settings.some(({ name, required }) => name === setting && !required);
  return isOptional && !isInAnyEnvironment(setting, environments) ? CLOSE_REASON.SETTING_REMOVED : null;
}

/**
 * Does this check prove the debt is fixed? (D1, D4, D19, D21, D22)
 * @param {object} debt an open debt
 * @param {{ findings: object[], filesChecked: string[], filesRemoved: string[],
 *   settings: { name: string, required: boolean }[], environments: { keys: object[] }[],
 *   target: { id: string, keys: { name: string, isBlank: boolean }[] } }} context
 * @returns {string | null} the close reason, or null to keep it open
 */
export function closeReasonFor(debt, context) {
  return debt.location.files?.length > 0
    ? secretCloseReason(debt, context)
    : envCloseReason(debt, context);
}
