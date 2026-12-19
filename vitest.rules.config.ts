import { defineConfig } from 'vitest/config';

// Tests des règles Firestore : demandent l'émulateur (npm run test:rules).
export default defineConfig({
  test: {
    include: ['tests/rules.test.ts'],
    testTimeout: 20_000,
    hookTimeout: 30_000,
  },
});
