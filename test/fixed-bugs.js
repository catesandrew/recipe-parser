import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var recipeParser = require('../'),
    parseIngredient = recipeParser.parseIngredient,
    normalizeIngredient = recipeParser.normalizeIngredient,
    mapTimes = require('../dist/sites/mapping').mapTimes,
    decodeFractions = require('../dist/util').decodeFractions,
    cpu = require('./helpers/cpu-budget');

// One block for each bug that 1.0.0 fixed.

describe('food network ingredients', function() {
  it('should parse a line', function() {
    expect(parseIngredient('fn', '1 can (14 1/2 ounces) diced tomatoes, drained')).toStrictEqual({
      quantity: '1 (14 1/2 ounces)', measurement: 'can', description: 'diced tomatoes', direction: 'drained'
    });
  });

  it('should give each ingredient of a line its own quantity and measurement', function() {
    expect(parseIngredient('fn', '1 cup butter or 2 tablespoons olive oil')).toStrictEqual({
      description: 'Or',
      isDivider: true,
      ingredients: [
        { quantity: '1', measurement: 'cup', description: 'butter' },
        { quantity: '2', measurement: 'tablespoons', description: 'olive oil' }
      ]
    });
  });

  it('should move the limes of a juice to the direction, like lemons', function() {
    expect(parseIngredient('fn', '2 tablespoons juice from 2 limes')).toStrictEqual({
      quantity: '2', measurement: 'tablespoons', description: 'juice', direction: 'freshly squeezed from 2 limes'
    });
  });
});

describe('parentheses that start with the letters `or`', function() {
  ['fn', 'ci', 'se'].forEach(function(site) {
    it('should be a note for ' + site, function() {
      expect(parseIngredient(site, '1 cup sugar (organic)')).toStrictEqual({
        quantity: '1', measurement: 'cup', description: 'sugar', direction: 'organic'
      });
    });

    it('should still split on the word for ' + site, function() {
      expect(parseIngredient(site, '1 cup walnuts (or pecans)').ingredients).toStrictEqual([
        { quantity: '1', measurement: 'cup', description: 'walnuts' },
        { quantity: '1', measurement: 'cup', description: 'pecans' }
      ]);
    });

    it('should split on the word in any case, and after a space, for ' + site, function() {
      var expected = parseIngredient(site, '1 cup sugar (or honey)');

      expect(expected.ingredients).toHaveLength(2);
      expect(parseIngredient(site, '1 cup sugar (Or honey)')).toStrictEqual(expected);
      expect(parseIngredient(site, '1 cup sugar ( or honey)')).toStrictEqual(expected);
    });

    it('should not make an empty alternative for ' + site, function() {
      expect(parseIngredient(site, '1 cup sugar (or )')).toStrictEqual({
        quantity: '1', measurement: 'cup', description: 'sugar', direction: 'or'
      });
    });
  });
});

describe('serious eats zest and juice', function() {
  it('should read `of 1 lemon` like `from 1 lemon`', function() {
    var expected = [
      { description: 'lemon zest', direction: 'freshly zested from 1 lemon' },
      { description: 'lemon juice', direction: 'freshly squeezed from 1 lemon' }
    ];

    expect(parseIngredient('se', 'zest and juice from 1 lemon')).toStrictEqual(expected);
    expect(parseIngredient('se', 'zest and juice of 1 lemon')).toStrictEqual(expected);
  });

  it('should only split when no known amount of fruit follows', function() {
    expect(parseIngredient('se', 'zest and juice')).toStrictEqual([
      { description: 'zest' }, { description: 'juice' }
    ]);
    expect(parseIngredient('se', 'zest and juice of 1 orange')).toStrictEqual([
      { description: 'zest' }, { description: 'juice of 1 orange' }
    ]);
    // An apple has an amount, but no name that the rule knows.
    expect(parseIngredient('se', 'zest and juice of 1 apple')).toStrictEqual([
      { description: 'zest' }, { description: 'juice of 1 apple' }
    ]);
  });

  it('should read `Zest` like `zest`', function() {
    expect(parseIngredient('se', 'Zest and juice of 1 lemon'))
      .toStrictEqual(parseIngredient('se', 'zest and juice of 1 lemon'));
  });

  it('should keep the words before `zest`', function() {
    expect(parseIngredient('se', 'lemon zest and juice of 1 lime')).toStrictEqual([
      { description: 'lemon zest' }, { description: 'juice of 1 lime' }
    ]);
    expect(parseIngredient('se', 'grated orange zest and juice of 1 lemon')).toStrictEqual([
      { description: 'orange zest', direction: 'grated' }, { description: 'juice of 1 lemon' }
    ]);
    expect(parseIngredient('se', 'finely grated zest and juice of 1 lemon')).toStrictEqual([
      { description: 'zest', direction: 'finely grated' }, { description: 'juice of 1 lemon' }
    ]);
  });

  it('should not glue the alternatives of the juice together', function() {
    expect(parseIngredient('se', '1 tablespoon zest and 2 tablespoons juice from 1 lemon or tofu')).toStrictEqual([
      { quantity: '1', measurement: 'tablespoon', description: 'zest' },
      { quantity: '2', measurement: 'tablespoons', description: 'juice from 1 lemon or tofu' }
    ]);
  });
});

