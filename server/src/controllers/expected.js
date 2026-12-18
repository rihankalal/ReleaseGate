import { Project } from '../models/Project.js';
import { badRequest } from '../errors.js';
import { todayIST } from '../services/clock.js';
import { settleVerdict } from '../services/debt.js';
import { canBeExpected } from '../services/verdict.js';
import { findChangeableFinding } from './changeableFinding.js';

// PUT /api/checks/:id/findings/:findingId/expected (D35). Marks a Medium or Low finding as expected,
// or takes the mark away. The project remembers it, so later checks show it as expected too.
export async function setExpected(req, res) {
  const { check, finding } = await findChangeableFinding(req.params.id, req.params.findingId);
  if (!canBeExpected(finding.severity)) {
    throw badRequest('Only Medium and Low problems can be marked as expected', 'findingId');
  }
  const operator = req.body.expected ? '$addToSet' : '$pull';
  await Project.updateOne(
    { _id: check.projectId },
    { [operator]: { expectedFingerprints: finding.fingerprint } },
  );
  res.status(200).json(await settleVerdict(check, todayIST()));
}
