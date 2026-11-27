import { defineConfig } from 'vitest/config';
export default defineConfig({
  test: {
    include: ['inventory-be/tests/**/*.test.js', 'inventory-manager/tests/**/*.test.js'],
    coverage: {
      provider: 'v8', reporter: ['json-summary', 'json'],
      include: ['inventory-be/src/repositories/**/*.js', 'inventory-be/src/services/**/*.js', 'inventory-manager/src/services/**/*.js', 'inventory-manager/src/tools/**/*.js'],
      exclude: ['**/prompt.js'],
      thresholds: { statements: 90, branches: 90, functions: 90, lines: 90 }
    }
  }
});
