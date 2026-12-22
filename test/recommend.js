import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var fs = require('fs'),
    path = require('path'),
    util = require('util'),
    cpu = require('./helpers/cpu-budget'),
    { assertLinear, cpuTime } = require('./support/cpu-time'),
    recipeParser = require('../'),
    tables = require('../dist/recommend/aliases'),
    keyOf = require('../dist/shopping/shopping-list').keyOf,
    inputs = require('./golden/recommend/recipes'),
    golden = require('./golden/recommend/recommendations.json');

var recommend = recipeParser.recommend;

// A recipe with the lines parsed by the rules of Cook's Illustrated.
function recipe(id, lines) {
  return { id: id, ingredients: lines.map(function(line) { return recipeParser.parseIngredient('ci', line); }) };
}

// The result for one recipe.
function check(have, lines, options) {
  return recommend(have, [recipe('a', lines)], options)[0];
}

function idsOf(results) {
  return results.map(function(result) { return result.recipeId; });
}

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

// A generator with a seed (mulberry32), so that a failure can be repeated.
function createRandom(seed) {
  return function() {
    seed = (seed + 0x6d2b79f5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function shuffle(items, random) {
  var result = items.slice();
  for (var i = result.length - 1; i > 0; i--) {
    var j = Math.floor(random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }
  return result;
}

describe('recommendation golden', function() {
  it('should have ten recipes and a result for each case', function() {
    expect(inputs.recipes()).toHaveLength(10);
    expect(Object.keys(golden)).toStrictEqual(Object.keys(inputs.cases));
  });

  Object.entries(inputs.cases).forEach(function([name, { have, options }]) {
    it('should match for: ' + name, function() {
      expect(recommend(have, inputs.recipes(), options)).toStrictEqual(golden[name]);
    });

    it('should not depend on the order of the input for: ' + name, function() {
      var random = createRandom(1);

      for (var i = 0; i < 20; i++) {
        expect(recommend(shuffle(have, random), shuffle(inputs.recipes(), random), options)).toStrictEqual(golden[name]);
      }
    });

    it('should not change its input for: ' + name, function() {
      var recipes = inputs.recipes();

      expect(recommend(deepFreeze(have.slice()), deepFreeze(recipes), deepFreeze({ ...options }))).toStrictEqual(golden[name]);
      expect(recipes).toStrictEqual(inputs.recipes());
    });
  });

  it('should cover everything with a full pantry, and nothing with an empty one', function() {
    expect(golden['full pantry'].every(function(result) { return result.coverage === 1 && !result.missingCount; })).toBe(true);
    // The recipe of water and salt needs only staples.
    expect(golden['empty pantry'].filter(function(result) { return result.coverage > 0; }).map(function(result) {
      return result.recipeId;
    })).toStrictEqual(['salted-water']);
  });
});

describe('ranking', function() {
  it('should sort by coverage, then missing ingredients, then id', function() {
    expect(idsOf(recommend(['milk', 'sugar'], [
      recipe('d', ['milk', 'sugar', 'cream', 'butter']), // 2 of 4
      recipe('c', ['milk', 'cream']), // 1 of 2
      recipe('b', ['sugar', 'cream']), // 1 of 2
      recipe('e', ['milk', 'sugar']), // all
      recipe('a', ['cream']) // nothing
    ]))).toStrictEqual(['e', 'b', 'c', 'd', 'a']);
  });

  it('should compare ids by their characters', function() {
    var recipes = ['b', 'a', 'B', '\u00e4', '10', '9'].map(function(id) { return recipe(id, ['milk']); });

    expect(idsOf(recommend([], recipes))).toStrictEqual(['10', '9', 'B', 'a', 'b', '\u00e4']);
  });

  it('should have a fixed order for different recipes with one id', function() {
    var recipes = [recipe('a', ['milk']), recipe('a', ['cream'])];

    expect(recommend([], recipes)).toStrictEqual(recommend([], recipes.slice().reverse()));
  });

  it('should fall back to the title and then the position', function() {
    var ingredients = [{ description: 'lime' }];

    expect(idsOf(recommend([], [ingredients, { title: 'Pie', ingredients: ingredients }, { id: 'x', title: 'y', ingredients: ingredients }])))
      .toStrictEqual(['Pie', 'recipe 1', 'x']);
  });

  it('should weigh each ingredient the same', function() {
    var result = check(['milk', '2 eggs'], ['1 cup milk', '4 eggs', '1 cup sugar']);

    expect(result.score).toBe(1.5);
    expect(result.coverage).toBe(0.5);
    expect(result.have).toStrictEqual(['milk']);
    expect(result.missingCount).toBe(2);
  });

  it('should count an ingredient that is there twice once', function() {
    var result = check([], ['1 cup sugar', '2 tablespoons sugar', 'milk']);

    expect(result.missing).toStrictEqual([
      { name: 'sugar', amounts: [{ amount: 1.125, unit: 'cup' }], notes: [] },
      { name: 'milk', amounts: [], notes: [] }
    ]);
  });
});

describe('options', function() {
  var recipes = [recipe('a', ['milk']), recipe('b', ['milk', 'cream']), recipe('c', ['cream', 'sugar'])];

  [
    ['no options', undefined, ['a', 'b', 'c']],
    ['minCoverage', { minCoverage: 0.5 }, ['a', 'b']],
    ['maxMissing', { maxMissing: 0 }, ['a']],
    ['limit', { limit: 2 }, ['a', 'b']],
    ['undefined options', { minCoverage: undefined, maxMissing: undefined, limit: undefined, pantry: undefined }, ['a', 'b', 'c']],
    ['a limit of 0', { limit: 0 }, []],
    ['a negative limit', { limit: -1 }, []],
    ['pantry', { pantry: ['Creams'] }, ['a', 'b', 'c']]
  ].forEach(function(row) {
    it('should support ' + row[0], function() {
      expect(idsOf(recommend(['milk'], recipes, row[1]))).toStrictEqual(row[2]);
    });
  });

  it('should ignore the default staples', function() {
    var result = check(['milk'], ['1 cup milk', '1 teaspoon table salt', 'freshly ground black pepper', '1 cup water', 'cooking spray']);

    expect(result).toStrictEqual({
      recipeId: 'a', score: 1, have: ['milk'], missing: [], missingCount: 0, coverage: 1, notes: []
    });
  });

  // What there is, a line of a recipe, and whether the one is the other.
  [
    ['2 bell peppers', '1 teaspoon black pepper', false], ['1 teaspoon black pepper', '2 bell peppers', false],
    ['2 peppers', '1 teaspoon pepper', false], ['1 teaspoon pepper', '2 peppers', false],
    ['pepper', '1 cup chopped peppers', false], ['peppers', 'pepper to taste', false],
    ['3 peppers', '1 pepper', true], ['peppers', '1 cup chopped peppers', true], ['pepper', '1 teaspoon pepper', true],
    ['2 chiles', '1 teaspoon chile', false], ['1 teaspoon cinnamon', '1 stick cinnamon', false],
    ['cinnamon sticks', '1 stick cinnamon', true], ['salt', '1 teaspoon salt', true], ['salt', '1 teaspoon sea salt', false],
    // Spoons are not the whole food, and the other way around.
    ['red pepper to taste', '2 red peppers', false], ['2 red peppers', 'red pepper to taste', false],
    ['red pepper flakes', '2 red peppers', false], ['2 red peppers', '1 teaspoon red pepper flakes', false],
    ['2 red peppers', 'pinch of red pepper', false], ['1 teaspoon red pepper', '2 red peppers', false],
    ['1 bunch coriander', '1 teaspoon coriander', false], ['1 teaspoon coriander', '1 bunch coriander', false],
    ['1 bulb fennel', '1 teaspoon fennel', false], ['1 teaspoon fennel', '1 bulb fennel', false],
    ['1 teaspoon coriander', '1 pinch coriander', true], ['1 bunch coriander', '1 cup coriander', true],
    // One product in both.
    ['1 stick unsalted butter', '1 tablespoon unsalted butter', true], ['1 bottle olive oil', '1 tablespoon olive oil', true],
    // Only a name is both.
    ['coriander', '1 teaspoon coriander', true], ['coriander', '1 bunch coriander', true],
    ['1 teaspoon coriander', 'coriander', true], ['1 bunch coriander', 'coriander', true]
  ].forEach(function(row) {
    it('should ' + (row[2] ? '' : 'not ') + 'take ' + row[0] + ' for ' + row[1], function() {
      ['ci', 'se'].forEach(function(site) {
        var result = recipeParser.recommend([row[0]], [[recipeParser.parseIngredient(site, row[1])]], { pantry: [] })[0];

        expect([result.have.length, result.missingCount]).toStrictEqual(row[2] ? [1, 0] : [0, 1]);
      });
    });
  });

  // A size does not hide the spoon form.
  [
    'large pinch', 'small pinch', 'large dash', 'medium pinch', 'big pinch', 'generous pinch', 'good pinch', 'healthy pinch',
    'tiny pinch', 'hefty pinch', 'heaping teaspoon', 'scant tablespoon', 'small splash', 'generous drizzle', 'large pinches',
    'a pinch', 'a dash', 'a splash', 'a drizzle', 'one pinch', '1 large pinch', 'a large pinch', '1 big dash', '1 large drizzle',
    '2 large pinches', 'a good splash'
  ].forEach(function(amount) {
    it('should not take the whole food for ' + amount + ', or the other way around', function() {
      ['ci', 'se'].forEach(function(site) {
        [['red pepper', '2 red peppers'], ['coriander', '1 bunch coriander'], ['fennel', '1 bulb fennel']].forEach(function([name, whole]) {
          ['', 'of '].forEach(function(of) {
            var line = amount + ' ' + of + name,
                find = function(have, text) {
                  return recommend([have], [[recipeParser.parseIngredient(site, text)]], { pantry: [] })[0];
                };

            expect(find(whole, line)).toMatchObject({ coverage: 0, missingCount: 1, notes: [] });
            expect(find(line, whole)).toMatchObject({ coverage: 0, missingCount: 1, notes: [] });
            // A bare `red pepper` is the vegetable.
            expect(find(name, line).coverage).toBe(name === 'red pepper' ? 0 : 1);
          });
        });
      });
    });
  });

  it('should need both forms of a name', function() {
    var lines = ['1 bunch coriander', '1 teaspoon coriander', 'coriander'];

    expect(check([], lines).missing.map(function(item) { return item.amounts; }))
      .toStrictEqual([[{ amount: 1, unit: 'bunch' }], [{ amount: 1, unit: 'tsp' }]]);
    expect(check(['2 teaspoons coriander'], lines)).toMatchObject({ coverage: 0.5, missingCount: 1 });
    expect(check(['1 bunch coriander', '2 teaspoons coriander'], lines).coverage).toBe(1);
    // The line without an amount is the one spice.
    expect(check(['1 bunch coriander'], ['coriander', '1 teaspoon coriander'])).toMatchObject({ coverage: 0, missingCount: 1 });
    expect(check(['1 lemon', '1 teaspoon lemon'], ['zest of 1 lemon']).have).toStrictEqual(['lemon']);
    expect(check(['1 teaspoon lemon'], ['zest of 1 lemon']).have).toStrictEqual([]);
  });

  it('should tell pepper the spice from peppers', function() {
    ['pepper to taste', '1 teaspoon pepper', 'freshly ground pepper', 'salt and pepper to taste'].forEach(function(line) {
      expect([line, check([], ['2 eggs', line]).missingCount]).toStrictEqual([line, 1]);
    });
    ['1 pepper', '2 peppers', '1 water chestnut'].forEach(function(line) {
      expect([line, check([], ['2 eggs', line]).missingCount]).toStrictEqual([line, 2]);
    });
    expect(check([], ['1 teaspoon pepper', '2 peppers']).missing)
      .toStrictEqual([{ name: 'peppers', amounts: [{ amount: 2, unit: 'each' }], notes: [] }]);
  });

  it('should replace the default staples', function() {
    var names = function(options) {
      return check([], ['1 cup water', '1 cup milk'], options).missing.map(function(item) { return item.name; });
    };

    expect(names()).toStrictEqual(['milk']);
    expect(names({ pantry: ['milk'] })).toStrictEqual(['water']);
    expect(names({ pantry: [] })).toStrictEqual(['water', 'milk']);
    expect(check([], ['2 scallions'], { pantry: ['green onions'] }).missing).toStrictEqual([]);
  });
});

describe('optional ingredients', function() {
  [
    '1 tablespoon chives, optional',
    '1 tablespoon chives (optional)',
    'chives, for garnish',
    '1 cup cream or milk, optional',
    '1 cup chives, chopped, for garnish',
    'chives for garnish',
    '2 limes, cut into wedges for garnish',
    '1 tablespoon chives, optional but nice'
  ].forEach(function(line) {
    it('should ignore ' + line, function() {
      var result = check(['eggs'], ['2 eggs', line]);

      expect(result.coverage).toBe(1);
      expect(result.have).toStrictEqual(['eggs']);
      expect(result.missing).toStrictEqual([]);
    });
  });

  [
    '1 cup parsley, plus more for garnish',
    '1 cup parsley, chopped, plus extra, for garnish',
    '1 cup parsley plus more for garnish',
    '1 cup parsley, half for garnish',
    '1 cup garnish mix'
  ].forEach(function(line) {
    it('should need ' + line, function() {
      expect(check(['eggs'], ['2 eggs', line])).toMatchObject({ coverage: 0.5, missingCount: 1 });
    });
  });

  it('should ignore a section only if all of its heading says so', function() {
    var missingUnder = function(heading) {
      return recommend([], [[{ description: heading, isDivider: true, ingredients: [{ description: 'chives' }] }]])[0].missingCount;
    };

    ['Garnish', 'garnishes:', 'For the garnish', 'Topping', 'Toppings (optional)', 'Optional'].forEach(function(heading) {
      expect([heading, missingUnder(heading)]).toStrictEqual([heading, 0]);
    });
    ['Soup and Garnish', 'Garnish and sauce', 'Crumb topping', 'Optional sauce and soup', 'Soup'].forEach(function(heading) {
      expect([heading, missingUnder(heading)]).toStrictEqual([heading, 1]);
    });
  });

  it('should ignore a section for the garnish', function() {
    expect(recommend([], [{ id: 'a', ingredients: [
      { description: 'Garnishes', isDivider: true, ingredients: [{ description: 'chives' }] }, { description: 'eggs' }
    ] }])[0].missing).toStrictEqual([{ name: 'eggs', amounts: [], notes: [] }]);
  });

  it('should still need an ingredient that is also a garnish', function() {
    expect(check([], ['1 cup parsley', 'parsley, for garnish']).missing)
      .toStrictEqual([{ name: 'parsley', amounts: [{ amount: 1, unit: 'cup' }], notes: [] }]);
  });
});

describe('alternatives', function() {
  it('should need only one of them', function() {
    ['butter', 'margarine'].forEach(function(name) {
      var result = check([name], ['butter or margarine']);

      expect(result.have).toStrictEqual([name]);
      expect(result.coverage).toBe(1);
    });
    expect(check([], ['butter or margarine']).missing)
      .toStrictEqual([{ name: 'butter', amounts: [], notes: ['or margarine'] }]);
  });

  it('should need none of them if one is a staple', function() {
    expect(check([], ['butter or margarine'], { pantry: ['margarine'] }).missing).toStrictEqual([]);
  });
});

describe('amounts', function() {
  // What is there, the line of the recipe, and what is missing, if anything.
  [
    [['4 eggs'], '4 eggs'],
    [['1 dozen eggs'], '4 eggs'],
    [['2 eggs'], '4 eggs', 2, 'each', 0.5],
    [['1 egg', '2 eggs'], '4 eggs', 1, 'each', 0.75],
    [['1 cup flour'], '2 1/2 cups flour', 1.5, 'cup', 0.4],
    [['4 tablespoons flour'], '1 cup flour', 0.75, 'cup', 0.25],
    [['16 tablespoons flour'], '1 cup flour'],
    [['125 g flour'], '1 cup flour'],
    [['1 cup flour'], '250 g flour', 125, 'g', 0.5],
    [['\u00bd cup milk'], '1 cup milk', 0.5, 'cup', 0.5],
    [['0.1 pound butter', '0.2 pound butter'], '0.3 pound butter'],
    [['1 lime'], '1 to 2 limes'],
    [['1 lime'], '2 to 3 limes', { min: 1, max: 2 }, 'each', 0.5],
    [['1 to 2 limes'], '2 limes', 1, 'each', 0.5],
    [['0 eggs'], '2 eggs', 2, 'each', 0],
    [['1 (14-ounce) can black beans'], '2 (14-ounce) cans black beans', 1, 'can', 0.5]
  ].forEach(function([have, line, amount, unit, part]) {
    it('should compare ' + have.join(' and ') + ' with ' + line, function() {
      var result = check(have, [line]);

      expect(result.notes).toStrictEqual([]);
      if (amount === undefined) {
        expect(result.missing).toStrictEqual([]);
        expect(result.coverage).toBe(1);
      } else {
        expect(result.have).toStrictEqual([]);
        expect(result.missing[0].amounts).toHaveLength(1);
        expect(result.missing[0].amounts[0]).toMatchObject({ amount: amount, unit: unit });
        expect(result.coverage).toBe(part);
      }
    });
  });

  // Numbers that are not exact, and units that convert.
  [
    ...['1/3', '2/3', '1 1/3', '2 1/3', '1/7', '3/7', '1/9', '1/6', '1/8'].map(function(amount) {
      return [[amount + ' cup milk'], amount + ' cup milk'];
    }),
    [['16 teaspoons sugar'], '1/3 cup sugar'],
    [['1/3 cup sugar'], '16 teaspoons sugar'],
    [['1/3 cup sugar', '1/3 cup sugar', '1/3 cup sugar'], '1 cup sugar'],
    [['1/9 pound butter'], '1/9 pound butter'],
    [['16 ounces butter'], '1 pound butter'],
    [['1 pound butter'], '453.59 g butter']
  ].forEach(function([have, line]) {
    it('should find enough in ' + have.join(' and ') + ' for ' + line, function() {
      var [result] = recommend(have, [recipe('a', [line])], { maxMissing: 0, minCoverage: 1 });

      expect(result).toMatchObject({ score: 1, coverage: 1, missing: [], missingCount: 0, notes: [] });
    });
  });

  // Equal amounts in other units. The ones marked `inexact` differ in the last digit, so they
  // are only enough with a tolerance. The coverage is rounded, so look at what is missing. The
  // parsers read `144/7` as `14 4/7`, so the quantity does not come from them.
  [
    [['1/3 cup milk'], '48/3', '16/3'], [['2/3 cup milk'], '96/3', '32/3'],
    [['1/6 cup milk'], '48/6', '16/6'], [['1/9 cup milk'], '48/9', '16/9'],
    [['3/7 cup milk'], '144/7', '48/7'], // inexact
    [['6/7 cup milk'], '288/7', '96/7'], // inexact
    [['3/11 cup milk'], '144/11', '48/11'], // inexact
    [['0.1 cup milk', '0.2 cup milk'], '14.4', '4.8'], // inexact
    [['0.3 cup milk', '0.4 cup milk'], '33.6', '11.2'], // inexact
    [['0.7 cup milk', '0.7 cup milk'], '67.2', '22.4'] // inexact
  ].forEach(function([have, teaspoons, tablespoons]) {
    [[teaspoons, 'teaspoons'], [tablespoons, 'tablespoons']].forEach(function([quantity, measurement]) {
      it('should find ' + quantity + ' ' + measurement + ' in ' + have.join(' and '), function() {
        expect(recommend(have, [[{ quantity: quantity, measurement: measurement, description: 'milk' }]])[0])
          .toMatchObject({ have: ['milk'], missing: [], missingCount: 0, coverage: 1, notes: [] });
      });
    });
  });

  it('should still find a small shortage', function() {
    expect(check(['0.99 cup milk'], ['1 cup milk'])).toMatchObject({ coverage: 0.99, missingCount: 1 });
  });

  // It is there, but the user has to check whether it is enough.
  [
    ['1 head garlic', '4 garlic cloves'],
    ['100 g walnuts', '2 cups walnuts'],
    ['1 to 20 eggs', '4 eggs'], // too wide to be a range
    ['4 eggs', '1 to 20 eggs'],
    ['1 can black beans', '2 (14-ounce) cans black beans'],
    ['2 limes', 'limes']
  ].forEach(function(row) {
    it('should not compare ' + row[0] + ' with ' + row[1], function() {
      var result = check([row[0]], [row[1]]);

      expect(result.coverage).toBe(1);
      expect(result.missing).toStrictEqual([]);
      expect(result.notes).toStrictEqual([result.have[0] + ': amount not compared']);
    });
  });

  it('should say that a part of what is there was not compared', function() {
    ['4 garlic cloves', '4 cloves garlic'].forEach(function(line) {
      expect(check(['3 garlic cloves', '1 head garlic'], [line])).toMatchObject({
        coverage: 0.75, have: [], missing: [{ amounts: [{ amount: 1, unit: 'each' }] }],
        notes: ['garlic cloves: amount not compared']
      });
      expect(check(['4 garlic cloves', '1 head garlic'], [line])).toMatchObject({ coverage: 1, notes: [] });
    });
    expect(check(['1 (14-ounce) can beans', '1 (28-ounce) can beans'], ['2 (14-ounce) cans beans']))
      .toMatchObject({ coverage: 0.5, notes: ['beans: amount not compared'] });
  });

  it('should not count one thing for two ingredients', function() {
    var lines = ['1 cup butter', '1 cup butter or margarine'];

    [lines, lines.slice().reverse()].forEach(function(order) {
      expect(check(['1 cup butter'], order)).toMatchObject({
        have: ['butter'], score: 1, coverage: 0.5,
        missing: [{ name: 'butter', amounts: [{ amount: 1, unit: 'cup' }], notes: ['or margarine'] }]
      });
      expect(check(['1 1/2 cups butter'], order).score).toBe(1.5);
      expect(check(['2 cups butter'], order)).toMatchObject({ have: ['butter', 'butter'], coverage: 1 });
      expect(check(['32 tablespoons butter'], order).coverage).toBe(1);
      expect(check(['1 cup butter', '1 cup margarine'], order).coverage).toBe(1);
      expect(check(['butter'], order).coverage).toBe(1);
    });
    // Nothing is left for the second one, up to rounding errors.
    expect(check(['1/3 cup butter'], ['16 teaspoons butter', '1/3 cup butter or margarine']).score).toBe(1);
    expect(check(['1/3 cup butter'], ['16 teaspoons butter', '1/3 cup butter or margarine']).missing[0].amounts[0].amount)
      .toBeCloseTo(1 / 3, 9);
    // Each recipe can use all of it.
    expect(recommend(['1 cup butter'], [recipe('a', ['1 cup butter']), recipe('b', ['1 cup butter'])])
      .map(function(result) { return result.coverage; })).toStrictEqual([1, 1]);
  });

  it('should assume that a name without an amount is enough', function() {
    var result = check(['flour'], ['20 cups flour']);

    expect(result.coverage).toBe(1);
    expect(result.notes).toStrictEqual([]);
    expect(check(['flour', '1 cup flour'], ['20 cups flour']).notes).toStrictEqual(['flour: amount not compared']);
  });

  it('should not compare an uncertain amount of a recipe', function() {
    var unclear = { quantity: '1 cup minus 2', measurement: 'tablespoons', description: 'jam' };

    expect(recommend(['1 cup jam'], [[unclear]])[0].notes).toStrictEqual(['jam: amount not compared']);
    expect(recommend([], [[unclear]])[0].missing)
      .toStrictEqual([{ name: 'jam', amounts: [], notes: ['1 cup minus 2 tablespoons'] }]);
  });

  it('should compare what it can', function() {
    var result = check(['1 cup basil'], ['2 cups basil', '3 sprigs basil']);

    expect(result.missing).toStrictEqual([{ name: 'basil', amounts: [{ amount: 1, unit: 'cup' }], notes: [] }]);
    expect(result.coverage).toBe(0.75);
    expect(result.notes).toStrictEqual(['basil: amount not compared']);
  });

  it('should keep the notes of the recipe', function() {
    expect(check([], ['2 large eggs']).missing[0].notes).toStrictEqual(['large']);
  });
});

describe('names', function() {
  it('should match like the shopping list', function() {
    [
      ['Large Onions', 'onion'],
      ['jalape\u00f1o', '2 jalapenos'],
      ['fresh thyme', '1 teaspoon chopped thyme'],
      ['whole milk', '1 cup whole milk'],
      ['ground beef', '1 pound ground beef']
    ].forEach(function(row) {
      expect(check([row[0]], [row[1]]).coverage).toBe(1);
    });
  });

  it('should need the fruit for its juice', function() {
    ['juice of 1 lemon', 'Juice of one lemon', 'juice of a lemon', 'juice of 1 lemon, strained'].forEach(function(line) {
      expect([line, check(['1 lemon'], [line])]).toMatchObject([line, { have: ['lemon'], missing: [], coverage: 1, notes: [] }]);
      expect([line, check(['lemons'], [line]).coverage]).toStrictEqual([line, 1]);
      expect([line, check(['lemon juice'], [line]).coverage]).toStrictEqual([line, 0]);
    });
    expect(check(['1 lemon'], ['juice of 2 large lemons'])).toMatchObject({
      coverage: 0.5, missing: [{ name: 'lemons', amounts: [{ amount: 1, unit: 'each' }], notes: ['juice only', 'large'] }]
    });
    expect(check(['1 lemon'], ['juice of 1/2 lemon']).coverage).toBe(1);
    expect(check([], ['juice of 1 lemon']).missing)
      .toStrictEqual([{ name: 'lemon', amounts: [{ amount: 1, unit: 'each' }], notes: ['juice only'] }]);
    // The juice and a whole one need two.
    expect(check(['1 lemon'], ['juice of 1 lemon', '1 lemon, sliced']).coverage).toBe(0.5);
  });

  it('should not compare the amount of a zest', function() {
    expect(check(['1 lemon'], ['zest of 1 lemon']))
      .toMatchObject({ have: ['lemon'], missing: [], coverage: 1, notes: ['lemon: amount not compared'] });
    expect(check([], ['zest of 2 lemons']).missing)
      .toStrictEqual([{ name: 'lemons', amounts: [], notes: ['zest of 2 lemons'] }]);
    // One lemon gives both.
    expect(check(['1 lemon'], ['juice of 1 lemon', 'zest of 1 lemon'])).toMatchObject({ coverage: 1, missing: [] });
  });

  it('should leave other juices alone', function() {
    // The last one is a known limit: the parsers give the juice no fruit.
    [['pineapple', 'juice of 1 can pineapple'], ['lemon', '2 tablespoons lemon juice'], ['lemon', 'juice of lemon'],
      ['2 lemons', 'juice of 1 to 9 lemonades'], ['juice', 'juice of 1 lemon']].forEach(function(row) {
      expect([row, check([row[0]], [row[1]]).coverage]).toStrictEqual([row, 0]);
    });
    expect(check(['1 lemon'], ['juice and zest of 1 lemon'])).toMatchObject({ have: ['lemon'], missing: [{ name: 'juice' }] });
  });

  it('should keep different products apart', function() {
    [
      ['flour', '1 cup all-purpose flour'],
      ['milk', '1 cup whole milk'],
      ['garlic', '1 teaspoon garlic powder'],
      ['coriander', '1 cup cilantro'],
      ['beef', '1 pound ground beef'],
      ['minced beef', '1 pound ground beef']
    ].forEach(function(row) {
      expect(check([row[0]], [row[1]]).coverage).toBe(0);
    });
  });

  it('should have at least 25 synonyms, each once', function() {
    var synonyms = tables.aliases.map(function(pair) { return keyOf(pair[1]); }),
        names = tables.aliases.map(function(pair) { return keyOf(pair[0]); });

    expect(tables.aliases.length).toBeGreaterThanOrEqual(25);
    expect(new Set(synonyms).size).toBe(synonyms.length);
    // A canonical name is no synonym, or a match would depend on the direction.
    expect(names.filter(function(name) { return synonyms.includes(name); })).toStrictEqual([]);
  });

  tables.aliases.forEach(function([name, synonym]) {
    it('should match ' + name + ' and ' + synonym, function() {
      expect(keyOf(name)).not.toBe(keyOf(synonym));
      [[name, synonym], [synonym, name]].forEach(function([have, needed]) {
        expect(recommend([have], [[{ description: needed }]])[0].have).toStrictEqual([needed]);
      });
    });
  });

  it('should find the names that the parsers cut', function() {
    ['tofu', 'tomatillos', 'tomatoes', 'tortillas'].forEach(function(name) {
      expect(check([name], ['4 ' + name]).coverage).toBe(1);
      expect(check(['2 ' + name], ['4 ' + name]).coverage).toBe(0.5);
    });
  });
});

describe('odd input', function() {
  it('should return nothing for no recipes', function() {
    expect(recommend([], [])).toStrictEqual([]);
    expect(recommend(['eggs'], [])).toStrictEqual([]);
  });

  it('should cover nothing of a recipe without ingredients', function() {
    expect(recommend(['eggs'], [{ id: 'a', ingredients: [{}, { quantity: '2' }] }, { id: 'b', ingredients: [] }])
      .map(function(result) { return result.coverage; })).toStrictEqual([0, 0]);
  });

  it('should ignore empty texts', function() {
    expect(recommend(['', '  ', ',', '()', '2'], [recipe('a', ['2 eggs'])])[0].coverage).toBe(0);
  });

  it('should never throw for a text in `have`', function() {
    var random = createRandom(42),
        pieces = ['1', '1/2', '0', '\u00bd', '1/0', '1e999', '-', ' ', '  ', '(', ')', ',', '.', '%', '\\', '$&', '\n', '\0', '\ud800',
          '\ud83e\udd5a', '\u0301', 'cup', 'lb', 'or', 'and', 'to', 'plus', 'minus', 'x', 'eggs', 'flour', '__proto__', 'constructor',
          'optional', '(14-ounce)', 'cans', 'tomatoes', 'T', 'c', '<b>', '[a-z]*'],
        texts = Array.from({ length: 5000 }, function(_, i) {
          return Array.from({ length: Math.floor(random() * 12) }, function() {
            return i % 2 ? pieces[Math.floor(random() * pieces.length)] : String.fromCharCode(Math.floor(random() * 65536));
          }).join(i % 4 === 1 ? ' ' : '');
        }),
        recipes = [recipe('a', ['4 eggs', '1 cup flour'])];

    texts.forEach(function(text) {
      var [result] = recommend([text], recipes);

      if (!(result.coverage >= 0 && result.coverage <= 1)) throw new Error('coverage for ' + JSON.stringify(text));
    });
    expect(recommend(texts, recipes)).toHaveLength(1);
  }, 60000);
});

describe('limits', function() {
  it('should reject too many recipes or texts', function() {
    expect(function() { recommend(new Array(10001).fill('egg'), []); }).toThrow(RangeError);
    expect(function() { recommend([], new Array(100001).fill([])); }).toThrow(RangeError);
    expect(recommend(new Array(10000).fill('egg'), [])).toStrictEqual([]);
  });

  it('should read only the first 200 characters of a text in `have`', function() {
    var pad = function(name, length) { return name + ' '.repeat(length - name.length); };

    expect(check([pad('butter', 200) + 'scotch'], ['1 cup butter']).coverage).toBe(1);
    expect(check([pad('2 eggs', 200) + 'and milk'], ['2 eggs', 'milk']).have).toStrictEqual(['eggs']);
    expect(check([pad('butter', 194) + 'scotch'], ['1 cup butter']).coverage).toBe(0);
  });

  it('should count only the first 300 ingredients, and say so', function() {
    var ingredients = Array.from({ length: 301 }, function(_, i) { return { description: 'spice ' + i }; }),
        [first] = recommend([], [ingredients.slice(0, 300)]),
        [cut] = recommend([], [ingredients]);

    expect(first.missingCount).toBe(300);
    expect(first.notes).toStrictEqual([]);
    expect(cut.missingCount).toBe(300);
    expect(cut.notes).toStrictEqual(['only the first 300 ingredients count']);
  });

  // The timeouts are above the time limit, so that a slow run fails with the time that it took.
  it('should take linear time for a very long text', function() {
    assertLinear(function(count) {
      expect(recommend(['1 '.repeat(count), 'egg '.repeat(count)], [recipe('a', ['1 egg'])])[0].coverage).toBe(0);
    }, 125000);
  }, 60000);

  it('should take linear time for things in cans of different sizes', function() {
    assertLinear(function(count) {
      var have = Array.from({ length: count }, function(_, i) { return '1 (' + (i + 1) + '-ounce) can beans'; });

      expect(recommend(have, [recipe('a', ['1 can beans'])])).toHaveLength(1);
    }, 2500);
  }, 60000);

  // It took 3.8 s to compare every size with every recipe.
  it('should look up the size of a can', function() {
    var have = Array.from({ length: 10000 }, function(_, i) { return '1 (' + (i + 1) + '-ounce) can beans'; }),
        recipes = Array.from({ length: 400 }, function(_, i) { return recipe('r' + i, ['2 (15-ounce) cans beans']); }),
        withoutRecipes = cpuTime(function() { recommend(have, []); }),
        results,
        time = cpuTime(function() { results = recommend(have, recipes); });

    expect(results).toHaveLength(400);
    expect(results[0].coverage).toBe(0.5);
    // Reading what there is takes the most time.
    expect(time - withoutRecipes).toBeLessThan(cpu.budget(1000));
  }, 60000);

  it('should take linear time for recipes of 20 ingredients', function() {
    var random = createRandom(7),
        lines = inputs.recipes().flatMap(function(item) { return item.ingredients; }),
        recipes = Array.from({ length: 5000 }, function(_, i) {
          return { id: 'recipe-' + i, ingredients: shuffle(lines, random).slice(0, 20) };
        });

    assertLinear(function(count) {
      expect(recommend(inputs.cases['some of it'].have, recipes.slice(0, count))).toHaveLength(count);
    }, 1250);
  }, 60000);
});

describe('README example of the recommendation', function() {
  it('should print what its comments say', function() {
    var readme = fs.readFileSync(path.join(import.meta.dirname, '..', 'README.md'), 'utf8'),
        section = readme.split('## Find a recipe for what you have')[1],
        code = /```ts\n([^]*?)```/.exec(section)[1],
        expected = code.match(/^\/\/ .*/gm).map(function(line) { return line.slice(3); }),
        script = code.replace(/^import (\{[^}]*\}) from 'recipe-parser';/, 'const $1 = api;'),
        printed = [];

    new Function('api', 'console', script)(recipeParser, {
      log: function() { printed.push(util.formatWithOptions.apply(null, [{ breakLength: Infinity }].concat(Array.from(arguments)))); }
    });
    expect(printed).toStrictEqual(expected);
  });
});
