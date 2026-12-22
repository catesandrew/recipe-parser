import { defineConfig } from 'tsup';
import pkg from './package.json' with { type: 'json' };

const shared = {
  target: 'node24',
  define: { __VERSION__: JSON.stringify(pkg.version) },
  sourcemap: true,
  silent: true,
};

// `npm run build` empties dist/ first. The builds run at the same time, so none
// of them may clean it.
export default defineConfig([
  {
    // CommonJS, for `require` and the CLI. Each file is transpiled on its own, so
    // dist/ mirrors src/ and the tests can load any module.
    ...shared,
    entry: ['src/**/*.{ts,js}', '!src/**/*.d.ts'],
    format: ['cjs'],
    bundle: false,
  },
  {
    // One ES module, because node needs file extensions in ES imports.
    ...shared,
    entry: ['src/index.ts'],
    format: ['esm'],
  },
  {
    // index.d.ts for `require` and index.d.mts for `import`.
    ...shared,
    entry: ['src/index.ts'],
    format: ['cjs', 'esm'],
    dts: { only: true },
  },
]);
