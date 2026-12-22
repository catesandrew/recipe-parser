import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var fs = require('fs'),
    path = require('path'),
    util = require('util'),
    assertLinear = require('./support/cpu-time').assertLinear,
    recipeParser = require('../'),
    shopping = require('../dist/shopping/aisles'),
    nameParts = require('../dist/shopping/names'),
    inputs = require('./golden/shopping/recipes'),
    listGolden = require('./golden/shopping/shopping-list.json'),
    scenariosGolden = require('./golden/shopping/scenarios.json'),
    aislesGolden = require('./golden/shopping/aisles.json');

var build = recipeParser.buildShoppingList;

// A recipe with the lines parsed by the rules of Cook's Illustrated.
function recipe(id, lines) {
  return { id: id, ingredients: lines.map(function(line) { return recipeParser.parseIngredient('ci', line); }) };
}

function itemsOf(list) {
  return list.aisles.flatMap(function(aisle) { return aisle.items; });
}

// The items for lines that each are a recipe of their own: `a`, `b` and so on.
function itemsFor(lines) {
  return itemsOf(build(lines.map(function(line, i) { return recipe(String.fromCharCode(97 + i), [line]); })));
}

function deepFreeze(value) {
  if (value && typeof value === 'object') {
    Object.values(value).forEach(deepFreeze);
    Object.freeze(value);
  }
  return value;
}

describe('shopping list golden', function() {
  it('should match for five recipes', function() {
    expect(inputs.recipes()).toHaveLength(5);
    expect(build(inputs.recipes())).toStrictEqual(listGolden);
  });

  ['ci', 'se'].forEach(function(site) {
    it('should match for the scenarios with the parser ' + site, function() {
      expect(inputs.scenarios).toHaveLength(scenariosGolden[site].length);
      inputs.scenarios.forEach(function(lines, i) {
        var recipes = inputs.scenarioRecipes(site, lines);

        expect(inputs.summarize(build(recipes))).toStrictEqual(scenariosGolden[site][i]);
        expect(inputs.summarize(build(recipes.slice().reverse()))).toStrictEqual(scenariosGolden[site][i]);
      });
    });
  });

  it('should not depend on the order of the recipes', function() {
    var recipes = inputs.recipes();

    recipes.forEach(function(_recipe, i) {
      var rotated = recipes.slice(i).concat(recipes.slice(0, i));

      expect(build(rotated)).toStrictEqual(listGolden);
      expect(build(rotated.reverse())).toStrictEqual(listGolden);
    });
  });

  it('should not change its input', function() {
    var recipes = inputs.recipes(),
        options = { pantry: ['flour'] };

    expect(build(deepFreeze(recipes), deepFreeze(options)).aisles).not.toHaveLength(0);
    expect(recipes).toStrictEqual(inputs.recipes());
  });
});

