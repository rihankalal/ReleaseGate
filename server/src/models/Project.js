import mongoose from 'mongoose';

/**
 * The key that makes project names unique (D13): trimmed, inner spaces collapsed, lowercased.
 * "Shop App", "shop app" and " Shop  App " all give "shop app".
 * @param {string} name
 * @returns {string}
 */
export function makeNameKey(name) {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

const settingSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    required: { type: Boolean, required: true },
  },
  { _id: false },
);

const projectSchema = new mongoose.Schema(
  {
    name: { type: String, required: true, trim: true },
    nameKey: { type: String, required: true, unique: true },
    settings: { type: [settingSchema], default: [] },
    // Findings the team marked as expected (D35). Fingerprints only, so nothing secret is stored.
    expectedFingerprints: { type: [String], default: [] },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => ({
        id: String(ret._id),
        name: ret.name,
        settings: ret.settings.map(({ name, required }) => ({ name, required })),
        createdAt: ret.createdAt,
        updatedAt: ret.updatedAt,
      }),
    },
  },
);

export const Project = mongoose.models.Project ?? mongoose.model('Project', projectSchema);