describe('words that start with the letters `to`', function() {
  ['fn', 'ci', 'se'].forEach(function(site) {
    it('should be kept whole for ' + site, function() {
      expect(parseIngredient(site, '1 tomato')).toStrictEqual({ quantity: '1', description: 'tomato' });
      expect(parseIngredient(site, 'tofu')).toStrictEqual({ description: 'tofu' });
      expect(parseIngredient(site, '1/2 cup tomatoes')).toStrictEqual({
        quantity: '1/2', measurement: 'cup', description: 'tomatoes'
      });
    });

    it('should still read `to` in a range for ' + site, function() {
      ['1 to 2 cups milk', '1to2 cups milk', '1 to2 cups milk'].forEach(function(line) {
        expect(parseIngredient(site, line)).toStrictEqual({
          quantity: '1 to 2', measurement: 'cups', description: 'milk'
        });
      });
    });

    it('should read `to` in a range in any case for ' + site, function() {
      ['1 To 2 cups milk', '1 TO 2 cups milk'].forEach(function(line) {
        expect(parseIngredient(site, line)).toStrictEqual({
          quantity: '1 to 2', measurement: 'cups', description: 'milk'
        });
      });
      expect(parseIngredient(site, '1/4 To 1/2 cup milk')).toStrictEqual({
        quantity: '1/4 to 1/2', measurement: 'cup', description: 'milk'
      });
    });

    it('should keep a `to` without a number after it for ' + site, function() {
      expect(parseIngredient(site, 'to taste')).toStrictEqual({ description: 'to taste' });
      expect(parseIngredient(site, '1 to-go box')).toStrictEqual({ quantity: '1', description: 'to-go box' });
    });
  });
});

describe('missing values in a plist', function() {
  var stringify = require('../dist/export/plist').stringify;

  it('should be left out, with their key', function() {
    expect(stringify({ a: undefined, b: 1, c: null, IMAGE: undefined }))
      .toBe('\n<dict>\n<key>b</key>\n<integer>1</integer>\n</dict>');
    expect(stringify([undefined, 1, null])).toBe('\n<array>\n<integer>1</integer></array>');
  });

  it('should not leave out empty values', function() {
    expect(stringify(['', 0, false]))
      .toBe('\n<array>\n<string></string>\n<integer>0</integer>\n<false/></array>');
  });
});

describe('missing names in the MacGourmet file', function() {
  var recipe = {
    ingredients: [
      { quantity: '1', measurement: 'cup' },
      { description: 'Garnish', isDivider: true, ingredients: [{ direction: 'chopped' }] }
    ],
    parsedUrl: {}
  };
  var exported = require('../').getExporter('mgd').exportRecipe(recipe, 'Serious Eats');

  it('should be empty, like the other missing texts', function() {
    expect(exported.NAME).toBe('');
    expect(exported.INGREDIENTS_TREE[0]).toMatchObject({ DESCRIPTION: '', DIRECTION: '', QUANTITY: '1' });
    expect(exported.INGREDIENTS_TREE[1].INGREDIENTS[0]).toMatchObject({ DESCRIPTION: '', DIRECTION: 'chopped' });
  });

  it('should keep their keys in the plist, unlike missing optional values', function() {
    var plist = require('../dist/export/plist').stringify(exported);

    expect(plist).toContain('<key>NAME</key>\n<string></string>');
    expect(plist).toContain('<key>DESCRIPTION</key>\n<string></string>');
    expect(plist).not.toMatch(/PUBLICATION_PAGE|YIELD/);
  });
});

describe('categories of a single known ingredient', function() {
  var CategoryClassifier = require('../dist/category-classifier'),
      guess = function(ingredients) { return new CategoryClassifier().guessCategories(ingredients); };

  it('should be its best 3 categories, best first', function() {
    var guesses = guess(['salmon']),
        averages = guesses.map(function(item) { return item.avg; });

    expect(guesses).toHaveLength(3);
    expect(averages.every(Number.isFinite)).toBe(true);
    expect(averages).toStrictEqual(averages.slice().sort(function(a, b) { return b - a; }));
    expect(guess(['salmon', 'unknownium'])).toStrictEqual(guesses);
  });

  it('should be empty when more than 3 categories share the top score', function() {
    // Six categories tie for `parmesan`, so the score does not tell them apart.
    expect(guess(['parmesan'])).toStrictEqual([]);
    expect(guess(['parmesan', 'unknownium'])).toStrictEqual([]);
  });

  it('should be empty when no ingredient is known', function() {
    expect(guess([])).toStrictEqual([]);
    expect(guess(['unknownium', 'xyzzy'])).toStrictEqual([]);
  });
});

