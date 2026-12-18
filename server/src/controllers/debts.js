import { Project } from '../models/Project.js';
import { Check } from '../models/Check.js';
import { Debt } from '../models/Debt.js';
import { badRequest, conflict, notFound } from '../errors.js';
import { assertNoOpenDebt, createDebt, UNFINISHED_REASON } from '../services/debt.js';
import { DEBT_STATUS } from '../services/debtStatus.js';
import { isDueDateAllowed, MAX_DEBT_DAYS, overrideRefusal } from '../services/debtRules.js';
import { isOverdue } from '../services/verdict.js';
import { todayIST } from '../services/clock.js';

const MAX_OWNER_LENGTH = 100;
const MAX_REASON_LENGTH = 500;

const debtToResponse = (debt, today) => ({ ...debt.toJSON(), isOverdue: isOverdue(debt, today) });

/** A required text field, trimmed (AC-33). */
function requiredText(body, field, label, maxLength) {
  const value = body[field];
  if (typeof value !== 'string' || value.trim() === '') throw badRequest(`${label} is required`, field);
  if (value.trim().length > maxLength) {
    throw badRequest(`${label} must be at most ${maxLength} characters`, field);
  }
  return value.trim();
}

function readPromise(body, today) {
  const owner = requiredText(body, 'owner', 'Owner', MAX_OWNER_LENGTH);
  const reason = requiredText(body, 'reason', 'Reason', MAX_REASON_LENGTH);
  if (typeof body.dueDate !== 'string' || body.dueDate.trim() === '') {
    throw badRequest('Due date is required', 'dueDate');
  }
  if (!isDueDateAllowed(body.dueDate, today)) {
    throw badRequest(
      `Due date must be a date (YYYY-MM-DD) from today to ${MAX_DEBT_DAYS} days from today, in India time`,
      'dueDate',
    );
  }
  return { owner, reason, dueDate: body.dueDate };
}

// POST /api/checks/:id/overrides (DESIGN Flow C). The order of the checks is part of the design:
// a Critical finding gets its own message even when other fields are missing (AC-31).
export async function overrideFinding(req, res) {
  const check = await Check.findById(req.params.id);
  if (!check) throw notFound('Check not found', 'id');
  const latest = await Check.findOne({ projectId: check.projectId }).sort({ createdAt: -1, _id: -1 });
  if (String(latest?._id) !== String(check._id)) {
    throw conflict('Only the latest check can be overridden. Open the latest check and try again');
  }
  // D32: an unfinished check stays blocked until a new check runs, so an override can't settle it.
  if (check.blockingReasons.includes(UNFINISHED_REASON)) throw conflict(UNFINISHED_REASON);

  const finding = check.findings.id(req.body.findingId);
  if (!finding) throw notFound('Finding not found on this check', 'findingId');
  const refusal = overrideRefusal(finding.severity);
  if (refusal) throw badRequest(refusal, 'findingId');
  await assertNoOpenDebt(check.projectId, finding.fingerprint);

  const today = todayIST();
  const result = await createDebt(check, finding, readPromise(req.body, today), today);
  res.status(201).json({ check: result.check, debt: debtToResponse(result.debt, today) });
}

/** Open debt by due date, then closed debt, most recently closed first. */
function byUrgency(a, b) {
  if (a.status !== b.status) return a.status === DEBT_STATUS.OPEN ? -1 : 1;
  return a.status === DEBT_STATUS.OPEN ? a.dueDate.localeCompare(b.dueDate) : b.closedAt - a.closedAt;
}

// GET /api/projects/:id/debts (AC-46). Overdue is worked out here, never stored (D6).
export async function listDebts(req, res) {
  const project = await Project.findById(req.params.id);
  if (!project) throw notFound('Project not found', 'id');
  const debts = await Debt.find({ projectId: project._id });
  const today = todayIST();
  res.status(200).json([...debts].sort(byUrgency).map((debt) => debtToResponse(debt, today)));
}