describe('merging', function() {
  [
    ['units of one kind', ['1 cup flour', '8 tablespoons flour'], [{ amount: 1.5, unit: 'cup' }]],
    ['mass and volume by density', ['200 g flour', '1 cup flour'], [{ amount: 325, unit: 'g' }]],
    ['volume and mass by density', ['1 cup flour', '125 grams flour'], [{ amount: 2, unit: 'cup' }]],
    ['counts', ['1 onion', '2 onions'], [{ amount: 3, unit: 'each' }]],
    ['a dozen', ['2 eggs', '1 dozen eggs'], [{ amount: 14, unit: 'each' }]],
    ['ranges', ['1 to 2 limes', '3 limes'], [{ amount: { min: 4, max: 5 }, unit: 'each' }]],
    ['a number and a range', ['3 limes', '1 to 2 limes'], [{ amount: { min: 4, max: 5 }, unit: 'each' }]],
    ['numbers without noise', ['0.1 pound butter', '0.2 pound butter'], [{ amount: 0.3, unit: 'lb' }]],
    ['no units that do not convert', ['1 cup basil', '2 sprigs basil', '1 cup basil'],
      [{ amount: 2, unit: 'cup' }, { amount: 2, unit: 'sprig' }]],
    ['no mass and volume without a density', ['1 cup walnuts', '100 grams walnuts'],
      [{ amount: 1, unit: 'cup' }, { amount: 100, unit: 'g' }]],
    ['cans of one size', ['1 (14-ounce) can black beans', '2 (14 oz) cans black beans'],
      [{ amount: 3, unit: 'can', size: { amount: 14, unit: 'oz' } }]],
    ['cans of one size in other units', ['1 (1-pound) can black beans', '1 (16-ounce) can black beans'],
      [{ amount: 2, unit: 'can', size: { amount: 1, unit: 'lb' } }]],
    ['no cans of almost one size', ['1 (14-ounce) can black beans', '1 (400 g) can black beans'],
      [{ amount: 1, unit: 'can', size: { amount: 14, unit: 'oz' } },
        { amount: 1, unit: 'can', size: { amount: 400, unit: 'g' } }]],
    ['no size in mass and volume', ['1 (8 oz) can black beans', '1 (8 ml) can black beans'],
      [{ amount: 1, unit: 'can', size: { amount: 8, unit: 'oz' } },
        { amount: 1, unit: 'can', size: { amount: 8, unit: 'ml' } }]],
    ['no cans of different sizes', ['1 (14-ounce) can black beans', '1 (28-ounce) can black beans'],
      [{ amount: 1, unit: 'can', size: { amount: 14, unit: 'oz' } },
        { amount: 1, unit: 'can', size: { amount: 28, unit: 'oz' } }]]
  ].forEach(function(row) {
    it('should add up ' + row[0], function() {
      var items = itemsFor(row[1]);

      expect(items).toHaveLength(1);
      expect(items[0].amounts).toStrictEqual(row[2]);
    });
  });

  // The parsers split these lines at `and` or `or`. The second list is flat.
  [
    ['1 and 1/2 cups milk', [['milk', [{ amount: 1.5, unit: 'cup' }], []]]],
    ['one and a half cups milk', [['milk', [{ amount: 1.5, unit: 'cup' }], []]]],
    ['1 or 2 cups milk', [['milk', [{ amount: { min: 1, max: 2 }, unit: 'cup' }], []]]],
    ['1 and 2 cups milk', [['milk', [], ['1 and 2']]]],
    ['1 cup and 2 tablespoons milk', [['milk', [{ amount: 1.125, unit: 'cup' }], []]]],
    ['1 pound and 4 ounces beef', [['beef', [{ amount: 1.25, unit: 'lb' }], []]]],
    ['1 pound and 450 grams beef', [['beef', [], ['1 pound and 450 grams']]]],
    ['1 or 1/2 cup milk', [['milk', [], ['1 or 1/2']]]],
    ['1 cup sugar and a pinch of salt',
      [['sugar', [{ amount: 1, unit: 'cup' }], []], ['salt', [{ amount: 1, unit: 'pinch' }], []]]]
  ].forEach(function(row) {
    it('should put the parts together of ' + row[0], function() {
      var parsed = recipeParser.parseIngredient('ci', row[0]);

      [[parsed], [parsed].flat()].forEach(function(ingredients) {
        expect(itemsOf(build([ingredients])).map(function(item) { return [item.name, item.amounts, item.notes]; }))
          .toStrictEqual(row[1]);
      });
    });
  });

  // The parsers leave a part of these amounts in the description.
  [
    ['200 g flour', 'flour', { amount: 200, unit: 'g' }],
    ['250ml milk', 'milk', { amount: 250, unit: 'ml' }],
    ['1/2 lb. ground beef', 'ground beef', { amount: 0.5, unit: 'lb' }],
    ['1 lb 4 oz beef', 'beef', { amount: 1.25, unit: 'lb' }],
    ['1 lb, 4 oz beef', 'beef', { amount: 1.25, unit: 'lb' }],
    ['1 cup plus 2 tablespoons flour', 'flour', { amount: 1.125, unit: 'cup' }],
    ['1\u00bd cups milk', 'milk', { amount: 1.5, unit: 'cup' }],
    ['\u00bd cup milk', 'milk', { amount: 0.5, unit: 'cup' }],
    ['two thirds cup milk', 'milk', { amount: 0.6666666666666666, unit: 'cup' }],
    ['half a cup of milk', 'milk', { amount: 0.5, unit: 'cup' }],
    ['two limes', 'limes', { amount: 2, unit: 'each' }],
    ['2 pkg yeast', 'yeast', { amount: 2, unit: 'package' }],
    ['2 x 14-ounce cans tomatoes', 'tomatoes', { amount: 2, unit: 'can', size: { amount: 14, unit: 'oz' } }],
    ['2 cloves', 'cloves', { amount: 2, unit: 'clove' }]
  ].forEach(function(row) {
    it('should split the amount and the name of ' + row[0], function() {
      expect(itemsFor([row[0]]).map(function(item) { return [item.name, item.amounts, item.notes]; }))
        .toStrictEqual([[row[1], [row[2]], []]]);
    });
  });

  it('should ignore case, plurals, accents and modifiers, and keep the first name', function() {
    [
      ['Large Onions', 'onion', 'finely chopped onions'],
      ['jalape\u00f1os', 'Jalapeno'],
      ['extra-virgin olive oil', 'extra virgin olive oil'],
      ['boneless, skinless chicken thighs', 'Boneless skinless chicken thigh'],
      ['fresh bay leaves', 'bay leaf (Turkish)']
    ].forEach(function(names) {
      var items = itemsOf(build([names.map(function(name) { return { description: name }; })]));

      expect(items.map(function(item) { return item.name; })).toStrictEqual([names[0]]);
    });
  });

  it('should keep different products apart', function() {
    [
      ['garlic', 'garlic powder'],
      ['tomatoes', 'diced tomatoes'],
      ['basil', 'dried basil'],
      ['flour', 'bread flour'],
      ['fresh', 'large']
    ].forEach(function(names) {
      expect(itemsOf(build([names.map(function(name) { return { description: name }; })]))).toHaveLength(2);
    });
    expect(itemsFor(['2 cloves garlic', '1 teaspoon garlic powder']).map(function(item) {
      return [item.name, item.amounts];
    })).toStrictEqual([
      ['garlic cloves', [{ amount: 2, unit: 'each' }]],
      ['garlic powder', [{ amount: 1, unit: 'tsp' }]]
    ]);
  });

  // Each pair must be two items, whatever the parser does with the first word.
  [
    ['fresh pasta', 'pasta'], ['toasted sesame oil', 'sesame oil'], ['crushed pineapple', 'pineapple'],
    ['fresh yeast', 'yeast'], ['medium grain rice', 'rice'], ['medium-grain rice', 'rice'],
    ['cold brew coffee', 'coffee'], ['fresh mozzarella', 'mozzarella'], ['fresh tuna', 'tuna'],
    ['fresh chorizo', 'chorizo'], ['fresh bread crumbs', 'bread crumbs'], ['small shells', 'shells'],
    ['sliced almonds', 'almonds'], ['shredded fresh mozzarella', 'mozzarella'], ['shredded wheat', 'wheat'], ['diced green chiles', 'green chiles'],
    ['finely ground cornmeal', 'ground cornmeal'], ['cooked rice', 'rice'], ['smoked paprika', 'paprika'],
    ['milk (whole)', 'milk (skim)'], ['milk (whole)', 'milk'], ['milk (2%)', 'milk'], ['milk, whole', 'milk, skim'],
    ['chicken broth (low-sodium)', 'chicken broth'], ['peanuts (salted)', 'peanuts (unsalted)'],
    ['boiling onions', 'onions'], ['pearl onions', 'onions'], ['green onions', 'onions'],
    ['cubed steak', 'steak'], ['chopped liver', 'liver'], ['chopped steak', 'steak'], ['chopped beef', 'beef'],
    ['boiling potatoes', 'potatoes'], ['boiling bacon', 'bacon'], ['boiling chicken', 'chicken'],
    ['boiling fowl', 'fowl'], ['boiling sausage', 'sausage'], ['beaten rice', 'rice'],
    ['crushed wheat', 'wheat'], ['minced chicken', 'chicken'], ['minced turkey', 'turkey'],
    ['minced veal', 'veal'], ['minced clams', 'clams'], ['large lima beans', 'lima beans'],
    ['small red beans', 'red beans'], ['small white beans', 'white beans'], ['medium firm tofu', 'firm tofu'],
    ['ripe plantains', 'plantains'], ['cream cheese', 'cream'], ['ice cream', 'cream'],
    ['sweet potatoes', 'potatoes'], ['hot dogs', 'dogs'], ['pie crust', 'pie']
  ].concat([
    'spaghetti', 'penne', 'tagliatelle', 'pappardelle', 'fettuccine', 'linguine', 'gnocchi', 'lasagne',
    'lasagna sheets', 'angel hair', 'bucatini', 'cannelloni', 'capellini', 'cavatelli', 'fettucine', 'fusilli',
    'linguini', 'macaroni', 'manicotti', 'orecchiette', 'ramen', 'rice noodles', 'rigatoni', 'soba',
    'tagliolini', 'tortelloni', 'udon', 'vermicelli', 'ziti'
  ].flatMap(function(shape) {
    return [['fresh ' + shape, shape], ['fresh ' + shape, 'dried ' + shape], ['dried ' + shape, shape]];
  })).forEach(function(pair) {
    it('should not merge ' + pair[0] + ' and ' + pair[1], function() {
      ['ci', 'se'].forEach(function(site) {
        var recipes = pair.map(function(name, i) {
              return { id: 'r' + i, ingredients: [recipeParser.parseIngredient(site, '1 cup ' + name)] };
            }),
            items = itemsOf(build(recipes));

        expect(items).toHaveLength(2);
        items.forEach(function(item) { expect(item.amounts).toStrictEqual([{ amount: 1, unit: 'cup' }]); });
      });
    });
  });

  it('should put a variant in front of the name, wherever it stands', function() {
    var items = itemsFor(['1 cup whole milk', '1 cup milk (whole)', '1 cup milk, whole', '1 cup milk (skim), warmed']);

    expect(items.map(function(item) { return [item.name, item.amounts, item.notes]; })).toStrictEqual([
      ['skim milk', [{ amount: 1, unit: 'cup' }], ['warmed']], ['whole milk', [{ amount: 3, unit: 'cup' }], []]
    ]);
  });

  it('should keep what it removes from a name as a note, except work for the cook', function() {
    var items = itemsOf(build([[
      { quantity: '1', description: 'onion' }, { quantity: '1', description: 'large ripe chopped onion (Vidalia)' },
      { quantity: '1', description: 'onions', direction: 'peeled, preferably organic' }
    ]]));

    expect(items.map(function(item) { return [item.name, item.amounts, item.notes]; })).toStrictEqual([
      ['onion', [{ amount: 3, unit: 'each' }], ['large', 'ripe', 'Vidalia', 'peeled', 'preferably organic']]
    ]);
  });

  it('should not take the work of the cook for a product', function() {
    var items = itemsOf(build([[{ quantity: '2', description: 'tomatoes', direction: 'diced' }]]));

    expect([items[0].name, items[0].notes]).toStrictEqual(['tomatoes', ['diced']]);
  });

  it('should read a percentage as a part of the name', function() {
    ['ci', 'se'].forEach(function(site) {
      var parse = function(line) { return recipeParser.parseIngredient(site, line); },
          summary = function(ingredients) {
            return itemsOf(build([ingredients])).map(function(item) { return [item.name, item.amounts, item.notes]; });
          };

      expect(summary([parse('2% milk'), parse('1 cup 2% milk')]))
        .toStrictEqual([['2% milk', [{ amount: 1, unit: 'cup' }], []]]);
      expect(summary([recipeParser.normalizeIngredient(parse('2% milk')), parse('1 cup milk')]))
        .toStrictEqual([['2% milk', [], []], ['milk', [{ amount: 1, unit: 'cup' }], []]]);
      expect(summary([parse('70% dark chocolate')])).toStrictEqual([['70% dark chocolate', [], []]]);
      expect(summary([parse('1.5% milk, warmed')])).toStrictEqual([['1.5% milk', [], ['warmed']]]);
      expect(summary([parse('2% milk and cream')])).toStrictEqual([['2% milk', [], []], ['cream', [], ['2']]]);
    });
  });

  it('should not take cubes of steak for cubed steak', function() {
    expect(itemsFor(['1 pound steak, cubed', '1 pound steak']).map(function(item) { return [item.name, item.amounts]; }))
      .toStrictEqual([['steak', [{ amount: 2, unit: 'lb' }]]]);
  });

  it('should put back a word that the Serious Eats parser moved', function() {
    var ingredients = ['1 pound ground beef', '1 pound beef', '1 cup frozen peas'].map(function(line) {
      return recipeParser.parseIngredient('se', line);
    });

    expect(itemsOf(build([ingredients])).map(function(item) { return item.name; }))
      .toStrictEqual(['beef', 'ground beef', 'frozen peas']);
  });
});

