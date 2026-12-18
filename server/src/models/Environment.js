import mongoose from 'mongoose';
import { makeNameKey } from './Project.js';

// Only setting names and whether each is blank. Values never reach the server.
// strict: 'throw' is a second layer behind the validator: a key with any other field,
// such as `value`, makes Mongoose throw instead of quietly dropping the field.
const keySchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    isBlank: { type: Boolean, required: true },
  },
  { _id: false, strict: 'throw' },
);

const environmentSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    // The name as last typed, for display.
    name: { type: String, required: true, trim: true },
    // Case-insensitive identity within a project (D30): "Production" and "production" match.
    nameKey: { type: String, required: true },
    keys: { type: [keySchema], default: [] },
  },
  {
    timestamps: true,
    toJSON: {
      transform: (doc, ret) => ({
        id: String(ret._id),
        name: ret.name,
        keys: ret.keys.map(({ name, isBlank }) => ({ name, isBlank })),
      }),
    },
  },
);

environmentSchema.index({ projectId: 1, nameKey: 1 }, { unique: true });

export { makeNameKey };

export const Environment =
  mongoose.models.Environment ?? mongoose.model('Environment', environmentSchema);