describe('decimals with three or more digits', function() {
  ['fn', 'ci', 'se'].forEach(function(site) {
    [
      ['1.125 cups milk', '1.125', 'cups', 'milk'],
      ['2.125 cups milk', '2.125', 'cups', 'milk'],
      ['0.333 cup milk', '0.333', 'cup', 'milk'],
      ['3.14159 pounds beef', '3.14159', 'pounds', 'beef'],
      ['1.125 to 2.375 cups milk', '1.125 to 2.375', 'cups', 'milk'],
      ['1.5 cups milk', '1.5', 'cups', 'milk'],
      ['1.25 to 2 cups milk', '1.25 to 2', 'cups', 'milk']
    ].forEach(function([line, quantity, measurement, description]) {
      it('should read `' + line + '` for ' + site, function() {
        expect(parseIngredient(site, line)).toStrictEqual({ quantity, measurement, description });
      });
    });

    it('should read `10.125 oz milk` for ' + site, function() {
      // `oz` is not a known measurement.
      expect(parseIngredient(site, '10.125 oz milk')).toStrictEqual({
        quantity: '10.125', description: 'oz milk'
      });
    });

    it('should read 100,000 digits in less than 200 ms of CPU time for ' + site, function() {
      ['9'.repeat(100000), '1.' + '9'.repeat(100000)].forEach(function(number) {
        var parsed = cpu.timed(function() { return parseIngredient(site, number + ' cups milk'); });

        expect(parsed.result.quantity === number).toBe(true);
        expect(parsed.ms).toBeLessThan(cpu.budget(200));
      });
    });
  });

  it('should be read in the times of a page', function() {
    expect(mapTimes({ prepTime: '1.125 hours', totalTime: '90.125 minutes' })).toStrictEqual([
      { kind: 9, hours: 1, minutes: 7 },
      { kind: 30, hours: 1, minutes: 30 }
    ]);
    expect(mapTimes({ prepTime: '1.25 hours' })).toStrictEqual([{ kind: 9, hours: 1, minutes: 15 }]);
  });
});

describe('a long number', function() {
  // The slow versions took more than cubic time. The sizes go up, so that a slow version
  // fails at the first one instead of running for hours.
  function expectFast(fn) {
    [1000, 10000, 100000].forEach(function(size) {
      ['9'.repeat(size), '1.' + '9'.repeat(size)].forEach(function(number) {
        ['', ' ', '\n', ' \n', '\nx'].forEach(function(end) {
          expect(cpu.timed(function() { fn(number + end); }).ms).toBeLessThan(cpu.budget(200));
        });
      });
    });
  }

  ['fn', 'ci', 'se'].forEach(function(site) {
    it('should take less than 200 ms of CPU time for ' + site, { timeout: 60000 }, function() {
      expectFast(function(text) { parseIngredient(site, text); });
    });
  });

  it('should not slow down on many `about`s before a line break', { timeout: 60000 }, function() {
    expectFast(function(text) { parseIngredient('se', 'about '.repeat(text.length / 6) + '\n'); });
  });

  it('should take less than 200 ms of CPU time as a time', { timeout: 60000 }, function() {
    expectFast(function(text) { mapTimes({ prepTime: text }); });
    expectFast(function(text) { mapTimes({ prepTime: text + ' hours' }); });
  });

  it('should count with its last 15 digits in a time', function() {
    expect(mapTimes({ prepTime: '7000000000000090 minutes' })).toStrictEqual([
      { kind: 9, hours: 1, minutes: 30 }
    ]);
  });

  it('should not change how a text with line breaks is read', function() {
    expect(parseIngredient('se', 'about\n3 cups milk')).toStrictEqual({
      quantity: '3', measurement: 'cups', description: 'milk'
    });
    expect(parseIngredient('se', '1 cup milk\n2 cups water')).toStrictEqual({
      quantity: '2', measurement: 'cups', description: 'water'
    });
    expect(mapTimes({ prepTime: '2 hours\n1  1 / 2 hours 5 minutes' })).toStrictEqual([
      { kind: 9, hours: 1, minutes: 35 }
    ]);
  });
});

