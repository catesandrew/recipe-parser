import process from 'node:process';
import { defineConfig } from 'vitest/config';

// The tests were ported from mocha and chai 1.8. Matcher differences:
// - `toStrictEqual` replaces `deep.equal`. Both treat a missing key and an
//   `undefined` value as different. `toStrictEqual` also compares prototypes.
// - `toBe` replaces `equal`. It uses `Object.is`, not `===`, so NaN equals itself
//   and 0 differs from -0.
export default defineConfig({
  test: {
    include: ['test/*.js'],
    // Measuring the coverage makes the code a few times slower. test/recommend.js
    // allows for that in its time limit.
    env: { COVERAGE: process.argv.includes('--coverage') ? '1' : '' },
    coverage: {
      // The compiled files only. dist/ also holds source maps and declarations.
      include: ['dist/**/*.js'],
      reporter: ['text'],
      // Just below what was measured for 1.0.0: 96.95, 94.25, 95.55 and 96.8 for the
      // shared parser, and 96.65, 87.29, 100 and 96.65 for the parsers of the sites.
      thresholds: {
        'src/parsing/**': {
          statements: 96,
          branches: 94,
          functions: 95,
          lines: 96,
        },
        // The normalization of quantities. The other files there hold only types.
        'src/model/**': {
          statements: 95,
          branches: 90,
          functions: 100,
          lines: 95,
        },
        'src/shopping/**': {
          statements: 95,
          branches: 90,
          functions: 100,
          lines: 95,
        },
        'src/recommend/**': {
          statements: 95,
          branches: 90,
          functions: 100,
          lines: 95,
        },
        'src/sites/**/parser.ts': {
          statements: 96,
          branches: 87,
          functions: 100,
          lines: 96,
        },
      },
    },
  },
});
