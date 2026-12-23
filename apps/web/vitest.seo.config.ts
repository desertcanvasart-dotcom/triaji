import { defineConfig } from 'vitest/config';
import { fileURLToPath } from 'node:url';

export default defineConfig({
  resolve: { alias: { '@': fileURLToPath(new URL('.', import.meta.url)) } },
  esbuild: { jsx: 'automatic' },
  test: { include: ['tests/seo/**/*.test.ts', 'tests/doctor/**/*.test.ts', 'tests/contact/**/*.test.ts', 'tests/payments/**/*.test.ts', 'tests/booking/**/*.test.ts', 'tests/triage/**/*.test.ts'], environment: 'node' },
});
