import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: [
      'tests/sim/**/*.test.ts',
      'tests/view/**/*.test.ts',
      'tests/debug/**/*.test.ts',
      'scripts/**/*.test.ts',
    ],
    environment: 'node',
  },
});
