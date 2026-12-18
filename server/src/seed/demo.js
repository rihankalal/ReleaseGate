// Demo data (DESIGN section 7, AC-47): "Demo project" with one debt overdue by two days.

import { Project, makeNameKey } from '../models/Project.js';
import { Environment } from '../models/Environment.js';
import { Check } from '../models/Check.js';
import { Debt } from '../models/Debt.js';
import { secretScan } from '../services/secretScan.js';
import { envDrift } from '../services/envDrift.js';
import { addDays, locationFor, MAX_DEBT_DAYS } from '../services/debtRules.js';
import { findOpenDebts } from '../services/debt.js';
import { judge, markCovered } from '../services/verdict.js';

export const DEMO_PROJECT_NAME = 'Demo project';
const DAYS_OVERDUE = 2;
const SETTINGS = ['DB_URL', 'API_URL'];
// Not a real password. Joined so the repository never holds it in one piece (SPEC).
const DEMO_FILE = { name: 'src/db.js', content: `const password = "${'demo-only-' + 'Pa55word'}";\n` };

async function findOrCreateProject() {
  const nameKey = makeNameKey(DEMO_PROJECT_NAME);
  return Project.findOneAndUpdate(
    { nameKey },
    {
      $set: {
        name: DEMO_PROJECT_NAME,
        settings: SETTINGS.map((name) => ({ name, required: true })),
        expectedFingerprints: [],
      },
    },
    { upsert: true, returnDocument: 'after', runValidators: true },
  );
}

async function createEnvironment(projectId, name, names) {
  const keys = names.map((key) => ({ name: key, isBlank: false }));
  return Environment.create({ projectId, name, nameKey: makeNameKey(name), keys });
}

/**
 * Replaces the demo project's environments, checks and debts. Touches no other project.
 * @param {{ fingerprintKey: string, today: string }} options today is YYYY-MM-DD in IST
 * @returns {Promise<{ projectId: string }>}
 */
export async function seedDemo({ fingerprintKey, today }) {
  const project = await findOrCreateProject();
  const projectId = project._id;
  for (const model of [Debt, Check, Environment]) await model.deleteMany({ projectId });

  const source = await createEnvironment(projectId, 'Development', SETTINGS);
  const target = await createEnvironment(projectId, 'Production', ['API_URL']);
  const envFindings = envDrift(String(projectId), project.settings, source, target);
  const saveDemoCheck = async (files, scanned, checkDate, extra) => {
    const openDebts = await findOpenDebts(projectId);
    const findings = markCovered(scanned, openDebts);
    return Check.create({
      projectId,
      sourceEnvId: source._id,
      targetEnvId: target._id,
      filesChecked: files,
      findings,
      ...judge({ findings, filesChecked: files }, openDebts, checkDate),
      ...extra,
    });
  };

  // The override happened on an older check, 3 days before the due date, as rule 2 allows.
  const dueDate = addDays(today, -DAYS_OVERDUE);
  const overriddenOn = addDays(dueDate, -MAX_DEBT_DAYS);
  const createdAt = new Date(`${overriddenOn}T12:00:00+05:30`);
  const [dbUrl] = envFindings;
  const checkId = new Check()._id;
  await Debt.create({
    projectId,
    checkId,
    findingType: dbUrl.type,
    fingerprint: dbUrl.fingerprint,
    location: locationFor(dbUrl, { findings: envFindings, targetEnvId: target._id }),
    severity: dbUrl.severity,
    owner: 'Asha',
    reason: 'Production database is not ready yet',
    dueDate,
    createdAt,
  });
  await saveDemoCheck(['src/app.js'], envFindings, overriddenOn, { _id: checkId, createdAt });
  const secretFindings = secretScan([DEMO_FILE], fingerprintKey);
  await saveDemoCheck([DEMO_FILE.name], [...secretFindings, ...envFindings], today);
  return { projectId: String(projectId) };
}
