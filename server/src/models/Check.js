import mongoose from 'mongoose';
import { SEVERITY } from '../services/severity.js';
import { checkResults, VERDICT } from '../services/verdict.js';

// One finding (DESIGN §2, D27). Only masked previews and fingerprints: there is no field
// for code or a full secret, and strict: 'throw' refuses any field not listed here.
const findingSchema = new mongoose.Schema(
  {
    kind: { type: String, enum: ['secret', 'env'], required: true },
    type: { type: String, required: true },
    severity: { type: String, enum: Object.values(SEVERITY), required: true },
    file: String, // secret findings
    line: Number, // secret findings
    masked: String, // secret findings
    setting: String, // env findings
    fingerprint: { type: String, required: true },
    fix: { type: String, required: true },
    covered: { type: Boolean, required: true },
    expected: Boolean, // Medium and Low only (D35)
  },
  { strict: 'throw' }, // keeps its own _id: overrides point to it (item 5)
);

const FINDING_FIELDS = ['kind', 'type', 'severity', 'file', 'line', 'masked', 'setting', 'fingerprint', 'fix', 'covered', 'expected'];

function findingToJSON(finding) {
  const json = { id: String(finding._id) };
  for (const field of FINDING_FIELDS) {
    if (finding[field] !== undefined && finding[field] !== null) json[field] = finding[field];
  }
  return json;
}

const checkSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    sourceEnvId: { type: mongoose.Schema.Types.ObjectId, ref: 'Environment', required: true },
    targetEnvId: { type: mongoose.Schema.Types.ObjectId, ref: 'Environment', required: true },
    filesChecked: { type: [String], default: [] }, // names only
    filesRemoved: { type: [String], default: [] }, // names only
    findings: { type: [findingSchema], default: [] },
    score: { type: Number, required: true, min: 0, max: 100 },
    // Open debt when the check ran. Debt changes later, so a count read now would be wrong.
    debtCounts: {
      open: { type: Number, default: 0, min: 0 },
      overdue: { type: Number, default: 0, min: 0 },
    },
    verdict: { type: String, enum: Object.values(VERDICT), required: true },
    blockingReasons: { type: [String], default: [] },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => ({
        id: String(ret._id),
        projectId: String(ret.projectId),
        sourceEnvId: String(ret.sourceEnvId),
        targetEnvId: String(ret.targetEnvId),
        filesChecked: ret.filesChecked,
        filesRemoved: ret.filesRemoved,
        findings: ret.findings.map(findingToJSON),
        score: ret.score,
        results: checkResults(ret),
        verdict: ret.verdict,
        blockingReasons: ret.blockingReasons,
        createdAt: ret.createdAt,
      }),
    },
  },
);

checkSchema.index({ projectId: 1, createdAt: -1 });

export const Check = mongoose.models.Check ?? mongoose.model('Check', checkSchema);
