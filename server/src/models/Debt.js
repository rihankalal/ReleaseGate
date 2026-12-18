import mongoose from 'mongoose';
import { SEVERITY } from '../services/severity.js';

export const DEBT_STATUS = Object.freeze({ OPEN: 'open', CLOSED: 'closed' });
export const CLOSE_REASON = Object.freeze({
  FIXED: 'fixed',
  FILE_REMOVED: 'file_removed',
  SETTING_REMOVED: 'setting_removed',
});

const DUE_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

// Where the problem was. An explicit schema with strict: 'throw' (not Mixed), so nothing
// unexpected, such as a code snippet or a value, can ever be stored here.
const locationFileSchema = new mongoose.Schema(
  {
    file: { type: String, required: true },
    line: { type: Number, required: true },
  },
  { _id: false, strict: 'throw' },
);

const locationSchema = new mongoose.Schema(
  {
    files: { type: [locationFileSchema], default: undefined }, // secret debt (D22)
    targetEnvId: { type: mongoose.Schema.Types.ObjectId, ref: 'Environment' }, // env debt (D1)
    setting: String, // env debt (D1)
  },
  { _id: false, strict: 'throw' },
);

/** Exactly one shape: secret debt has files only; env debt has targetEnvId and setting only. */
export function isValidLocation(location) {
  if (!location) return false;
  const hasFiles = Array.isArray(location.files) && location.files.length > 0;
  const hasTarget = location.targetEnvId != null;
  const hasSetting = typeof location.setting === 'string' && location.setting !== '';
  const hasAnyEnvField = hasTarget || location.setting != null;
  if (hasFiles) return !hasAnyEnvField;
  return hasTarget && hasSetting && !(location.files?.length > 0);
}

const debtSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    checkId: { type: mongoose.Schema.Types.ObjectId, ref: 'Check', required: true },
    findingType: { type: String, required: true },
    fingerprint: { type: String, required: true },
    location: {
      type: locationSchema,
      required: true,
      validate: {
        validator: isValidLocation,
        message: 'location must be either { files } (secret) or { targetEnvId, setting } (env)',
      },
    },
    severity: { type: String, enum: Object.values(SEVERITY), required: true },
    owner: { type: String, required: true, trim: true },
    reason: { type: String, required: true, trim: true },
    dueDate: { type: String, required: true, match: DUE_DATE_PATTERN },
    status: { type: String, enum: Object.values(DEBT_STATUS), default: DEBT_STATUS.OPEN },
    closeReason: { type: String, enum: Object.values(CLOSE_REASON) },
    closedAt: Date,
  },
  { timestamps: true },
);

// A problem can have at most one open debt (AC-36). Closed debts don't count.
debtSchema.index(
  { projectId: 1, fingerprint: 1 },
  { unique: true, partialFilterExpression: { status: DEBT_STATUS.OPEN } },
);

export const Debt = mongoose.models.Debt ?? mongoose.model('Debt', debtSchema);