describe('notes', function() {
  var notesFor = function(ingredients) {
    return itemsOf(build([{ id: 'a', ingredients: ingredients }])).map(function(item) {
      return [item.name, item.amounts, item.notes];
    });
  };

  it('should keep a qualifier of the unit as a note', function() {
    expect(itemsFor(['1 heaping cup flour', '1 cup flour']).map(function(item) { return [item.amounts, item.notes]; }))
      .toStrictEqual([[[{ amount: 2, unit: 'cup' }], ['heaping']]]);
  });

  it('should keep remarks once', function() {
    expect(notesFor([
      { quantity: '2', measurement: 'large', description: 'eggs' },
      { quantity: '1', measurement: 'large', description: 'egg' },
      { quantity: 'about 3', description: 'eggs', alt: 'or 1 cup' }
    ])).toStrictEqual([['eggs', [{ amount: 6, unit: 'each' }], ['large', 'about', 'or 1 cup']]]);
  });

  it('should keep the text of an amount that is not understood', function() {
    expect(notesFor([
      { quantity: '2', measurement: 'blobs', description: 'jam' },
      { quantity: '1 cup minus 2', measurement: 'tablespoons', description: 'jam' },
      { quantity: '1 cup 240', measurement: 'ml', description: 'jam' },
      { measurement: 'pinch', description: 'jam' },
      { description: 'jam', direction: 'to taste' }
    ])).toStrictEqual([['jam', [], ['2 blobs', '1 cup minus 2 tablespoons', '1 cup 240 ml', 'pinch', 'to taste']]]);
  });

  it('should never add up an uncertain amount', function() {
    var normalized = { amount: 5, unit: 'cup', kind: 'volume', uncertain: true, note: '5 or so', text: '5 or so cups' };

    expect(notesFor([{ quantity: '1', measurement: 'cup', description: 'milk' }, { description: 'milk', normalized: normalized }]))
      .toStrictEqual([['milk', [{ amount: 1, unit: 'cup' }], ['5 or so']]]);
  });

  [
    ['2 T bone steaks', [['T bone steaks', [], ['2 T']]]],
    ['1 cup minus 1 tbsp sugar', [['minus 1 tbsp sugar', [], ['1 cup minus 1 tbsp']]]],
    ['1,000 g flour', [['000 g flour', [], ['1 000 g flour']]]],
    ['2 lb beef and pork', [['beef', [{ amount: 2, unit: 'lb' }], []], ['pork', [], ['2']]]]
  ].forEach(function(row) {
    it('should not guess the amount of ' + row[0], function() {
      expect(notesFor([recipeParser.parseIngredient('ci', row[0])])).toStrictEqual(row[1]);
    });
  });

  it('should not count an ingredient that lost its unit in a flat list', function() {
    ['ci', 'se'].forEach(function(site) {
      var parse = function(line) { return recipeParser.parseIngredient(site, line); },
          beef = ['beef', [{ amount: 2, unit: 'lb' }], []],
          pork = ['pork', [], ['2']];

      expect(notesFor(parse('2 lb beef and pork'))).toStrictEqual([beef, pork]);
      expect(notesFor([parse('2 lb beef and pork')])).toStrictEqual([beef, pork]);
      expect(notesFor([parse('1 cup milk'), parse('2 lb beef and pork')].flat()))
        .toStrictEqual([beef, pork, ['milk', [{ amount: 1, unit: 'cup' }], []]]);
      expect(notesFor([parse('1 cup milk'), parse('2 lb beef and pork and veal')].flat()).slice(0, 3))
        .toStrictEqual([beef, pork, ['veal', [], ['2']]]);
    });
  });

  it('should count the next line of a flat list', function() {
    expect(notesFor(['1 cup milk', '2 lb beef', '2 onions', '1 lb pork', '1 egg'].map(function(line) {
      return recipeParser.parseIngredient('ci', line);
    })).map(function(row) { return [row[0], row[1][0].amount, row[1][0].unit]; })).toStrictEqual([
      ['onions', 2, 'each'], ['beef', 2, 'lb'], ['pork', 1, 'lb'], ['egg', 1, 'each'], ['milk', 1, 'cup']
    ]);
  });

  it('should keep the headings of sections', function() {
    expect(notesFor([
      { description: 'For the sauce', isDivider: true, ingredients: [
        [{ description: 'cream' }],
        { description: 'Garnish', isDivider: true, ingredients: [{ description: 'cream' }] }
      ] }
    ])).toStrictEqual([['cream', [], ['For the sauce', 'Garnish']]]);
  });

  it('should list each alternative', function() {
    expect(notesFor(recipeParser.parseIngredient('ci', 'butter or margarine')))
      .toStrictEqual([['butter', [], ['or margarine']], ['margarine', [], ['or butter']]]);
  });

  it('should name at most 20 alternatives', function() {
    var group = function(size) {
          return [{ description: 'Or', isDivider: true, ingredients: Array.from({ length: size }, function(_, i) {
            return { description: 'food' + String(i).padStart(2, '0') };
          }) }];
        },
        few = notesFor(group(21)),
        many = notesFor(group(25));

    few.forEach(function(row) { expect(row[2]).toHaveLength(20); });
    expect(few[0][2].at(-1)).toBe('or food20');
    many.forEach(function(row) {
      expect(row[2]).toHaveLength(21);
      expect(row[2]).not.toContain('or ' + row[0]);
      expect(row[2].at(-1)).toBe('or 4 more');
    });
  });

  it('should use an amount that is already normalized', function() {
    expect(notesFor(recipeParser.normalizeIngredient([{ quantity: '2', measurement: 'cups', description: 'milk' }])))
      .toStrictEqual([['milk', [{ amount: 2, unit: 'cup' }], []]]);
  });
});