describe('a fraction with a numerator of several digits', function() {
  ['fn', 'ci', 'se'].forEach(function(site) {
    [
      ['16/3 tablespoons milk', '16/3'],
      ['144/7 tablespoons milk', '144/7'],
      ['16⁄3 tablespoons milk', '16/3'],
      ['1 to 16/3 tablespoons milk', '1 to 16/3'],
      ['1 11/16 tablespoons milk', '1 11/16'],
      ['1 1/2 tablespoons milk', '1 1/2'],
      ['1-1/2 tablespoons milk', '1 1/2'],
      ['2 1/4 tablespoons milk', '2 1/4'],
      ['1/2 tablespoons milk', '1/2']
    ].forEach(function([line, quantity]) {
      it('should read `' + line + '` for ' + site, function() {
        expect(parseIngredient(site, line)).toStrictEqual({
          quantity, measurement: 'tablespoons', description: 'milk'
        });
      });
    });
  });

  it('should be read in the times of a page', function() {
    expect(mapTimes({ prepTime: '15/2 hours', totalTime: '1 1/2 hours' })).toStrictEqual([
      { kind: 9, hours: 7, minutes: 30 },
      { kind: 30, hours: 1, minutes: 30 }
    ]);
  });
});

describe('foods whose name starts with another food', function() {
  // The Serious Eats parser made `all-purpose flour` of the first three.
  [
    'flour tortillas', 'flour tortilla', 'flour sack', 'floury potatoes', 'flour-dusted rolls', 'flour toasted tortillas',
    'flour tortillas twice', 'flour suchlike', 'flour -dusted rolls',
    'salt pork', 'kosher salt flakes', 'table salt mix', 'butter beans', 'butter lettuce', 'sugar snap peas',
    'oil-packed tuna', 'pepper jack cheese', 'white pepper corn'
  ].forEach(function(name) {
    ['fn', 'ci', 'se'].forEach(function(site) {
      it('should keep `' + name + '` for ' + site, function() {
        expect(parseIngredient(site, '4 ' + name)).toStrictEqual({ quantity: '4', description: name });
      });
    });
  });

  [
    ['flour', { description: 'all-purpose flour' }],
    ['2 cups flour', { quantity: '2', measurement: 'cups', description: 'all-purpose flour' }],
    ['2 cups flour, sifted',
      { quantity: '2', measurement: 'cups', description: 'all-purpose flour', direction: 'sifted' }],
    ['2 cups flour sifted', { quantity: '2', measurement: 'cups', description: 'all-purpose flour sifted' }],
    ['2 cups flour* sifted', { quantity: '2', measurement: 'cups', description: 'all-purpose flour* sifted' }],
    ['2 cups flour sifted twice',
      { quantity: '2', measurement: 'cups', description: 'all-purpose flour sifted twice' }],
    ['2 cups flour such as King Arthur',
      { quantity: '2', measurement: 'cups', description: 'all-purpose flour such as King Arthur' }],
    ['2 cups flour - 10 ounces', { quantity: '2', measurement: 'cups', description: 'all-purpose flour - 10 ounces' }],
    ['2 cups flour plus more for dusting',
      { quantity: '2', measurement: 'cups', description: 'all-purpose flour plus more', direction: 'for dusting' }],
    ['flour for work surface', { description: 'all-purpose flour', direction: 'for work surface' }],
    // The second amount used to be lost.
    ['1 cup flour plus 2 tablespoons',
      { quantity: '1', measurement: 'cup', description: 'all-purpose flour plus 2 tablespoons' }]
  ].forEach(function(row) {
    it('should still name the flour of `' + row[0] + '` for se', function() {
      expect(parseIngredient('se', row[0])).toStrictEqual(row[1]);
    });
  });
});

describe('a number with thousands separators', function() {
  // The line, and its quantity, measurement and description.
  [
    ['1,000 grams milk', '1000', 'grams', 'milk'],
    ['10,000 grams milk', '10000', 'grams', 'milk'],
    ['1,250.5 grams milk', '1250.5', 'grams', 'milk'],
    ['1,000,000 grams milk', '1000000', 'grams', 'milk'],
    ['about 1,000 grams milk', '1000', 'grams', 'milk'],
    ['1,000 to 1,500 grams milk', '1000 to 1500', 'grams', 'milk'],
    ['500-1,000 grams milk', '500 to 1000', 'grams', 'milk'],
    ['3/4 to 1,000 grams milk', '3/4 to 1000', 'grams', 'milk'],
    ['1,000 limes', '1000', undefined, 'limes']
  ].forEach(function([line, quantity, measurement, description]) {
    ['fn', 'ci', 'se', 'generic'].forEach(function(site) {
      it('should be read in `' + line + '` for ' + site, function() {
        expect(parseIngredient(site, line)).toEqual({ quantity, measurement, description });
      });
    });
  });

  ['fn', 'ci', 'se'].forEach(function(site) {
    it('should be read after the name for ' + site, function() {
      expect(parseIngredient(site, '8 cups milk, about 1,900 grams, warm')).toStrictEqual({
        quantity: '8', measurement: 'cups', description: 'milk', direction: 'warm', alt: 'about 1,900 grams'
      });
      expect(parseIngredient(site, '1 cup milk and 1,000 grams flour')[1]).toMatchObject({
        quantity: '1000', measurement: 'grams'
      });
      expect(parseIngredient(site, '3 (1,000-gram) bags rice')).toStrictEqual({
        quantity: '3 (1,000-gram)', measurement: 'bags', description: 'rice'
      });
    });

    // Lists, decimals with a comma, and what is not clear.
    [
      ['1, 2 cups', { quantity: '1', alt: '2 cups' }],
      ['1,5 cups milk', { quantity: '1', alt: '5 cups milk' }],
      ['1,50 grams milk', { quantity: '1', alt: '50 grams milk' }],
      ['0,500 grams milk', { quantity: '0', alt: '500 grams milk' }],
      ['1,0000 grams milk', { quantity: '1', alt: '0000 grams milk' }],
      ['1,000 2 cups milk', { quantity: '1', alt: '000 2 cups milk' }],
      ['1,000/2 cups milk', { quantity: '1', alt: '000/2 cups milk' }]
    ].forEach(function([line, expected]) {
      it('should not be read in `' + line + '` for ' + site, function() {
        expect(parseIngredient(site, line)).toStrictEqual(expected);
      });
    });
  });
});

