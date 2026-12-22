import js from '@eslint/js';
import { defineConfig, globalIgnores } from 'eslint/config';
import globals from 'globals';
import tseslint from 'typescript-eslint';

export default defineConfig([
  globalIgnores(['coverage/', 'dist/']),
  js.configs.recommended,
  {
    files: ['**/*.ts'],
    extends: [tseslint.configs.recommended],
  },
  {
    files: [
      'bin/scrub-recipe',
      'src/data/*.js',
      'test/{data,golden,helpers,support}/**/*.js',
    ],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
  },
  {
    files: ['test/*.js'],
    languageOptions: { sourceType: 'module', globals: globals.node },
  },
  {
    files: ['scripts/*.mjs'],
    languageOptions: { globals: globals.node },
  },
  {
    // Legacy ES5 tests.
    files: ['test/**/*.js'],
    rules: {
      'no-cond-assign': 'warn',
      'no-constant-condition': 'warn',
      'no-control-regex': 'warn',
      'no-prototype-builtins': 'warn',
      'no-redeclare': 'warn',
      'no-unused-vars': 'warn',
      'no-useless-assignment': 'warn',
      'no-useless-escape': 'warn',
    },
  },
]);