describe('amounts that a caller passes', function() {
  var milk = function(amount, unit) {
    return { description: 'milk', normalized: { amount: amount, unit: unit || 'cup', kind: 'volume', text: 'some' } };
  };

  [NaN, Infinity, -Infinity, -1, '2', null, {}, { min: 1, max: NaN }, { min: 2, max: 1 }].forEach(function(amount) {
    it('should not add up ' + util.inspect(amount), function() {
      expect(itemsOf(build([[milk(1), milk(amount)]])).map(function(item) { return [item.amounts, item.notes]; }))
        .toStrictEqual([[[{ amount: 1, unit: 'cup' }], ['some']]]);
    });
  });

  it('should keep amounts apart when the sum is too large', function() {
    var max = Number.MAX_VALUE;

    expect(itemsOf(build([[milk(max), milk(max)]])).map(function(item) { return [item.amounts, item.notes]; }))
      .toStrictEqual([[[{ amount: max, unit: 'cup' }, { amount: max, unit: 'cup' }], ['too large to add up']]]);
    expect(itemsOf(build([[milk({ min: 1, max: max }), milk(max)]]))[0].amounts).toHaveLength(2);
    expect(JSON.stringify(build([[milk(max), milk(max), milk(max, 'gallon')]]))).not.toContain('null');
  });

  it('should share nothing with its input', function() {
    var recipes = [[milk({ min: 1, max: 2 })], [recipeParser.normalizeIngredient({ quantity: '1-2', description: 'limes' })]],
        before = structuredClone(recipes),
        mutate = function(value) {
          Object.keys(value).forEach(function(key) {
            if (value[key] && typeof value[key] === 'object') { mutate(value[key]); }
            value[key] = 'changed';
          });
        };

    mutate(build(recipes));
    expect(recipes).toStrictEqual(before);
  });
});

describe('aisles', function() {
  inputs.names.forEach(function(name) {
    it('should match golden for ' + name, function() {
      expect(shopping.findAisle(name)).toBe(aislesGolden[name]);
    });
  });

  it('should cover every aisle in the golden', function() {
    expect(Object.keys(aislesGolden)).toStrictEqual(inputs.names);
    expect(new Set(Object.values(aislesGolden))).toStrictEqual(new Set(shopping.aisles));
  });

  // Neither name has a word of the table.
  it('should ask the classifier about an unknown ingredient, or else say Other', function() {
    expect(shopping.findAisle('batter')).toBe('Seafood');
    expect(shopping.findAisle('batter')).toBe('Seafood');
    expect(shopping.findAisle('xyzzy')).toBe('Other');
    expect(shopping.findAisle('')).toBe('Other');
  });

  it('should be fast for a very long name', function() {
    shopping.findAisle('xyzzy'); // trains the classifier, once
    assertLinear(function(count) {
      var unknown = 'xyzzy '.repeat(count);

      expect(shopping.findAisle(unknown)).toBe('Other');
      expect(shopping.findAisle('onion ' + unknown)).toBe('Produce');
    }, 25000);
  }, 60000);

  it('should not take a part of a word from a long name', function() {
    // The limit of 200 characters is in the middle of 'cornstarch'.
    expect(shopping.findAisle('milk ' + 'z'.repeat(190) + ' cornstarch')).toBe('Dairy');
  });

  it('should find canned food in its own aisle', function() {
    var aisleFor = function(line) { return build([recipe('a', [line])]).aisles[0].aisle; };

    expect(aisleFor('1 can tomatoes')).toBe('Canned');
    expect(aisleFor('3 ripe tomatoes')).toBe('Produce');
    expect(aisleFor('1 can beer')).toBe('Beverages');
    expect(aisleFor('1 can xyzzy')).toBe('Canned');
  });

  // The names that were in the wrong aisle.
  [
    ['hot dog buns', 'Bakery'], ['water chestnuts', 'Canned'], ['cream of mushroom soup', 'Canned'],
    ['tuna in oil', 'Canned'], ['Tuna in olive oil', 'Canned'], ['potato chips', 'Pantry and Baking'],
    ['pumpkin pie spice', 'Spices'], ['lemon extract', 'Pantry and Baking'], ['apple butter', 'Condiments'],
    ['canned tomatoes', 'Canned'], ['crushed red pepper', 'Spices'], ['crushed pineapple', 'Canned'], ['tomatoes with garlic salt', 'Produce'],
    ['mozzarella in water', 'Dairy'], ['frozen corn with butter', 'Frozen'],
    ['chili flakes', 'Spices'], ['red chili flakes', 'Spices'], ['granulated garlic', 'Spices'], ['powdered ginger', 'Spices'],
    ['dried minced onion', 'Spices'], ['chili paste', 'Condiments'], ['hot pepper sauce', 'Condiments'], ['coconut cream', 'Canned']
  ].forEach(function(row) {
    it('should find ' + row[0] + ' in ' + row[1], function() {
      expect(shopping.findAisle(row[0])).toBe(row[1]);
      expect(build([[{ quantity: '1', measurement: 'cup', description: row[0] }]]).aisles[0].aisle).toBe(row[1]);
    });
  });

  it('should have a fixed order, with the items by name', function() {
    var list = build([['xyzzy', 'water', 'salt', 'milk', 'Leeks', 'apples', 'kale'].map(function(name) {
      return { description: name };
    })]);

    expect(list.aisles.map(function(aisle) {
      return [aisle.aisle].concat(aisle.items.map(function(item) { return item.name; }));
    })).toStrictEqual([
      ['Produce', 'apples', 'kale', 'Leeks'], ['Dairy', 'milk'], ['Spices', 'salt'], ['Beverages', 'water'],
      ['Other', 'xyzzy']
    ]);
  });
});

