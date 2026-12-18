import mongoose from 'mongoose';

// Only setting names and whether each is blank. Values never reach the server.
const keySchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    isBlank: { type: Boolean, required: true },
  },
  { _id: false },
);

const environmentSchema = new mongoose.Schema(
  {
    projectId: { type: mongoose.Schema.Types.ObjectId, ref: 'Project', required: true },
    name: { type: String, required: true, trim: true },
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

environmentSchema.index({ projectId: 1, name: 1 }, { unique: true });

export const Environment =
  mongoose.models.Environment ?? mongoose.model('Environment', environmentSchema);
