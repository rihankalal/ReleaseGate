// The debt service: the only code that writes debts, and the write order around them
// (DESIGN section 8). There are no transactions, so every order here fails as "blocked".

import { Check } from '../models/Check.js';
import { Debt } from '../models/Debt.js';
import { Project } from '../models/Project.js';
import { conflict, notFound } from '../errors.js';
import { DEBT_STATUS } from './debtStatus.js';
import { closeReasonFor, locationFor, newFilesFor } from './debtRules.js';
import { judge, markCovered, markExpected, VERDICT } from './verdict.js';

const DUPLICATE_KEY_CODE = 11000;
const MAX_SETTLE_TRIES = 5;
export const UNFINISHED_REASON = 'Check did not finish. Run it again.';

const openDebtExists = () =>
  conflict('This problem already has open debt, so it cannot be overridden again');

export async function findOpenDebts(projectId) {
  return Debt.find({ projectId, status: DEBT_STATUS.OPEN }).lean();
}

/** Findings with covered and expected set from the project as it is now. */
async function markFindings(projectId, findings, openDebts) {
  const project = await Project.findById(projectId).select('expectedFingerprints').lean();
  return markExpected(markCovered(findings, openDebts), project?.expectedFingerprints ?? []);
}

/** D33: an open debt also lists files where its secret turned up later. Can only delay closing. */
async function trackNewFiles(openDebts, findings) {
  for (const debt of openDebts) {
    for (const file of newFilesFor(debt, findings)) {
      await Debt.updateOne(
        { _id: debt._id, status: DEBT_STATUS.OPEN, 'location.files.file': { $ne: file.file } },
        { $push: { 'location.files': file } },
      );
    }
  }
}

async function closeDebt({ debt, closeReason }) {
  const files = debt.location.files;
  await Debt.updateOne(
    {
      _id: debt._id,
      status: DEBT_STATUS.OPEN,
      // If another check just added a file (D33), this one has not covered it: leave it open.
      ...(files && { 'location.files': { $size: files.length } }),
    },
    { $set: { status: DEBT_STATUS.CLOSED, closeReason, closedAt: new Date() } },
  );
}

/**
 * Works out a saved check's verdict from the project's debts and expected findings now, and saves it.
 * Two changes to one check can arrive together (an override and an expected mark). Each save needs the
 * version it started from, so the slower one starts again from what the other saved.
 */
export async function settleVerdict(check, today, triesLeft = MAX_SETTLE_TRIES) {
  const openDebts = await findOpenDebts(check.projectId);
  const { findings: saved, filesChecked } = check.toObject();
  const findings = await markFindings(check.projectId, saved, openDebts);
  const settled = await Check.findOneAndUpdate(
    { _id: check._id, __v: check.__v },
    { $set: { findings, ...judge({ findings, filesChecked }, openDebts, today) }, $inc: { __v: 1 } },
    { returnDocument: 'after', runValidators: true },
  );
  if (settled) return settled;
  const current = await Check.findById(check._id);
  if (!current) throw notFound('Check not found', 'id');
  if (triesLeft <= 1) throw conflict('This check is being changed by someone else. Try again');
  return settleVerdict(current, today, triesLeft - 1);
}

/**
 * Saves a check and closes the debts it fixes (Flow B steps 4 to 7).
 * When debts close, the check is saved as blocked first and gets its real verdict last (D32).
 * @param {{ projectId: unknown, sourceEnvId: unknown, targetEnvId: unknown,
 *   filesChecked: string[], filesRemoved: string[] }} details
 * @param {object[]} findings from secretScan and envDrift
 * @param {{ settings: object[], environments: object[], target: object }} envContext
 * @param {string} today YYYY-MM-DD in IST
 */
export async function saveCheck(details, findings, envContext, today) {
  const openDebts = await findOpenDebts(details.projectId);
  await trackNewFiles(openDebts, findings);

  const { filesChecked, filesRemoved } = details;
  const context = { ...envContext, findings, filesChecked, filesRemoved };
  const closing = openDebts
    .map((debt) => ({ debt, closeReason: closeReasonFor(debt, context) }))
    .filter(({ closeReason }) => closeReason !== null);

  const marked = await markFindings(details.projectId, findings, openDebts);
  const check = await Check.create({
    ...details,
    findings: marked,
    ...judge({ findings: marked, filesChecked }, openDebts, today),
    ...(closing.length > 0 && { verdict: VERDICT.BLOCKED, blockingReasons: [UNFINISHED_REASON] }),
  });
  if (closing.length === 0) return check;

  for (const item of closing) await closeDebt(item);
  return settleVerdict(check, today);
}

/**
 * Creates the debt for an override, then works out the check's verdict again (Flow C, D2).
 * The debt is saved first: if the second write fails, the check still says blocked.
 * @param {object} check the project's latest check
 * @param {object} finding a High finding on it
 * @param {{ owner: string, reason: string, dueDate: string }} promise
 * @param {string} today YYYY-MM-DD in IST
 */
export async function createDebt(check, finding, promise, today) {
  let debt;
  try {
    debt = await Debt.create({
      projectId: check.projectId,
      checkId: check._id,
      findingType: finding.type,
      fingerprint: finding.fingerprint,
      severity: finding.severity,
      location: locationFor(finding, check),
      ...promise,
    });
  } catch (err) {
    // Two overrides at once: the unique index lets only one through (AC-36).
    if (err?.code === DUPLICATE_KEY_CODE) throw openDebtExists();
    throw err;
  }
  return { debt, check: await settleVerdict(check, today) };
}

export async function assertNoOpenDebt(projectId, fingerprint) {
  if (await Debt.exists({ projectId, fingerprint, status: DEBT_STATUS.OPEN })) throw openDebtExists();
}
