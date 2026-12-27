import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/local/**/*.test.ts'],
    environment: 'node',
  },
});
