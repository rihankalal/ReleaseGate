import { Project } from '../models/Project.js';
import { Environment } from '../models/Environment.js';
import { Check } from '../models/Check.js';
import { Debt, DEBT_STATUS } from '../models/Debt.js';
import { notFound } from '../errors.js';
import { secretScan } from '../services/secretScan.js';
import { envDrift } from '../services/envDrift.js';
import { markCovered, score, verdict } from '../services/verdict.js';
import { todayIST } from '../services/clock.js';

async function findProjectOr404(id) {
  const project = await Project.findById(id);
  if (!project) throw notFound('Project not found', 'id');
  return project;
}

/** An environment of this project, or 404 naming the request field. */
function environmentOr404(environments, envId, field) {
  const env = environments.find((candidate) => String(candidate._id) === envId.toLowerCase());
  if (!env) throw notFound('Environment not found in this project', field);
  return env;
}

const plainEnvironment = (env) => ({
  id: String(env._id),
  keys: env.keys.map(({ name, isBlank }) => ({ name, isBlank })),
});

// GET /api/projects/:id/checks: history, newest first (AC-29).
export async function listChecks(req, res) {
  const project = await findProjectOr404(req.params.id);
  const checks = await Check.find({ projectId: project._id }).sort({ createdAt: -1, _id: -1 });
  res.status(200).json(checks);
}

// GET /api/checks/:id: one check, so the Result screen survives a refresh (D9).
export async function getCheck(req, res) {
  const check = await Check.findById(req.params.id);
  if (!check) throw notFound('Check not found', 'id');
  res.status(200).json(check);
}

// POST /api/projects/:id/checks (DESIGN Flow B). Code exists only in this request's memory:
// only file names, masked previews and fingerprints are saved.
// Step 4 (closing fixed debt) is added in item 5; until then open debts are only read.
export async function runCheck(req, res) {
  const project = await findProjectOr404(req.params.id);
  const { sourceEnvId, targetEnvId, files = [], removedFiles = [] } = req.body;

  const [environments, openDebtDocs] = await Promise.all([
    Environment.find({ projectId: project._id }),
    Debt.find({ projectId: project._id, status: DEBT_STATUS.OPEN }),
  ]);
  const source = environmentOr404(environments, sourceEnvId, 'sourceEnvId');
  const target = environmentOr404(environments, targetEnvId, 'targetEnvId');

  const secretFindings = secretScan(
    files.map(({ name, content }) => ({ name, content })),
    req.app.locals.fingerprintKey,
  );
  const envFindings = envDrift(
    String(project._id),
    project.settings.map(({ name, required }) => ({ name, required })),
    plainEnvironment(source),
    plainEnvironment(target),
  );

  const openDebts = openDebtDocs.map((debt) => debt.toObject());
  const findings = markCovered([...secretFindings, ...envFindings], openDebts);
  const result = verdict(findings, openDebts, todayIST());

  const check = await Check.create({
    projectId: project._id,
    sourceEnvId: source._id,
    targetEnvId: target._id,
    filesChecked: files.map((file) => file.name),
    filesRemoved: removedFiles,
    findings,
    score: score(findings),
    verdict: result.verdict,
    blockingReasons: result.blockingReasons,
  });
  res.status(201).json(check);
}