describe('pantry', function() {
  var staples = function(names, options) {
    return itemsOf(build([names.map(function(name) { return { description: name }; })], options))
      .filter(function(item) { return item.pantry; })
      .map(function(item) { return item.name; });
  };
  var names = ['Kosher salt', 'freshly ground black pepper', 'cold water', 'Cooking spray', 'flour', 'bell pepper'];

  it('should mark the default staples, and keep them on the list', function() {
    expect(staples(names)).toStrictEqual(['Cooking spray', 'freshly ground black pepper', 'Kosher salt', 'cold water']);
    expect(itemsOf(build([names.map(function(name) { return { description: name }; })]))).toHaveLength(6);
  });

  ['ci', 'se'].forEach(function(site) {
    // The items of a line, each with whether it is a staple.
    var check = function(line, options) {
      var ingredients = recipeParser.parseIngredient(site, line);
      return itemsOf(build([{ id: 'a', ingredients: ingredients }], options)).map(function(item) { return item.pantry; });
    };

    [
      'salt to taste', 'pepper to taste', 'kosher salt, to taste', 'black pepper to taste', 'salt as needed',
      'water as needed', 'pepper for serving', '1 teaspoon salt, plus more to taste', 'salt plus more for serving',
      'pepper', 'ground pepper', 'freshly ground pepper', 'freshly ground black pepper', '1 teaspoon pepper',
      '1/4 teaspoon freshly ground black pepper', '1 tablespoon ground pepper', 'a pinch of pepper', 'pinch pepper',
      '1 teaspoon salt', '2 cups water', '8 ounces water', '1/2 cup kosher salt'
    ].forEach(function(line) {
      it('should mark ' + line + ' with the parser ' + site, function() {
        expect(check(line)).toStrictEqual([true]);
      });
    });

    ['salt and pepper to taste', 'Salt and freshly ground black pepper to taste'].forEach(function(line) {
      it('should mark both of ' + line + ' with the parser ' + site, function() {
        expect(check(line)).toStrictEqual([true, true]);
      });
    });

    // Vegetables, other products, and what nobody counts.
    [
      '1 pepper', '2 peppers', '1 large pepper', 'peppers', '2 to 3 peppers', '1 dozen peppers', '1 cup chopped pepper',
      '1 cup pepper, diced', '1 pound pepper', '2 cups peppers', 'pepper, sliced', '1 bell pepper', '2 peppers, to taste',
      '1 water chestnut', '1 water', '2 salts', 'olive oil', '1 oil', 'oil for serving', 'salt cod to taste'
    ].forEach(function(line) {
      it('should not mark ' + line + ' with the parser ' + site, function() {
        expect(check(line)).toStrictEqual([false]);
      });
    });

    it('should count what is on the list of the caller with the parser ' + site, function() {
      expect(check('2 eggs', { pantry: ['egg'] })).toStrictEqual([true]);
      expect(check('2 peppers', { pantry: ['peppers'] })).toStrictEqual([true]);
      expect(check('2 peppers', { pantry: ['pepper'] })).toStrictEqual([false]);
      expect(check('1 tablespoon oil', { pantry: ['oil'] })).toStrictEqual([true]);
      expect(check('1 oil', { pantry: ['oil'] })).toStrictEqual([false]);
    });
  });

  it('should move what is not the name to the notes', function() {
    expect(itemsFor(['pepper', 'pepper to taste']).map(function(item) { return [item.name, item.notes]; }))
      .toStrictEqual([['pepper', ['to taste']]]);
    expect(itemsFor(['1 cup chives plus more for serving', 'to taste']).map(function(item) { return [item.name, item.notes]; }))
      .toStrictEqual([['chives', ['plus more for serving']], ['to taste', ['to taste']]]);
  });

  it('should take other staples', function() {
    expect(staples(names, { pantry: ['Flours'] })).toStrictEqual(['flour']);
    expect(staples(names, { pantry: [] })).toStrictEqual([]);
  });
});

