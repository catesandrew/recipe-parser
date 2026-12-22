import { defineConfig } from 'tsup';

// Transpile each file on its own, so dist/ mirrors src/. The unported modules
// resolve data/, test/data/ and package.json relative to their own directory.
export default defineConfig({
  entry: ['src/**/*.{js,ts}', '!src/**/*.d.ts'],
  format: ['cjs'],
  target: 'node24',
  bundle: false,
  sourcemap: true,
  clean: true,
  silent: true,
  // `strict` in tsconfig.json would add "use strict" to the unported modules too.
  // They were written as sloppy code: scrub-serious-eats.js evals page text such
  // as '05', a syntax error in strict code.
  esbuildOptions(options) {
    delete options.tsconfig;
    options.tsconfigRaw = { compilerOptions: { alwaysStrict: false } };
  },
});