describe('vulgar fractions', function() {
  // The line, and its quantity.
  [
    ['1½ cups milk', '1 1/2'],
    ['1 ½ cups milk', '1 1/2'],
    ['2¼ cups milk', '2 1/4'],
    ['3¾ cups milk', '3 3/4'],
    ['10⅞ cups milk', '10 7/8'],
    ['½ cups milk', '1/2'],
    ['⅓ cups milk', '1/3'],
    ['⅔ cups milk', '2/3'],
    ['⅛ cups milk', '1/8'],
    ['about 1½ cups milk', '1 1/2'],
    ['1½-2 cups milk', '1 1/2 to 2'],
    ['1–1½ cups milk', '1 to 1 1/2'],
    ['½ to ¾ cups milk', '1/2 to 3/4']
  ].forEach(function([line, quantity]) {
    ['fn', 'ci', 'se', 'generic'].forEach(function(site) {
      it('should be read in `' + line + '` for ' + site, function() {
        expect(parseIngredient(site, line)).toStrictEqual({ quantity, measurement: 'cups', description: 'milk' });
      });
    });
  });

  ['fn', 'ci', 'se'].forEach(function(site) {
    it('should be read for the second ingredient, and in parentheses, for ' + site, function() {
      expect(parseIngredient(site, '1 cup milk and ½ cup cream')).toStrictEqual([
        { quantity: '1', measurement: 'cup', description: 'milk' },
        { quantity: '1/2', measurement: 'cup', description: 'cream' }
      ]);
      expect(parseIngredient(site, '4 tablespoons (½ stick) margarine')).toStrictEqual({
        quantity: '4', measurement: 'tablespoons', description: 'margarine', alt: '½ stick'
      });
    });

    it('should be read in the size of a piece for ' + site, function() {
      expect(parseIngredient(site, '1½-inch piece ginger')).toStrictEqual({
        quantity: '1', measurement: '1 1/2-inch piece', description: 'ginger'
      });
    });

    // The size of the things, and not how many.
    [
      ['2 ½-inch pieces ginger', { quantity: '2', description: '½-inch pieces ginger' }],
      ['½-inch-thick steaks', { description: '½-inch-thick steaks' }],
      ['1½-inch-thick steaks', { description: '1½-inch-thick steaks' }],
      ['1 cup milk and 1½-inch-thick steaks', [
        { quantity: '1', measurement: 'cup', description: 'milk' }, { description: '1½-inch-thick steaks' }
      ]]
    ].forEach(function([line, expected]) {
      it('should stay in `' + line + '` for ' + site, function() {
        expect(parseIngredient(site, line)).toStrictEqual(expected);
      });
    });
  });

  // The hyphen is a part of the name, and not of a size.
  [
    'all-purpose flour', 'bone-in chicken breasts', 'center-cut chops', 'cold-pressed oil', 'cream-style corn',
    'deep-fried shallots', 'dry-roasted peanuts', 'extra-virgin olive oil', 'farm-raised trout', 'fat-free milk',
    'fire-roasted tomatoes', 'five-spice powder', 'free-range eggs', 'freeze-dried berries', 'grass-fed steaks',
    'gluten-free buns', 'half-and-half', 'hard-boiled eggs', 'hard-cooked eggs', 'low-fat yogurt',
    'low-sodium broth', 'non-dairy milk', 'oil-packed tuna', 'old-fashioned oats', 'pan-fried noodles',
    'pre-baked crusts', 'semi-sweet chocolate', 'skin-on salmon', 'soft-boiled eggs', 'store-bought crusts',
    'sun-dried tomatoes', 'thick-cut chops', 'long-grain rice', 'wide-mouth jars', 'g-free buns'
  ].forEach(function(name) {
    ['fn', 'ci', 'se'].forEach(function(site) {
      it('should be read before `' + name + '` for ' + site, function() {
        var expected = parseIngredient(site, '1 1/2 ' + name);

        expect(expected.quantity).toBe('1 1/2');
        ['1\u00bd ', '1 \u00bd ', '1-1/2 ', '1-\u00bd ', '1 and 1/2 '].forEach(function(number) {
          expect(parseIngredient(site, number + name)).toStrictEqual(expected);
        });
        expect(normalizeIngredient(parseIngredient(site, '1\u00bd ' + name)).normalized.uncertain).toBeUndefined();
      });
    });
  });

  it('should keep the shopping name after them, so that a recommendation finds the food', function() {
    ['hard-boiled eggs', 'bone-in chicken breasts'].forEach(function(name) {
      var recipe = { title: 'Dinner', ingredients: [parseIngredient('se', '1\u00bd ' + name)] };

      expect(recipeParser.buildShoppingList([recipe])).toStrictEqual(recipeParser.buildShoppingList([
        { title: 'Dinner', ingredients: [parseIngredient('se', '1 1/2 ' + name)] }
      ]));
      expect(recipeParser.recommend([name], [recipe])[0].score).toBe(1);
    });
  });

  // Sizes of one thing, so there is no amount.
  [
    '-inch-thick steaks', ' inch-thick steaks', '-inch steaks', '-pound steaks', '-lb steaks', '-ounce steaks',
    '-oz steaks', '-cm slices', '-centimeter slices', '-mm slices', '-quart pots', '-gallon pots', '-liter pots',
    '-gram bars', '-g bars', '-kg hams', '-foot loaves', '-thick slices', '-long beans', '-wide noodles',
    ' cm-thick slices', '-pound-heavy hams', '-to-3-pound hams', '-to-2 1/2-inch strips', '-or-2-inch strips'
  ].forEach(function(size) {
    ['fn', 'ci', 'se'].forEach(function(site) {
      it('should not be read before `' + size + '` for ' + site, function() {
        ['1\u00bd', '\u00bd', '1-1/2'].forEach(function(number) {
          var parsed = parseIngredient(site, number + size);

          expect(parsed).toStrictEqual({ description: number + size });
          expect(normalizeIngredient(parsed).normalized).toMatchObject({ uncertain: true });
        });
      });
    });
  });

  it('should not run into the number before them when they are decoded', function() {
    expect(decodeFractions('1½ to 2 ¼ cups, ⅔ full')).toBe('1 1/2 to 2 1/4 cups, 2/3 full');
  });
});