describe('names with two meanings', function() {
  // Each item as its aisle, name, amounts and notes.
  var itemsBySite = function(site, lines) {
    var recipes = lines.map(function(line, i) { return { id: 'r' + i, ingredients: recipeParser.parseIngredient(site, line) }; }),
        summary = inputs.summarize(build(recipes));

    // The aisle does not depend on which line comes first.
    recipes.forEach(function(recipe, i) { recipe.id = 'r' + (lines.length - i); });
    expect(Object.keys(inputs.summarize(build(recipes)))).toStrictEqual(Object.keys(summary));
    return Object.entries(summary).flatMap(function(entry) {
      return entry[1].map(function(item) { return [entry[0]].concat(item.split(' | ').slice(0, 3)).join(' | '); });
    });
  };

  ['ci', 'se'].forEach(function(site) {
    [
      [['1 teaspoon pepper', '2 peppers'],
        ['Produce | peppers | 2 each | no notes', 'Spices | pepper | 1 tsp | no notes']],
      [['pepper to taste', '1 cup chopped peppers'],
        ['Produce | peppers | 1 cup | chopped', 'Spices | pepper | no amount | to taste']],
      [['1 pepper', '2 large peppers', '1 pepper, diced'], ['Produce | pepper | 4 each | large; diced']],
      [['1 teaspoon red pepper', '2 red peppers', '1 teaspoon ground red pepper'],
        ['Produce | red peppers | 2 each | no notes', 'Spices | red pepper | 2 tsp | no notes']],
      [['1 teaspoon chili', '2 chili', '1 can chili', '1 teaspoon ground chili', '1 teaspoon chili powder'], [
        'Produce | chili | 2 each | no notes', 'Canned | chili | 1 can | no notes', 'Spices | chili | 2 tsp | no notes',
        'Spices | chili powder | 1 tsp | no notes'
      ]],
      [['1 teaspoon chile, for tacos'], ['Spices | chile | 1 tsp | for tacos']],
      [['1 teaspoon chile', '1 tablespoon chile, minced', '1 tablespoon fresh chile', '2 tablespoons chiles'],
        ['Produce | chile | 4 tbsp | minced; fresh', 'Spices | chile | 1 tsp | no notes']],
      [['1 teaspoon cinnamon', '1 stick cinnamon', '1 stick cinnamon'],
        ['Spices | cinnamon | 1 tsp | no notes', 'Spices | cinnamon | 2 stick | no notes']],
      [['1 teaspoon cinnamon', '2 cinnamon sticks'],
        ['Spices | cinnamon | 1 tsp | no notes', 'Spices | cinnamon sticks | 2 each | no notes']],
      [['1 teaspoon mustard', '1 teaspoon mustard, dry', '1 teaspoon dry mustard', '1 teaspoon mustard seeds', '1 teaspoon mustard powder', '1 bunch mustard greens'], [
        'Produce | mustard greens | 1 bunch | no notes', 'Condiments | mustard | 1 tsp | no notes', 'Spices | dry mustard | 2 tsp | no notes',
        'Spices | mustard powder | 1 tsp | no notes', 'Spices | mustard seeds | 1 tsp | no notes'
      ]],
      [['1 teaspoon curry', '1 teaspoon curry powder', '1 tablespoon curry paste', '5 curry leaves'], [
        'Produce | curry leaves | 5 each | no notes', 'Condiments | curry paste | 1 tbsp | no notes', 'Spices | curry | 1 tsp | no notes',
        'Spices | curry powder | 1 tsp | no notes'
      ]],
      // These were right already.
      [['1 cup cream', '1 teaspoon cream of tartar', '4 ounces cream cheese', '1 cup ice cream'], [
        'Dairy | cream | 1 cup | no notes', 'Dairy | cream cheese | 4 oz | no notes', 'Frozen | ice cream | 1 cup | no notes',
        'Pantry and Baking | cream of tartar | 1 tsp | no notes'
      ]],
      [['1 tablespoon grated ginger', '1 teaspoon ground ginger', '1 cup ginger ale'], [
        'Produce | ginger | 1 tbsp | grated', 'Spices | ground ginger | 1 tsp | no notes', 'Beverages | ginger ale | 1 cup | no notes'
      ]],
      [['1 teaspoon ground cumin', '1 teaspoon cumin seeds'],
        ['Spices | cumin seeds | 1 tsp | no notes', 'Spices | ground cumin | 1 tsp | no notes']],
      [['1 head garlic', '1 teaspoon garlic powder'],
        ['Produce | garlic | 1 head | no notes', 'Spices | garlic powder | 1 tsp | no notes']]
    ].forEach(function(row) {
      it('should list ' + row[0].join(' and ') + ' with the parser ' + site, function() {
        expect(itemsBySite(site, row[0])).toStrictEqual(row[1]);
      });
    });

    [
      '1 pepper', '2 peppers', 'peppers', '1 large pepper', 'large pepper', '1 pound pepper', '1 cup pepper, diced', 'pepper, sliced',
      '1 cup chopped peppers', '2 tablespoons minced pepper', '2 bell peppers', '1 red pepper', '1 green pepper', '2 yellow peppers',
      '1 orange pepper', '2 sweet peppers', '1 jalape\u00f1o pepper', '2 serrano peppers', '1 poblano pepper', '1 chili pepper',
      '1 chile pepper', '1 habanero pepper', '2 banana peppers', '1 pimiento', '1 pimiento pepper', '2 hot peppers', '1 cup roasted peppers'
    ].forEach(function(line) {
      it('should find ' + line + ' in Produce with the parser ' + site, function() {
        expect(itemsBySite(site, [line])).toStrictEqual([expect.stringMatching(/^Produce /)]);
      });
    });

    [
      'pepper', 'pepper to taste', '1 teaspoon pepper', '1 tablespoon pepper', '1 pinch pepper', '1 dash pepper', '1 teaspoon black pepper',
      'ground pepper', '1 teaspoon cracked pepper', 'freshly ground pepper', '1/2 teaspoon freshly ground black pepper', '1 teaspoon white pepper',
      '1 tablespoon peppercorns', '1 teaspoon ground red pepper', '1 teaspoon crushed red pepper', '1 teaspoon red pepper flakes'
    ].forEach(function(line) {
      it('should find ' + line + ' in Spices with the parser ' + site, function() {
        expect(itemsBySite(site, [line])).toStrictEqual([expect.stringMatching(/^Spices /)]);
      });
    });
  });

  // The parsers write `kosher salt` for `salt`, but leave `salt to taste` alone.
  it('should merge salt, whatever the parser calls it', function() {
    ['ci', 'se'].forEach(function(site) {
      expect(itemsBySite(site, ['salt to taste', '1 teaspoon salt', 'salt', 'salt, to taste']))
        .toStrictEqual(['Spices | salt | 1 tsp | to taste']);
      expect(itemsBySite(site, ['1 teaspoon salt', '1 teaspoon sea salt', '1 teaspoon table salt'])).toStrictEqual([
        'Spices | kosher salt | 1 tsp | no notes', 'Spices | sea salt | 1 tsp | no notes', 'Spices | table salt | 1 tsp | no notes'
      ]);
    });
    expect(itemsOf(build([[{ description: 'salt' }, { description: 'Kosher salt' }]])).map(function(item) { return [item.name, item.pantry]; }))
      .toStrictEqual([['salt', true]]);
  });

  it('should mark only the spice as a staple', function() {
    expect(itemsFor(['1 teaspoon pepper', '2 peppers']).map(function(item) { return [item.name, item.pantry]; }))
      .toStrictEqual([['peppers', false], ['pepper', true]]);
  });
});

