import { Project } from '../models/Project.js';
import { Environment, makeNameKey } from '../models/Environment.js';
import { notFound } from '../errors.js';

/** D5: setting names the project has never seen, as new required settings. */
function newRequiredSettings(project, keys) {
  const known = new Set(project.settings.map((setting) => setting.name));
  return keys
    .map((key) => key.name)
    .filter((name) => !known.has(name))
    .map((name) => ({ name, required: true }));
}

// PUT /api/projects/:id/environments/:name (DESIGN Flow A).
// Settings are saved before the environment: if the server fails between the two writes,
// an extra required setting blocks rather than a setting slipping through unrequired.
export async function putEnvironment(req, res) {
  const project = await Project.findById(req.params.id);
  if (!project) throw notFound('Project not found', 'id');

  const name = req.params.name.trim();
  const nameKey = makeNameKey(name);
  // Copy only the two allowed fields (the validator has already refused anything else).
  const keys = req.body.keys.map(({ name: keyName, isBlank }) => ({ name: keyName, isBlank }));

  const added = newRequiredSettings(project, keys);
  if (added.length > 0) {
    await Project.updateOne({ _id: project._id }, { $push: { settings: { $each: added } } });
  }

  // D30: same project + nameKey is the same environment. Update in place so the id never changes.
  const replaced = await Environment.findOneAndUpdate(
    { projectId: project._id, nameKey },
    { $set: { name, keys } },
    { returnDocument: 'after', runValidators: true },
  );
  if (replaced) {
    res.status(200).json(replaced);
    return;
  }
  const created = await Environment.create({ projectId: project._id, name, nameKey, keys });
  res.status(201).json(created);
}
