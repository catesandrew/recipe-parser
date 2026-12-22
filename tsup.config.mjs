import { defineConfig } from 'tsup';

// Transpile each file on its own, so dist/ mirrors src/. Modules resolve
// test/data/ and bin/ relative to their own directory.
export default defineConfig({
  entry: ['src/**/*.ts', '!src/**/*.d.ts'],
  format: ['cjs'],
  target: 'node24',
  bundle: false,
  sourcemap: true,
  clean: true,
  silent: true,
});
