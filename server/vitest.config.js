import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    environment: 'node',
    // Makes this run's own database and drops it at the end (D31).
    globalSetup: ['./tests/globalSetup.js'],
    setupFiles: ['./tests/setup.js'],
    // Files in one run share that run's database, so they run one at a time.
    fileParallelism: false,
  },
});
