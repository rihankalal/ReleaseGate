import { Project } from '../models/Project.js';
import { Environment } from '../models/Environment.js';
import { Check } from '../models/Check.js';
import { notFound } from '../errors.js';
import { secretScan } from '../services/secretScan.js';
import { envDrift } from '../services/envDrift.js';
import { saveCheck } from '../services/debt.js';
import { todayIST } from '../services/clock.js';

async function findProjectOr404(id) {
  const project = await Project.findById(id);
  if (!project) throw notFound('Project not found', 'id');
  return project;
}

/** An environment of this project, or 404 naming the request field. */
function environmentOr404(environments, envId, field) {
  const env = environments.find((candidate) => candidate.id === envId.toLowerCase());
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
// Steps 4 to 7 (closing fixed debt, verdict, write order) are in services/debt.js.
export async function runCheck(req, res) {
  const project = await findProjectOr404(req.params.id);
  const { sourceEnvId, targetEnvId, files = [], removedFiles = [] } = req.body;

  const environments = (await Environment.find({ projectId: project._id })).map(plainEnvironment);
  const source = environmentOr404(environments, sourceEnvId, 'sourceEnvId');
  const target = environmentOr404(environments, targetEnvId, 'targetEnvId');
  const settings = project.settings.map(({ name, required }) => ({ name, required }));

  const secretFindings = secretScan(
    files.map(({ name, content }) => ({ name, content })),
    req.app.locals.fingerprintKey,
  );
  const envFindings = envDrift(String(project._id), settings, source, target);

  const check = await saveCheck(
    {
      projectId: project._id,
      sourceEnvId: source.id,
      targetEnvId: target.id,
      filesChecked: files.map((file) => file.name),
      filesRemoved: removedFiles,
    },
    [...secretFindings, ...envFindings],
    { settings, environments, target },
    todayIST(),
  );
  res.status(201).json(check);
}
