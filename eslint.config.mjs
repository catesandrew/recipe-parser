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
      'bin/{_,}scrub-recipe',
      'data/**/*.js',
      'src/**/*.js',
      'test/{data,golden}/*.js',
    ],
    languageOptions: { sourceType: 'commonjs', globals: globals.node },
  },
  {
    files: ['test/*.js'],
    languageOptions: { sourceType: 'module', globals: globals.node },
  },
  {
    // Legacy ES5 code. These recommended rules warn until the port: burn down in P5.
    files: ['bin/{_,}scrub-recipe', 'src/**/*.js', 'test/**/*.js'],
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
