import { defineConfig } from 'vitest/config';

export default defineConfig({
  // Relative asset paths, so the build works from any folder on any static host.
  base: './',
  build: { target: 'es2022' },
  test: { include: ['tests/unit/**/*.test.ts'], testTimeout: 180_000 },
});