describe('a hyphen between a whole number and a fraction', function() {
  ['fn', 'ci', 'se', 'generic'].forEach(function(site) {
    [
      ['1-1/2 cups milk', '1 1/2'],
      ['about 2-3/4 cups milk', '2 3/4'],
      ['1-\u00bd cups milk', '1 1/2'],
      ['1-1/2-2 cups milk', '1 1/2 to 2'],
      ['1-1/2 to 2-1/2 cups milk', '1 1/2 to 2 1/2'],
      ['1 to 1-1/2 cups milk', '1 to 1 1/2'],
      // Still ranges.
      ['1-2 cups milk', '1 to 2'],
      ['1/2-1 cups milk', '1/2 to 1'],
      ['1/2-3/4 cups milk', '1/2 to 3/4'],
      ['1 1/2-2 cups milk', '1 1/2 to 2'],
      ['1-1 1/2 cups milk', '1 to 1 1/2'],
      ['1-3/2 cups milk', '1 to 3/2'],
      ['0-1/2 cups milk', '0 to 1/2'],
      // Not clear, so it stays as it was. The normalized amount is `uncertain`.
      ['1 - 1/2 cups milk', '1 to 1/2'],
      ['1-1/0 cups milk', '1 to 1/0']
    ].forEach(function([line, quantity]) {
      it('should be read in `' + line + '` for ' + site, function() {
        expect(parseIngredient(site, line)).toStrictEqual({ quantity, measurement: 'cups', description: 'milk' });
      });
    });

    it('should not be read in the size of a thing for ' + site, function() {
      expect(parseIngredient(site, '1-1/2-inch-thick steaks')).toStrictEqual({
        description: '1-1/2-inch-thick steaks'
      });
    });
  });
});

describe('a fraction with a decimal', function() {
  // It can also be a choice, such as 1.5 or 2 cups, so nothing is guessed.
  ['fn', 'ci', 'se', 'generic'].forEach(function(site) {
    ['1.125/2 cups milk', '1.5 / 2 cups milk', '1/2.5 cups milk', '1 1.5/2 cups milk', '1 to 1.5/2 cups milk'
    ].forEach(function(line) {
      it('should stay in the description of `' + line + '` for ' + site, function() {
        expect(parseIngredient(site, line)).toStrictEqual({ description: line });
      });
    });

    it('should not give the second ingredient the quantity of the first for ' + site, function() {
      expect(parseIngredient(site, '3 cups sugar and 1.125/2 cups milk')).toStrictEqual([
        { quantity: '3', measurement: 'cups', description: 'sugar' }, { description: '1.125/2 cups milk' }
      ]);
    });
  });
});

