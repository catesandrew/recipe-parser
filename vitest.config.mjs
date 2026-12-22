import { defineConfig } from 'vitest/config';

// The tests were ported from mocha and chai 1.8. Matcher differences:
// - `toStrictEqual` replaces `deep.equal`. Both treat a missing key and an
//   `undefined` value as different. `toStrictEqual` also compares prototypes.
// - `toBe` replaces `equal`. It uses `Object.is`, not `===`, so NaN equals itself
//   and 0 differs from -0.
export default defineConfig({
  test: {
    include: ['test/*.js'],
    coverage: {
      include: ['dist/**'],
      reporter: ['text'],
    },
  },
});
