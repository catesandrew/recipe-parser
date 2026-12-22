import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var fs = require('fs'),
    path = require('path'),
    ts = require('typescript');

// The errors of examples that the compiler reads from memory, as files next to
// package.json, so that 'recipe-parser' resolves to this package. This is a separate test
// file, because the compiler reports wrong errors in a process that has loaded the package.
function findErrors(examples, extraOptions) {
  var root = path.join(import.meta.dirname, '..'),
      files = new Map(examples.map(function(code, index) {
        return [path.join(root, 'readme-example-' + index + '.mts'), code];
      })),
      options = Object.assign({
        target: ts.ScriptTarget.ES2024, module: ts.ModuleKind.NodeNext, types: ['node'],
        strict: true, skipLibCheck: true, noEmit: true
      }, extraOptions),
      host = ts.createCompilerHost(options),
      readFile = host.readFile,
      fileExists = host.fileExists;

  host.getCurrentDirectory = function() { return root; };
  host.readFile = function(name) { return files.get(path.normalize(name)) ?? readFile(name); };
  host.fileExists = function(name) { return files.has(path.normalize(name)) || fileExists(name); };

  var program = ts.createProgram(Array.from(files.keys()), options, host);
  return ts.getPreEmitDiagnostics(program).map(function(diagnostic) {
    return ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
  });
}

describe('README examples', function() {
  it('should have the right types', function() {
    var readme = fs.readFileSync(path.join(import.meta.dirname, '..', 'README.md'), 'utf8'),
        examples = Array.from(readme.matchAll(/```ts\n([^]*?)```/g), function(match) { return match[1]; });

    expect(examples.length).toBeGreaterThanOrEqual(5);
    expect(findErrors(examples)).toStrictEqual([]);
  }, 60000);
});

describe('types of the shopping list', function() {
  var code = [
    "import { buildShoppingList, parseIngredient } from 'recipe-parser';",
    "import type { Recipe, ShoppingIngredient, ShoppingListOptions, ShoppingRecipe } from 'recipe-parser';",
    'declare const id: string | undefined;',
    'declare const scraped: Recipe;',
    "const lines: readonly ShoppingIngredient[] = [parseIngredient('ci', '1 lime'), { quantity: id, description: 'x' }];",
    "const section = { description: 'Sauce', isDivider: true, ingredients: lines } as const;",
    'const recipes: readonly ShoppingRecipe[] = [{ id, title: id, ingredients: [section, lines] }];',
    "const options: ShoppingListOptions = { pantry: id === undefined ? undefined : (['salt'] as const) };",
    'buildShoppingList(recipes, options);',
    'buildShoppingList([scraped, lines, ...recipes]);'
  ].join('\n');

  it('should take read-only and undefined values with exactOptionalPropertyTypes', function() {
    expect(findErrors([code], { exactOptionalPropertyTypes: true })).toStrictEqual([]);
    expect(findErrors([code])).toStrictEqual([]);
  }, 60000);

  it('should reject what is not an ingredient', function() {
    expect(findErrors([code + '\nbuildShoppingList([{ ingredients: [1] }]);'])).toHaveLength(1);
  }, 60000);
});

describe('types of the recommendation', function() {
  var code = [
    "import { parseIngredient, recommend } from 'recipe-parser';",
    "import type { Recommendation, RecommendOptions, ShoppingRecipe } from 'recipe-parser';",
    'declare const count: number | undefined;',
    'declare const names: readonly string[] | undefined;',
    "const have = ['1 lime'] as const;",
    "const recipes: readonly ShoppingRecipe[] = [{ id: undefined, ingredients: parseIngredient('ci', '1 lime') }];",
    'const options: RecommendOptions = { minCoverage: count, maxMissing: count, limit: count, pantry: names };',
    'const results: Recommendation[] = recommend(have, recipes, options);',
    'recommend(have, recipes, { limit: results[0]?.missingCount });'
  ].join('\n');

  it('should take read-only and undefined values with exactOptionalPropertyTypes', function() {
    expect(findErrors([code], { exactOptionalPropertyTypes: true })).toStrictEqual([]);
    expect(findErrors([code])).toStrictEqual([]);
  }, 60000);

  it('should reject an option of another type', function() {
    expect(findErrors([code + "\nrecommend(have, recipes, { limit: '1' });"])).toHaveLength(1);
  }, 60000);
});