// Each line has a number that looks complete until the character after it.
describe('a number that goes on', function() {
  [
    ['1,000,5 grams milk', { quantity: '1', alt: '5 grams milk' }],
    ['1,000.5.2 grams milk', { quantity: '1', alt: '000.5.2 grams milk' }],
    ['\u00bd2 cups milk', { description: '\u00bd2 cups milk' }],
    ['\u00bd.5 cups milk', { description: '\u00bd.5 cups milk' }],
    ['\u00bd/3 cups milk', { description: '\u00bd/3 cups milk' }],
    ['\u00bd\u00bc cups milk', { description: '\u00bd\u00bc cups milk' }],
    ['1-\u00bd2 cups milk', { quantity: '1', description: '\u00bd2 cups milk' }],
    ['1-\u00bd.5 cups milk', { quantity: '1', description: '\u00bd.5 cups milk' }],
    ['1-1/2/3 cups milk', { quantity: '1 to 1/2', description: '/3 cups milk' }],
    ['1-\u00bd\u00bc cups milk', { quantity: '1', description: '\u00bd\u00bc cups milk' }],
    ['1\u00bd-inch pieced quilts', { description: '1\u00bd-inch pieced quilts' }],
    // The comma after a name.
    ['milk 1,0000 x', { description: 'milk 1', alt: '0000 x' }],
    ['milk 1,000,5 x', { description: 'milk 1', alt: '5 x' }],
    ['milk 1234,567 x', { description: 'milk 1234', alt: '567 x' }],
    ['milk 1.5,000 x', { description: 'milk 1.5', alt: '000 x' }]
  ].forEach(function([line, expected]) {
    ['fn', 'ci', 'se'].forEach(function(site) {
      it('should not be cut in `' + line + '` for ' + site, function() {
        expect(parseIngredient(site, line)).toStrictEqual(expected);
      });
    });
  });
});

describe('a time that is divided by zero', function() {
  it('should be left out', function() {
    ['1/0 hours', '0/0 minutes', '1 1/0 hours 5 minutes'].forEach(function(time) {
      expect(mapTimes({ prepTime: time, totalTime: '1 1/2 hours' })).toStrictEqual([
        { kind: 30, hours: 1, minutes: 30 }
      ]);
    });
  });
});

describe('`and` between a whole number and a fraction', function() {
  ['fn', 'ci', 'se', 'generic'].forEach(function(site) {
    [
      ['1 and 1/2 cups milk', '1 1/2'],
      ['about 2 AND 3/4 cups milk', '2 3/4'],
      ['1 and \u00bd cups milk', '1 1/2'],
      ['1 and 1/2 to 2 cups milk', '1 1/2 to 2'],
      ['1 to 1 and 1/2 cups milk', '1 to 1 1/2']
    ].forEach(function([line, quantity]) {
      it('should be read in `' + line + '` for ' + site, function() {
        expect(parseIngredient(site, line)).toStrictEqual({ quantity, measurement: 'cups', description: 'milk' });
      });
    });

    it('should be read for the second ingredient for ' + site, function() {
      var milk = { quantity: '1', measurement: 'cup', description: 'milk' },
          cream = { quantity: '1 1/2', measurement: 'pints', description: 'cream' };

      expect(parseIngredient(site, '1 cup milk and 1 and 1/2 pints cream')).toStrictEqual([milk, cream]);
      expect(parseIngredient(site, '1 cup milk or 1 and 1/2 pints cream')).toStrictEqual({
        description: 'Or', isDivider: true, ingredients: [milk, cream]
      });
    });
  });

  ['fn', 'ci', 'se'].forEach(function(site) {
    // These split as before.
    [
      ['1 cup and 2 tablespoons milk', [
        { quantity: '1', measurement: 'cup' }, { quantity: '2', measurement: 'tablespoons', description: 'milk' }]],
      ['1 cup and 1/2 teaspoon milk', [
        { quantity: '1', measurement: 'cup' }, { quantity: '1/2', measurement: 'teaspoon', description: 'milk' }]],
      ['1 and 2 cups milk', [{ quantity: '1' }, { quantity: '2', measurement: 'cups', description: 'milk' }]],
      ['1 and 3/2 cups milk', [{ quantity: '1' }, { quantity: '3/2', measurement: 'cups', description: 'milk' }]],
      ['1 cup type 00 and 1/2 cup milk', [
        { quantity: '1', measurement: 'cup', description: 'type 00' },
        { quantity: '1/2', measurement: 'cup', description: 'milk' }]],
      ['salt and pepper', [{ description: 'kosher salt' }, { description: 'pepper' }]]
    ].forEach(function([line, expected]) {
      it('should split `' + line + '` for ' + site, function() {
        expect(parseIngredient(site, line)).toStrictEqual(expected);
      });
    });
  });
});

