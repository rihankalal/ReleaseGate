import { defineConfig } from 'vite';
import react from '@vitejs/plugin-react';

const API_SERVER = 'http://localhost:4000';
// Fixed port. 5173 is used by another project on this machine, so ReleaseGate uses 5180.
const CLIENT_PORT = 5180;

export default defineConfig({
  plugins: [react()],
  server: {
    port: CLIENT_PORT,
    // Fail with a clear error if the port is taken, instead of quietly moving to another one.
    strictPort: true,
    // The browser calls /api on the Vite dev server, which forwards it to Express.
    // One origin for the browser, so no CORS setup is needed.
    proxy: {
      '/api': API_SERVER,
    },
  },
});
