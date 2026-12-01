import { defineConfig } from 'vite';

// Relative base so the build works under https://<user>.github.io/<repo>/.
// Only the editor is published; viewer.html is the agent's screenshot page (dev only).
export default defineConfig({
  base: './',
  build: { rollupOptions: { input: 'index.html' } },
});
