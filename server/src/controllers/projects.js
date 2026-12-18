import { Project, makeNameKey } from '../models/Project.js';
import { Environment } from '../models/Environment.js';
import { badRequest, notFound } from '../errors.js';

async function findProjectOr404(id) {
  const project = await Project.findById(id);
  if (!project) throw notFound('Project not found', 'id');
  return project;
}

// POST /api/projects. A duplicate name hits the unique nameKey index and becomes 409 (D13).
export async function createProject(req, res) {
  const name = req.body.name.trim();
  const project = await Project.create({ name, nameKey: makeNameKey(name), settings: [] });
  res.status(201).json(project);
}

// GET /api/projects, newest first.
export async function listProjects(req, res) {
  const projects = await Project.find().sort({ createdAt: -1, _id: -1 });
  res.status(200).json(projects);
}

// GET /api/projects/:id, with its environments: names and isBlank only (D9, AC-4).
export async function getProject(req, res) {
  const project = await findProjectOr404(req.params.id);
  const environments = await Environment.find({ projectId: project._id }).sort({ name: 1 });
  res.status(200).json({ ...project.toJSON(), environments: environments.map((env) => env.toJSON()) });
}

// PUT /api/projects/:id/settings. Changes only the listed settings; all must already exist (AC-5).
export async function updateSettings(req, res) {
  const project = await findProjectOr404(req.params.id);
  const updates = new Map(req.body.settings.map(({ name, required }) => [name, required]));

  const known = new Set(project.settings.map((setting) => setting.name));
  const unknown = [...updates.keys()].find((name) => !known.has(name));
  if (unknown !== undefined) {
    throw badRequest(`Setting "${unknown}" is not in this project`, 'settings');
  }

  const settings = project.settings.map(({ name, required }) => ({
    name,
    required: updates.has(name) ? updates.get(name) : required,
  }));
  const updated = await Project.findByIdAndUpdate(
    project._id,
    { $set: { settings } },
    { returnDocument: 'after', runValidators: true },
  );
  if (!updated) throw notFound('Project not found', 'id');
  res.status(200).json(updated);
}
