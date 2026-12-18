import { Check } from '../models/Check.js';
import { conflict, notFound } from '../errors.js';
import { UNFINISHED_REASON } from '../services/debt.js';

/**
 * A finding the user may act on (override, or mark as expected). Only the latest check can change:
 * an older one describes code that may no longer exist (D11).
 * @returns {Promise<{ check: object, finding: object }>}
 */
export async function findChangeableFinding(checkId, findingId) {
  const check = await Check.findById(checkId);
  if (!check) throw notFound('Check not found', 'id');
  const latest = await Check.findOne({ projectId: check.projectId }).sort({ createdAt: -1, _id: -1 });
  if (String(latest?._id) !== String(check._id)) {
    throw conflict('Only the latest check can be changed. Open the latest check and try again');
  }
  // D32: an unfinished check stays blocked until a new check runs, so nothing here may settle it.
  if (check.blockingReasons.includes(UNFINISHED_REASON)) throw conflict(UNFINISHED_REASON);

  const finding = check.findings.id(findingId);
  if (!finding) throw notFound('Finding not found on this check', 'findingId');
  return { check, finding };
}