describe('spoons and whole food', function() {
  // The last words of the names that are one product in both. A longer list needs a reason.
  var same = /\b(?:butter|cream|flour|honey|jam|juice|milk|oil|salt|sauce|sugar|syrup|vinegar|water|wine)s?$/i;

  // The lines that are merged, for each item.
  var groupsOf = function(site, lines) {
    return itemsOf(build(lines.map(function(line, i) {
      return { id: 'r' + i, ingredients: typeof line === 'string' ? recipeParser.parseIngredient(site, line) : [line] };
    }))).map(function(item) {
      return item.sources.map(function(source) { return lines[source.slice(1)]; });
    });
  };

  ['ci', 'se'].forEach(function(site) {
    [
      [['2 red peppers'], ['red pepper to taste', 'pinch of red pepper', '1 teaspoon red pepper']],
      [['1 bunch coriander', '1 cup coriander'], ['1 teaspoon coriander', '1 pinch coriander', 'coriander to taste']],
      [['1 bulb fennel', '2 fennel'], ['1 teaspoon fennel', '2 tablespoons fennel']],
      [['2 limes', '1 pound limes'], ['limes for serving', 'limes as needed', 'limes, for serving']],
      [['4 cloves'], ['1 teaspoon cloves', '1 dash cloves', 'a pinch of cloves']],
      [['1 bunch parsley', '2 sprigs parsley'], ['1 splash parsley', '3 drops parsley', 'pinch parsley']],
      [['2 chilies'], ['chili to taste', 'pinch of chili', '1 teaspoon chili']]
    ].forEach(function(groups) {
      it('should keep ' + groups[0].join(', ') + ' and ' + groups[1].join(', ') + ' apart with the parser ' + site, function() {
        expect(groupsOf(site, groups.flat()).sort()).toStrictEqual(groups.slice().sort());
      });
    });

    // The amount of a spoon line, the text of its note, and its amount in the list.
    [
      ['large pinch', 'large pinch'], ['small pinch', 'small pinch'], ['large dash', 'large dash'], ['medium pinch', 'medium pinch'],
      ['big pinch', 'big pinch'], ['generous pinch', 'generous pinch'], ['good pinch', 'good pinch'], ['healthy pinch', 'healthy pinch'],
      ['tiny pinch', 'tiny pinch'], ['hefty pinch', 'hefty pinch'], ['heaping teaspoon', 'heaping teaspoon'],
      ['scant tablespoon', 'scant tablespoon'], ['small splash', 'small splash'], ['generous drizzle', 'generous drizzle'],
      ['large pinches', 'large pinches'], ['a pinch', undefined, 1, 'pinch'], ['a dash', undefined, 1, 'dash'],
      ['a splash', undefined, 1, 'splash'], ['a drizzle', undefined, 1, 'drizzle'], ['one pinch', undefined, 1, 'pinch'],
      ['1 large pinch', 'large', 1, 'pinch'], ['a large pinch', 'large', 1, 'pinch'], ['1 big dash', 'big', 1, 'dash'],
      ['1 large drizzle', 'large', 1, 'drizzle'], ['2 large pinches', 'large', 2, 'pinch'], ['a good splash', 'good', 1, 'splash']
    ].forEach(function([amount, note, number, unit]) {
      it('should not merge ' + amount + ' with the whole food with the parser ' + site, function() {
        [['red pepper', '2 red peppers'], ['coriander', '1 bunch coriander'], ['fennel', '1 bulb fennel']].forEach(function([name, whole]) {
          ['', 'of '].forEach(function(of) {
            var line = amount + ' ' + of + name,
                list = [line, whole].map(function(text, i) {
                  return { id: 'r' + i, ingredients: recipeParser.parseIngredient(site, text) };
                }),
                item = itemsOf(build(list)).find(function(entry) { return entry.sources[0] === 'r0'; });

            expect(groupsOf(site, [line, whole]).sort()).toStrictEqual([[line], [whole]].sort());
            expect([item.name, item.amounts, item.notes])
              .toStrictEqual([name, number ? [{ amount: number, unit: unit }] : [], note ? [note] : []]);
          });
        });
        // One product in both forms.
        expect(groupsOf(site, [amount + ' salt', '1 box salt'])).toHaveLength(1);
      });
    });

    it('should merge both forms of the names in the list with the parser ' + site, function() {
      [
        ['2 tablespoons butter', '1 stick butter'], ['1 tablespoon sugar', '1 cup sugar'], ['1 teaspoon olive oil', '1 bottle olive oil'],
        ['2 tablespoons soy sauce', '1 cup soy sauce'], ['1 pinch salt', '1 box salt', 'salt to taste']
      ].forEach(function(lines) {
        expect(groupsOf(site, lines)).toStrictEqual([lines]);
      });
    });

    it('should let a line without an amount join what is there with the parser ' + site, function() {
      expect(groupsOf(site, ['coriander', '1 teaspoon coriander'])).toStrictEqual([['coriander', '1 teaspoon coriander']]);
      expect(groupsOf(site, ['1 bunch coriander', 'coriander'])).toStrictEqual([['1 bunch coriander', 'coriander']]);
      [['coriander', '1 teaspoon coriander', '1 bunch coriander'], ['1 bunch coriander', '1 teaspoon coriander', 'coriander']]
        .forEach(function(lines) {
          expect(groupsOf(site, lines)).toContainEqual(['1 teaspoon coriander']);
        });
    });

    it('should read the turns of a mill and a smidgen with the parser ' + site, function() {
      var recipes = ['3 turns pepper', '2 grinds of pepper', '1 turn of the mill pepper', '1 smidgen pepper', '2 turnips']
        .map(function(line, i) { return { id: 'r' + i, ingredients: recipeParser.parseIngredient(site, line) }; });

      expect(itemsOf(build(recipes)).map(function(item) { return [item.name, item.amounts, item.notes]; })).toStrictEqual([
        ['turnips', [{ amount: 2, unit: 'each' }], []], ['pepper', [{ amount: 6, unit: 'grind' }], ['1 smidgen']]
      ]);
    });
  });

  it('should find the form of an amount that is not clear in its text', function() {
    var lines = [
      ['2', 'blobs'], ['1 cup minus 2', 'tablespoons'], ['1 teaspoon minus 1', 'pinch'], [undefined, 'pinch']
    ].map(function(row) { return { quantity: row[0], measurement: row[1], description: 'fennel' }; });

    expect(groupsOf('ci', lines)).toStrictEqual([lines.slice(0, 2), lines.slice(2)]);
  });

  it('should not leave "of" in a name', function() {
    expect(itemsFor(['pinch of red pepper'])[0].name).toBe('red pepper');
  });

  it('should have the list that the README has', function() {
    var readme = fs.readFileSync(path.join(import.meta.dirname, '..', 'README.md'), 'utf8').replace(/\s+/g, ' '),
        words = nameParts.sameInBothForms;

    expect(words).toHaveLength(15);
    words.forEach(function(word) { expect('red ' + word).toMatch(same); });
    expect(readme).toContain(words.slice(0, -1).join(', ') + ' and ' + words.at(-1));
  });

  it('should merge the two forms of a name in the test data only when it is in the list', function() {
    var names = [...new Set(['cooks-illustrated', 'serious-eats'].flatMap(function(file) {
          return require('./data/' + file).flatMap(function(entry) {
            return Object.values(entry).flat().map(function(parsed) { return parsed.description; });
          });
        }).concat(inputs.names))].filter(function(name) { return name && !/^\d/.test(name); }), // one starts with its amount
        spoons = [{ quantity: '1', measurement: 'teaspoon' }, { quantity: '1', measurement: 'pinch' }, { direction: 'to taste' }],
        wholes = [{ quantity: '2' }, { quantity: '1', measurement: 'bunch' }, { quantity: '1', measurement: 'cup' }],
        isMerged = function(name) {
          return spoons.some(function(spoon) {
            return wholes.some(function(whole) {
              return groupsOf('ci', [spoon, whole].map(function(amount) {
                return Object.assign({ description: name }, amount);
              })).some(function(group) { return group.length > 1; });
            });
          });
        };

    expect(names.length).toBeGreaterThanOrEqual(200);
    expect(names.filter(isMerged)).toStrictEqual(names.filter(function(name) { return same.test(nameParts.baseName(name)); }));
  }, 60000);
});

