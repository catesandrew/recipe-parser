// Pack the package, install the tarball in an empty directory, and use it the way
// a consumer does. The install gets the dependencies from the npm registry.
//
// The directory is made under $SMOKE_DIR, or the system temp directory. It must be
// outside this checkout, or node would find missing dependencies in node_modules/.
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import path from 'node:path';

const root = path.join(import.meta.dirname, '..');
const require = createRequire(import.meta.url);
const pkg = require('../package.json');
const tsc = require.resolve('typescript/bin/tsc');

const dir = fs.mkdtempSync(
  path.join(process.env.SMOKE_DIR ?? tmpdir(), 'recipe-parser-smoke-'),
);

// Use no npm credentials: read an empty user config, and drop the settings that
// `npm run` puts in the environment.
const userconfig = path.join(dir, 'empty.npmrc');
const env = Object.fromEntries(
  Object.entries(process.env).filter(([name]) => !/^npm_/i.test(name)),
);

function run(command, args, cwd = dir) {
  return execFileSync(command, args, {
    cwd,
    env,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'inherit'],
  });
}

function npm(args, cwd) {
  return run('npm', [...args, '--userconfig', userconfig], cwd);
}

function check(name, ok) {
  if (!ok) throw new Error(`smoke test failed: ${name}`);
  console.log(`ok - ${name}`);
}

// Parse every regression line, so that the two builds can be compared.
const lines = ['cooks-illustrated', 'serious-eats'].flatMap((name) =>
  require(`../test/data/${name}.js`).flatMap(Object.keys),
);
const useApi = `
const fs = require('node:fs');
const parsed = JSON.parse(fs.readFileSync('lines.json', 'utf8')).flatMap((line) =>
  ['se', 'ci', 'generic'].map((site) => {
    try {
      return api.parseIngredient(site, line);
    } catch (err) {
      return err.name;
    }
  }),
);
let unknown;
try {
  api.getParser('nope');
} catch (err) {
  unknown = err instanceof api.UnknownIdError;
}
console.log(JSON.stringify({ names: Object.keys(api).sort(), version: api.version, unknown, parsed }));
`;

function tsconfig(lib, files) {
  return JSON.stringify({
    compilerOptions: {
      strict: true,
      noEmit: true,
      module: 'nodenext',
      target: 'es2024',
      skipLibCheck: false,
      types: [],
      lib,
    },
    files,
  });
}

const files = {
  'package.json': '{ "private": true }',
  'empty.npmrc': '',
  'lines.json': JSON.stringify(lines),
  'use.cjs': `const api = require('recipe-parser');${useApi}`,
  'use.mjs': `import { createRequire } from 'node:module';
import * as api from 'recipe-parser';
import { parseIngredient } from 'recipe-parser';
const require = createRequire(import.meta.url);
if (parseIngredient !== api.parseIngredient) throw new Error('named import');${useApi}`,
  // A .mts file gets the types for `import`, a .cts file those for `require`.
  'types.mts': `import { getExporter, getParser, getScraper, parseIngredient, UnknownIdError, version } from 'recipe-parser';
import { scraperForUrl, siteForUrl, type Nutrition } from 'recipe-parser';
import type { Ingredient, ParsedIngredient, Recipe, SiteId } from 'recipe-parser';

const site: SiteId = 'atk';
const parsed: ParsedIngredient = parseIngredient(site, '1 cup sugar');
const first: Ingredient | undefined = Array.isArray(parsed)
  ? parsed[0]
  : parsed.isDivider ? parsed.ingredients[0] : parsed;
const recipe: Recipe = { title: 'Cake', ingredients: parsed, parsedUrl: {} };
const exported: Record<string, unknown> = getExporter('mgd').exportRecipe(recipe, version);
const scraped: Promise<Recipe[]> = getScraper('se').scrape('http://example.com/', {
  parseIngredient: (text) => ({ description: text }),
});
const generic: SiteId = siteForUrl('http://example.com/');
const calories: Promise<Nutrition['calories'][]> = scraperForUrl('http://example.com/')
  .scrape('http://example.com/', getParser(generic))
  .then((recipes) => recipes.map(({ nutrition }) => nutrition?.calories));
// @ts-expect-error an unknown site
parseIngredient('nope', '');
export { calories, exported, first, scraped, UnknownIdError };
`,
  'types.cts': `import recipeParser = require('recipe-parser');
export const parsed: recipeParser.ParsedIngredient = recipeParser.getParser('se').parseIngredient('1 egg');
`,
  // The global fetch and Response fit the types of this package.
  'dom.mts': `import { getParser, getScraper, type Fetch } from 'recipe-parser';
const fetches: Fetch[] = [globalThis.fetch, async (url, { signal }) => fetch(url, { signal })];
export const scraped = fetches.map((fetch) =>
  getScraper('se').scrape('http://example.com/', getParser('se'), { fetch, timeoutMs: 1000 }),
);
`,
  // No DOM library and no @types/node: the types must not need them.
  'tsconfig.json': tsconfig(['es2024'], ['types.mts', 'types.cts']),
  'tsconfig.dom.json': tsconfig(['es2024', 'dom'], ['dom.mts']),
};

try {
  for (const [name, content] of Object.entries(files)) {
    fs.writeFileSync(path.join(dir, name), content);
  }

  npm(['pack', '--silent', '--pack-destination', dir], root);
  npm([
    'install',
    '--no-audit',
    '--no-fund',
    `./${pkg.name}-${pkg.version}.tgz`,
  ]);

  const cjs = run(process.execPath, ['use.cjs']);
  const esm = run(process.execPath, ['use.mjs']);
  const { names, version, unknown, parsed } = JSON.parse(cjs);
  check('require', version === pkg.version && unknown);
  check('import gives what require gives', esm === cjs);
  check(`parses ${lines.length} lines`, parsed.length === lines.length * 3);
  // test/recipe-parser.js lists the names.
  check('exports', names.length === 13);

  // tsc prints its errors to stdout, which the exception does not show.
  for (const config of ['tsconfig.json', 'tsconfig.dom.json']) {
    execFileSync(process.execPath, [tsc, '--project', config], {
      cwd: dir,
      env,
      stdio: 'inherit',
    });
    check(`types with ${config}`, true);
  }

  const bin = path.join(dir, 'node_modules', '.bin', 'scrub-recipe');
  check('cli --version', run(bin, ['--version']).trim() === pkg.version);
  check('cli --help', run(bin, ['--help']).includes('Usage: scrub-recipe'));
} finally {
  fs.rmSync(dir, { recursive: true, force: true });
}