// Long enough for a version that takes quadratic time to need much more than the limit, and
// short enough for it to fail within seconds.
describe('a line of 20,000 to 100,000 characters', { timeout: 120000 }, function() {
  var size = 20000,
      // Some slow versions did little work for each character.
      longSize = 100000,
      fill = function(text, length) { return text.repeat(Math.ceil(length / text.length)).slice(0, length); },
      spaces = fill(' ', size),
      digits = fill('9', size / 2) + fill(' ', size / 2) + '/',
      description = function(text) { return function(result) { expect(result.description).toBe(text); }; },
      hasItems = function(count) {
        return function(result) { expect(result.ingredients || result).toHaveLength(count); };
      };

  // The name of the line, the line, and a check of its result.
  [
    ['open parentheses', fill('(', size), description(fill('(', size))],
    ['open parentheses in a direction', '1 cup milk, ' + fill('(', size), description('milk')],
    ['spaces in a name', '1 cup soy' + spaces + 'milk', description('soy milk')],
    ['spaces before `and`', '1 cup soy' + spaces + 'and milk', hasItems(2)],
    ['spaces before `or`', '1 cup soy' + spaces + 'or milk', hasItems(2)],
    ['spaces in a direction', '1 cup milk, very' + spaces + 'warm', description('milk')],
    ['digits, spaces and a slash', digits, description(digits.replace(/ +/, ' '))],
    ['digits, spaces and a slash in a name', '1 cup milk ' + digits, description('milk ' + digits.replace(/ +/, ' '))],
    ['digits after `cut into`', '1 lime cut into ' + fill('9', size), description('lime cut into ' + fill('9', size))],
    ['digits, spaces and a slash after `cut into`', '1 lime cut into ' + digits,
      description('lime cut into ' + digits.replace(/ +/, ' '))],
    ['spaces after `cut into`', '1 lime cut into 5' + spaces + 'pieces', function(result) {
      expect(result).toStrictEqual({ quantity: '1', description: 'lime', direction: 'cut into 5 pieces' });
    }],
    ['spaces after the juice of a fruit', '1 tablespoon zest and 2 tablespoons juice' + spaces + 'x lemon', hasItems(2)],
    ['many `cut into`', '1 lime' + fill(' cut into 1', size - 1) + '.', function(result) {
      expect(result.quantity).toBe('1');
    }],
    ['spaces after a vulgar fraction', '\u00bd' + spaces + 'milk', function(result) {
      expect(result).toStrictEqual({ quantity: '1/2', description: 'milk' });
    }],
    ['spaces after a whole number and a vulgar fraction', '1 \u00bd' + spaces + 'milk', function(result) {
      expect(result).toStrictEqual({ quantity: '1 1/2', description: 'milk' });
    }],
    ['spaces after a mixed number with a hyphen', '1-1/2' + spaces + 'milk', function(result) {
      expect(result).toStrictEqual({ quantity: '1 1/2', description: 'milk' });
    }],
    ['many `and`', 'a and '.repeat(size / 6) + 'a', hasItems(Math.floor(size / 6) + 1)],
    ['many `1 and`', '1 and '.repeat(size / 6) + '1', hasItems(Math.floor(size / 6) + 1)],
    ['many `and 1/2 or 1`', '1' + ' and 1/2 or 1'.repeat(longSize / 13), function(result) {
      expect(result).toStrictEqual([
        { quantity: '1 1/2', description: 'or 1' },
        { quantity: '1/2', description: 'or 1' + ' and 1/2 or 1'.repeat(Math.floor(longSize / 13) - 2) }
      ]);
    }],
    ['many `and 1/2`', '1' + ' and 1/2'.repeat(size / 8), function(result) {
      expect(result).toStrictEqual([{ quantity: '1 1/2' }].concat(
        Array.from({ length: size / 8 - 1 }, function() { return { quantity: '1/2' }; })));
    }],
    ['many `and` with a long direction', 'a and '.repeat(longSize / 12) + 'a, ' + fill('b ', longSize / 2),
      hasItems(Math.floor(longSize / 12) + 1)],
    ['many `or` with a long direction', 'a or '.repeat(longSize / 10) + 'a, ' + fill('b ', longSize / 2),
      hasItems(longSize / 10 + 1)],
    ['many thousands separators', '1 lime, 1' + fill(',000', size), description('lime')],
    ['many vulgar fractions', '1 lime ' + fill('\u00bd', size), description('lime ' + fill('\u00bd', size))]
  ].forEach(function([name, line, check]) {
    ['fn', 'ci', 'se'].forEach(function(site) {
      it('should take less than 200 ms of CPU time with ' + name + ' for ' + site, function() {
        var limit = cpu.budget(200),
            parsed;

        expect(cpu.fastest(function() { parsed = parseIngredient(site, line); }, limit)).toBeLessThan(limit);
        check(parsed);
      });
    });
  });
});