describe('recipes', function() {
  it('should make an empty list of nothing', function() {
    expect(build([])).toStrictEqual({ aisles: [] });
    expect(build([[]])).toStrictEqual({ aisles: [] });
    expect(build([{ id: 'a', ingredients: [{}, { quantity: '2' }] }])).toStrictEqual({ aisles: [] });
  });

  it('should list a single recipe', function() {
    expect(build([recipe('a', ['2 limes, juiced'])])).toStrictEqual({
      aisles: [{ aisle: 'Produce', items: [
        { name: 'limes', amounts: [{ amount: 2, unit: 'each' }], notes: ['juiced'], sources: ['a'], pantry: false }
      ] }]
    });
  });

  it('should count a recipe that is there twice, but name it once', function() {
    var items = itemsOf(build([recipe('a', ['1 lime']), recipe('a', ['1 lime'])]));

    expect(items[0].amounts).toStrictEqual([{ amount: 2, unit: 'each' }]);
    expect(items[0].sources).toStrictEqual(['a']);
  });

  it('should not depend on the order of different recipes with one id', function() {
    var recipes = [recipe('a', ['1 cup flour']), recipe('a', ['8 tablespoons Flour'])];

    expect(build(recipes)).toStrictEqual(build(recipes.slice().reverse()));
  });

  it('should fall back to the title and then the position', function() {
    var ingredients = [{ description: 'lime' }];

    expect(itemsOf(build([
      ingredients,
      { title: 'Limeade', ingredients: ingredients },
      { id: 'a', title: 'Pie', ingredients: ingredients },
      { ingredients: ingredients[0] }
    ]))[0].sources).toStrictEqual(['Limeade', 'a', 'recipe 1', 'recipe 4']);
  });
});

// The timeouts are above the time limit, so that a slow run fails with the time that it took.
describe('speed', { timeout: 60000 }, function() {
  // Each name is a start, a part that repeats, and an end.
  var names = {
    'many times fresh': ['', 'fresh ', 'basil'], 'many times large': ['', 'large ', 'onion'],
    'many letters': ['', 'a', ''], 'many open parentheses': ['', '(', 'onion'],
    'many parentheses': ['', '(a)', 'onion'], 'many commas': ['a', ',', 'b'],
    'many hyphens': ['', 'a-', 'onion'], 'many products': ['', 'cold brew ', '']
  };

  Object.keys(names).forEach(function(title) {
    var nameOf = function(count) { return names[title][0] + names[title][1].repeat(count) + names[title][2]; };

    it('should take linear time for a name with ' + title, function() {
      build([[{ description: 'xyzzy' }]]); // trains the classifier, once
      expect(nameParts.shorten(nameOf(100000)).length).toBeLessThanOrEqual(200);

      [
        function(name) { nameParts.baseName(name); },
        function(name) { nameParts.nameWords(nameParts.shorten(name)); },
        function(name) { build([[{ quantity: '1', description: name }]]); }
      ].forEach(function(run) {
        assertLinear(function(count) { run(nameOf(count)); }, 25000);
      });
    });
  });

  it('should take linear time for recipes with the same three items', function() {
    assertLinear(function(count) {
      var recipes = Array.from({ length: count }, function(_, i) {
        return { id: 'recipe ' + i, ingredients: ['flour', 'milk', 'eggs'].map(function(name) {
          return { quantity: '1', measurement: 'cup', description: name, direction: 'note ' + i };
        }) };
      });

      expect(itemsOf(build(recipes)).map(function(item) { return [item.amounts[0].amount, item.sources.length]; }))
        .toStrictEqual([[count, count], [count, count], [count, count]]);
    }, 2500);
  });

  it('should take linear time for cans of different sizes', function() {
    assertLinear(function(count) {
      var cans = Array.from({ length: count }, function(_, i) {
        return { quantity: '1 (' + (i + 1) + ' g)', measurement: 'can', description: 'beans' };
      });

      expect(itemsOf(build([cans]))[0].amounts).toHaveLength(count);
    }, 2500);
  });

  it('should take linear time for one group of many alternatives', function() {
    var run = function(size) {
      build([[{ description: 'Or', isDivider: true, ingredients: Array.from({ length: size }, function(_, i) {
        return { quantity: '1', description: 'onion number' + i };
      }) }]]);
    };

    run(10); // trains the classifier, once
    assertLinear(run, 2000);
  }, 60000);

  it('should not merge two long names with the same start', function() {
    var long = 'x'.repeat(300);

    expect(itemsOf(build([[{ description: long + ' one' }, { description: long + ' two' }]]))).toHaveLength(2);
    expect(itemsOf(build([[{ description: long + ' one' }, { description: long + ' One' }]]))).toHaveLength(1);
  });
});

describe('ids', function() {
  var sources = function(recipes) {
    return itemsOf(build(recipes.map(function(recipe) {
      return Object.assign({ ingredients: [{ description: 'lime' }] }, recipe);
    })))[0].sources;
  };

  it('should give a recipe without an id one that no other recipe has', function() {
    expect(sources([{ id: 'recipe 2' }, {}])).toStrictEqual(['recipe 2', 'recipe 2 (2)']);
    expect(sources([{ id: 'recipe 2' }, {}, { title: 'recipe 2 (2)' }]))
      .toStrictEqual(['recipe 2', 'recipe 2 (2)', 'recipe 2 (3)']);
  });

  it('should ignore an empty id or title', function() {
    expect(sources([{ id: '', title: 'Limeade' }, { id: '', title: '' }, { id: undefined, title: undefined }]))
      .toStrictEqual(['Limeade', 'recipe 2', 'recipe 3']);
  });
});

describe('README example of the shopping list', function() {
  it('should print what its comments say', function() {
    var readme = fs.readFileSync(path.join(import.meta.dirname, '..', 'README.md'), 'utf8'),
        section = readme.split('## Make a shopping list')[1],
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
