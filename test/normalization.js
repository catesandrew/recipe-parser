import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var fs = require('fs'),
    path = require('path'),
    util = require('util'),
    createRandom = require('./golden/plist-cases').createRandom,
    assertLinear = require('./support/cpu-time').assertLinear,
    recipeParser = require('../'),
    quantity = require('../dist/model/quantity'),
    units = require('../dist/parsing/units');

var volumes = ['tsp', 'tbsp', 'fl oz', 'cup', 'pint', 'quart', 'gallon', 'ml', 'cl', 'dl', 'l'],
    masses = ['oz', 'lb', 'mg', 'g', 'kg'];

describe('units', function() {
  [
    ['cups', 'cup'], ['C', 'cup'], ['T', 'tbsp'], ['t', 'tsp'], ['T.', 'tbsp'], ['Tbsp.', 'tbsp'],
    ['TABLESPOONS', 'tbsp'], ['teaspoon', 'tsp'], ['fl. oz.', 'fl oz'], ['fluid  ounces', 'fl oz'],
    ['ounces', 'oz'], ['lbs.', 'lb'], ['grams', 'g'], ['litres', 'l'], ['L', 'l'], ['kilos', 'kg'],
    ['leaves', 'leaf'], ['loaves', 'loaf'], ['bunches', 'bunch'], ['dozens', 'dozen'], ['pkg', 'package'],
    ['', undefined], ['blob', undefined], ['constructor', undefined], ['__proto__', undefined]
  ].forEach(function(row) {
    it('should resolve the unit ' + JSON.stringify(row[0]), function() {
      expect(units.findUnit(row[0])).toBe(row[1]);
    });
  });
});

describe('convertQuantity', function() {
  [
    [[1, 'cup', 'tbsp'], 16],
    [[8, 'tbsp', 'cup'], 0.5],
    [[3, 'teaspoons', 'Tbsp.'], 1],
    [[1, 'gallon', 'cups'], 16],
    [[1, 'cup', 'ml'], 236.5882365],
    [[2, 'l', 'ml'], 2000],
    [[8, 'oz', 'lb'], 0.5],
    [[1, 'lb', 'g'], 453.59237],
    [[1.5, 'kg', 'g'], 1500],
    [[2, 'dozen', 'each'], 24],
    [[6, 'each', 'dozen'], 0.5],
    [[2, 'cloves', 'clove'], 2],
    [[{ min: 1, max: 2 }, 'cup', 'tbsp'], { min: 16, max: 32 }],
    // Another dimension, without a density.
    [[1, 'cup', 'g'], undefined],
    [[1, 'oz', 'fl oz'], undefined],
    [[1, 'cup', 'g', 'kosher salt'], undefined],
    [[1, 'cup', 'g', 'oats'], undefined],
    [[1, 'cup', 'g', 'constructor'], undefined],
    // A density does not help to count.
    [[1, 'stick', 'g', 'butter'], undefined],
    [[1, 'clove', 'each'], undefined],
    [[1, 'pinch', 'tsp'], undefined],
    [[1, 'blob', 'g'], undefined],
    [[1, 'g', 'blob'], undefined]
  ].forEach(function(row) {
    it('should convert ' + JSON.stringify(row[0]), function() {
      expect(units.convertQuantity.apply(null, row[0])).toStrictEqual(row[1]);
    });
  });

  [
    [NaN, 'g', 'kg'], [Infinity, 'g', 'kg'], [1e308, 'gallon', 'ml'], ['2', 'cup', 'ml'],
    [undefined, 'cup', 'ml'], [null, 'cup', 'ml'], [{}, 'cup', 'ml'], [NaN, 'cup', 'cup'],
    [{ min: 1, max: 1e308 }, 'gallon', 'ml'], [{ min: NaN, max: 2 }, 'cup', 'ml'],
    [{ min: 1, max: '2' }, 'cup', 'ml']
  ].forEach(function(args) {
    it('should not convert the amount ' + util.inspect(args), function() {
      expect(units.convertQuantity.apply(null, args)).toBeUndefined();
    });
  });

  // The approximate grams of a US cup.
  [
    ['water', 237], ['milk', 244], ['butter', 227], ['Olive Oil', 216], ['honey', 339],
    ['all-purpose flour', 125], ['sugar', 200], ['salt', 292], ['rice', 185],
    ['old-fashioned rolled oats', 89], ['rolled oats', 89], ['cornstarch', 112], ['vegetable oil', 198]
  ].forEach(function(row) {
    it('should convert a cup of ' + row[0] + ' to grams and back', function() {
      expect(units.convertQuantity(1, 'cup', 'g', row[0])).toBeCloseTo(row[1], 9);
      expect(units.convertQuantity(row[1], 'g', 'cup', row[0])).toBeCloseTo(1, 9);
    });
  });

  it('should convert there and back within one dimension', function() {
    var random = createRandom(1);

    [volumes, masses].forEach(function(names) {
      names.forEach(function(from) {
        names.forEach(function(to) {
          for (var i = 0; i < 20; i++) {
            var amount = random() * 1000,
                back = units.convertQuantity(units.convertQuantity(amount, from, to), to, from);

            // Relative to the amount.
            expect(Math.abs(back - amount) / amount, from + ' to ' + to).toBeLessThan(1e-9);
          }
        });
      });
    });
  });

  it('should not convert between volume and mass without a density', function() {
    volumes.forEach(function(volume) {
      masses.forEach(function(mass) {
        expect(units.convertQuantity(1, volume, mass)).toBeUndefined();
        expect(units.convertQuantity(1, mass, volume)).toBeUndefined();
      });
    });
  });
});

// The expected result without `kind` and `text`, which other tests check.
var range = function(min, max) { return { min: min, max: max }; };

describe('normalizeQuantity', function() {
  [
    // Numbers
    ['2', { amount: 2 }],
    ['1.5', { amount: 1.5 }],
    ['.5 kg', { amount: 0.5, unit: 'kg' }],
    ['1,000 g', { amount: 1000, unit: 'g' }],
    ['250ml', { amount: 250, unit: 'ml' }],
    ['two cups', { amount: 2, unit: 'cup' }],
    ['a pinch', { amount: 1, unit: 'pinch' }],
    ['An ounce', { amount: 1, unit: 'oz' }],
    ['half a dozen', { amount: 0.5, unit: 'dozen' }],
    ['one-half cup', { amount: 0.5, unit: 'cup' }],
    ['twenty ounces', { amount: 20, unit: 'oz' }],
    ['twenty five grams', { amount: 25, unit: 'g' }],
    ['twenty-five grams', { amount: 25, unit: 'g' }],
    ['Ninety-nine grams', { amount: 99, unit: 'g' }],
    ['forty grams', { amount: 40, unit: 'g' }],
    ['twenty to twenty five grams', { amount: range(20, 25), unit: 'g' }],
    ['thirty two and a half grams', { amount: 32.5, unit: 'g' }],
    ['two thirds cup', { amount: 2 / 3, unit: 'cup' }],
    ['two-thirds of a cup', { amount: 2 / 3, unit: 'cup' }],
    ['a third of a cup', { amount: 1 / 3, unit: 'cup' }],
    ['a quarter cup', { amount: 0.25, unit: 'cup' }],
    ['three quarters cup', { amount: 0.75, unit: 'cup' }],
    ['half a cup', { amount: 0.5, unit: 'cup' }],
    ['Half an ounce', { amount: 0.5, unit: 'oz' }],
    ['one and a half cups', { amount: 1.5, unit: 'cup' }],
    ['1 and a half cups', { amount: 1.5, unit: 'cup' }],
    ['two and three-quarters cups', { amount: 2.75, unit: 'cup' }],
    ['one and 1/2 cups', { amount: 1.5, unit: 'cup' }],
    ['one and a half to two cups', { amount: range(1.5, 2), unit: 'cup' }],
    ['scant 1 cup', { amount: 1, unit: 'cup', note: 'scant' }],
    ['a half-inch piece', { amount: 1, unit: 'piece', note: 'half-inch' }],
    ['half-and-half', { note: 'half-and-half' }],
    // Fractions
    ['1/2', { amount: 0.5 }],
    ['1 1/2 cups', { amount: 1.5, unit: 'cup' }],
    ['1-1/2 cups', { amount: 1.5, unit: 'cup' }],
    ['1 and 1/2 cups', { amount: 1.5, unit: 'cup' }],
    ['  1   1/2\tcups ', { amount: 1.5, unit: 'cup' }],
    ['\u00bd', { amount: 0.5 }],
    ['1\u00bd cups', { amount: 1.5, unit: 'cup' }],
    ['1 \u00be T', { amount: 1.75, unit: 'tbsp' }],
    ['\u215b tsp.', { amount: 0.125, unit: 'tsp' }],
    ['1\u20442 t', { amount: 0.5, unit: 'tsp' }],
    // Ranges
    ['1-2', { amount: range(1, 2) }],
    ['1 - 2 cups', { amount: range(1, 2), unit: 'cup' }],
    ['1\u20132 cups', { amount: range(1, 2), unit: 'cup' }],
    ['1 to 2', { amount: range(1, 2) }],
    ['3 or 4 cloves', { amount: range(3, 4), unit: 'clove' }],
    ['one to two cups', { amount: range(1, 2), unit: 'cup' }],
    ['1 1/2 to 2 lbs', { amount: range(1.5, 2), unit: 'lb' }],
    ['1 1/2-2 1/2 lbs', { amount: range(1.5, 2.5), unit: 'lb' }],
    ['\u00bc-\u00bd tsp', { amount: range(0.25, 0.5), unit: 'tsp' }],
    ['2-2', { amount: 2 }],
    // Package sizes and other notes
    ['2 (14 oz) cans', { amount: 2, unit: 'can', note: '14 oz' }],
    ['3 (10-ounce) bags', { amount: 3, unit: 'bag', note: '10-ounce' }],
    ['1 (14 1/2 ounces) can', { amount: 1, unit: 'can', note: '14 1/2 ounces' }],
    ['1 14-ounce can', { amount: 1, unit: 'can', note: '14-ounce' }],
    // One piece, of 1/2 or of 1 1/2 inches.
    ['1 1/2-inch piece', { amount: 1, unit: 'piece', note: '1/2-inch' }],
    ['3 (1/2-inch) pieces', { amount: 3, unit: 'piece', note: '1/2-inch' }],
    ['1 (1- by 3-inch) strip', { amount: 1, unit: 'strip', note: '1- by 3-inch' }],
    ['8 ounces each', { amount: 8, unit: 'oz', note: 'each' }],
    ['about 2 tablespoons', { amount: 2, unit: 'tbsp', note: 'about' }],
    ['1 generous tablespoon', { amount: 1, unit: 'tbsp', note: 'generous' }],
    ['1 heaping cup', { amount: 1, unit: 'cup', note: 'heaping' }],
    ['2 US cups', { amount: 2, unit: 'cup', note: 'US' }],
    ['2 U.S. fl oz', { amount: 2, unit: 'fl oz', note: 'U.S.' }],
    ['1 lightly packed cup', { amount: 1, unit: 'cup', note: 'lightly packed' }],
    ['1 scant cup plus 2 tbsp', { amount: 1.125, unit: 'cup', note: 'scant' }],
    ['2 tb', { amount: 2, unit: 'tbsp' }],
    ['1 large head', { amount: 1, unit: 'head', note: 'large' }],
    ['2 medium', { amount: 2, unit: 'each', note: 'medium' }],
    ['2 blobs', { amount: 2, note: 'blobs' }],
    ['pinch', { unit: 'pinch' }],
    ['large pinch', { unit: 'pinch', note: 'large' }],
    ['heaping pinch', { unit: 'pinch', note: 'heaping' }],
    ['good large pinches', { unit: 'pinch', note: 'good large' }],
    ['2 14 oz cans', { amount: 2, unit: 'can', note: '14 oz' }],
    ['1 package 10 ounces', { amount: 1, unit: 'package', note: '10 ounces' }],
    ['2 x 400g', { amount: 2, unit: 'each', note: '400g' }],
    ['2x400g', { amount: 2, unit: 'each', note: '400g' }],
    ['2 \u00d7 400 g tins', { amount: 2, unit: 'tin', note: '400 g' }],
    ['2 x 14-ounce cans', { amount: 2, unit: 'can', note: '14 ounce' }],
    // Compound amounts
    ['1 lb 4 oz', { amount: 1.25, unit: 'lb' }],
    ['1 pound, 4 ounces', { amount: 1.25, unit: 'lb' }],
    ['2 cups, 3 tbsp', { amount: 2.1875, unit: 'cup' }],
    ['1 cup plus 2 tablespoons', { amount: 1.125, unit: 'cup' }],
    ['1 cup and two tablespoons', { amount: 1.125, unit: 'cup' }],
    ['1 cup & 2 tbsp', { amount: 1.125, unit: 'cup' }],
    ['1 cup + 2 tbsp', { amount: 1.125, unit: 'cup' }],
    ['1 kg 500 g', { amount: 1.5, unit: 'kg' }],
    // Not an amount
    ['to taste', { note: 'to taste' }],
    ['', {}],
    ['a few sprigs', { note: 'a few sprigs' }],
    ['constructor', { note: 'constructor' }]
  ].forEach(function(row) {
    it('should normalize ' + JSON.stringify(row[0]), function() {
      var actual = quantity.normalizeQuantity(row[0]),
          expected = Object.assign({ text: row[0] }, row[1]);

      if (expected.unit) { expected.kind = units.kindOf(expected.unit); }
      expect(actual).toStrictEqual(expected);
    });
  });

  // There is a number, but the amount is not clear.
  [
    '1 cup minus 1 tbsp', '1 cup less 1 tbsp', '1 quarter cup', '1 half cup', 'two quarters cup', 'two half cups',
    'third cup', 'one hundred grams', 'a hundred grams', 'twenty five hundred grams', 'twenty three four grams', 'half inch piece',
    '1e3 g', '1E3 g', '1 000 g', '1 1/2 1/2', '1 1/2 1/2 cups', '1 1/2 to 1/2 cups', '2-1', '1 1/0 cups', '1/0 cup',
    '1 cup/240 ml', '1 cup 240 ml', '1 lb 16 oz', '1 lb 450 g', '1 lb 2 cups', '1 to 2 lb 4 oz', '1 lb 4 oz 2',
    '1 cup and a half', '1 cup to 2 cups', '1 cup or 2', '2 14', '2 14 oz',
    '2 to 14 ounce cans', '2 x 400', '2 x 2 inch', '2 x 400g 3', '1/0 x 400g', '14-ounce can', '1/2 inch thick',
    // 3 pieces of 1/2 inch, or pieces of 3 1/2 inches.
    '3 1/2-inch pieces', '1 1/2 inch pieces', '1 1/2-inch pieces', '2 1/2-inch piece', '1 1/2 inch', '1 1/2" pieces',
    '2 to 3 1/2-inch pieces',
    '1 metric cup', '1 imperial pint', '2% milk', '1,5 l', '1.2.3', '-1 cup'
  ].forEach(function(text) {
    it('should be uncertain about ' + JSON.stringify(text), function() {
      expect(quantity.normalizeQuantity(text)).toStrictEqual({ note: text, uncertain: true, text: text });
    });
  });

  // `2 12 oz` comes from the parsers as `2 to 12 oz`.
  it('should be uncertain about a wide range', function() {
    ['2 to 12 oz', '1 to 12 tablespoons', '1 to 4 cups', '100 g to 400', '1 to 500 g', '1 to 10'].forEach(function(text) {
      var actual = quantity.normalizeQuantity(text);

      expect(actual.uncertain).toBe(true);
      expect(actual.amount).toBeUndefined();
    });
    expect(quantity.normalizeQuantity('2 to 12 oz'))
      .toStrictEqual({ note: 'wide range: 2 to 12 oz', uncertain: true, text: '2 to 12 oz' });
    expect(quantity.normalizeQuantity('1 to 3 cups').amount).toStrictEqual(range(1, 3));
    expect(quantity.normalizeQuantity('2 to 8 cloves').amount).toStrictEqual(range(2, 8));
  });

  it('should tell the kinds of units apart', function() {
    expect(['2 cups', '2 g', '2 cans'].map(function(text) {
      return quantity.normalizeQuantity(text).kind;
    })).toStrictEqual(['volume', 'mass', 'count']);
  });

  it('should give a finite amount or none for any text', function() {
    var random = createRandom(2),
        pieces = ['1', '2', '0', '10', '/', '-', '\u2013', ' ', ' ', '.', ',', '(', ')', '%', '"', '\u00bd',
          '\u215b', '\u2044', 'a', 'half', 'one', 'and', 'to', 'or', 'x', 'cup', 'oz', 'fl oz', 'T', 'inch',
          'large', 'about', 'pinch', 'to taste', '\n', '\u0000', '\ud83c', '\ud83c\udf4b', '$&', '\\', '9'.repeat(400), 'lb', 'minus',
          'plus', ' 4 oz', 'quarter', 'e3', '14-ounce'],
        checkShape = function(result) {
          var amount = result.amount,
              message = JSON.stringify(result);

          expect(['amount', 'unit', 'kind', 'note', 'uncertain', 'text'], message)
            .toEqual(expect.arrayContaining(Object.keys(result)));
          expect(typeof result.text, message).toBe('string');
          expect(result.kind, message).toBe(result.unit && units.kindOf(result.unit));
          if ('unit' in result) { expect(units.findUnit(result.unit), message).toBe(result.unit); }
          if ('note' in result) { expect(result.note, message).toMatch(/./); }
          if ('uncertain' in result) {
            expect([result.uncertain, amount, result.unit], message).toStrictEqual([true, undefined, undefined]);
          }
          if ('amount' in result) {
            var bounds = typeof amount === 'number' ? [amount, amount] : [amount.min, amount.max];
            expect(bounds.every(Number.isFinite), message).toBe(true);
            expect(bounds[0], message).toBeLessThanOrEqual(bounds[1]);
          }
        },
        check = function(text) {
          var result = quantity.normalizeQuantity(text);
          expect(result.text).toBe(text);
          checkShape(result);

          [
            { quantity: text, measurement: text, description: text },
            { quantity: '1', description: text },
            { quantity: '1', measurement: 'cup', description: text },
            { quantity: '1', description: 'lb', alt: text }
          ].forEach(function(ingredient) {
            var actual = quantity.normalizeIngredient(ingredient),
                normalized = actual.normalized;

            if (normalized) { checkShape(normalized); }
            delete actual.normalized;
            expect(actual).toStrictEqual(ingredient);
          });

          var converted = units.convertQuantity(1, text, 'g', text);
          expect(converted === undefined || Number.isFinite(converted), JSON.stringify(text)).toBe(true);
        };

    for (var i = 0; i < 5000; i++) {
      check(Array.from({ length: Math.floor(random() * 9) }, function() {
        return pieces[Math.floor(random() * pieces.length)];
      }).join(''));
    }
  });
});

// The timeout is above the time limit, so that a slow run fails with the time that it took.
describe('normalization of long texts', { timeout: 60000 }, function() {
  var rowsOf = function(length) {
    var long = function(piece) { return piece.repeat(Math.ceil(length / piece.length)); };

    return [
      ['commas', '1 word' + long(',') + 'x'], ['punctuation', '1 cup ' + long(',;:') + 'x'],
      ['digits', long('1')], ['digits after a unit', '1 cup ' + long('1')], ['zeros', '1/' + long('0')],
      ['spaces', '1' + long(' ') + 'x'], ['open parentheses', '1 ' + long('(')], ['parentheses', '1 ' + long('(1)')],
      ['letters', '1 ' + long('a')], ['words', '1 ' + long('a ')], ['units', '1 ' + long('lb ')],
      ['compounds', long('1 lb ')], ['fractions', long('\u00bd')], ['fraction words', '1 ' + long('half ')],
      ['multiples', long('2 x ')], ['hyphens', '1 ' + long('-')], ['slashes', long('1/')], ['points', '1 ' + long('.')],
      ['sizes', '1 ' + long('1-inch ')], ['qualifiers', '1 ' + long('heaping ')],
      ['other foods', '1 cup milk ' + long('plus 1 egg ') + 'yolk']
    ];
  };
  var texts = { 25000: rowsOf(25000), 100000: rowsOf(100000) };

  texts[25000].forEach(function(row, index) {
    it('should take linear time for ' + row[0], function() {
      [
        function(text) { quantity.normalizeQuantity(text); },
        function(text) { quantity.normalizeIngredient({ quantity: '1', description: text }); },
        function(text) { quantity.normalizeIngredient({ quantity: '1', measurement: 'cup', description: text.slice(2) }); },
        function(text) { quantity.normalizeIngredient({ quantity: '1', description: text.slice(2), alt: text }); }
      ].forEach(function(run) {
        assertLinear(function(length) { run(texts[length][index][1]); }, 25000);
      });
    });
  });
});

describe('normalizeIngredient', function() {
  [
    ['no measurement', { quantity: '2', description: 'limes' },
      { amount: 2, unit: 'each', kind: 'count', text: '2' }],
    ['an unknown measurement', { quantity: '2', measurement: 'blobs', description: 'jam' },
      { amount: 2, note: 'blobs', text: '2 blobs' }],
    ['a package size', { quantity: '2 (14 oz)', measurement: 'cans', description: 'tomatoes' },
      { amount: 2, unit: 'can', kind: 'count', note: '14 oz', text: '2 (14 oz) cans' }],
    ['a measurement only', { measurement: 'pinch', description: 'red pepper flakes' },
      { unit: 'pinch', kind: 'count', text: 'pinch' }],
    ['a measurement that is no unit', { measurement: 'half', description: '-and-half' }, undefined],
    ['to taste', { description: 'kosher salt', direction: 'to taste' }, { note: 'to taste', text: 'to taste' }],
    ['no amount', { description: 'Cooking spray' }, undefined],
    ['nothing', {}, undefined],
    // The parsers leave a unicode fraction in the description.
    ['a fraction after the quantity', { quantity: '1', measurement: 'cups', description: '\u00bd milk' },
      { amount: 1.5, unit: 'cup', kind: 'volume', text: '1 \u00bd cups' }],
    ['a fraction without a quantity', { description: '\u00bd lime' },
      { amount: 0.5, unit: 'each', kind: 'count', text: '\u00bd' }]
  ].forEach(function(row) {
    it('should normalize an ingredient with ' + row[0], function() {
      var input = structuredClone(row[1]),
          expected = row[2] ? Object.assign({}, row[1], { normalized: row[2] }) : row[1];

      expect(quantity.normalizeIngredient(input)).toStrictEqual(expected);
      expect(input).toStrictEqual(row[1]);
    });
  });

  it('should keep a valid amount that the caller passes', function() {
    [
      { amount: 2, unit: 'cup', kind: 'volume', text: '2 cups' },
      { amount: range(1, 2), unit: 'each', kind: 'count', note: 'large', text: '' }
    ].forEach(function(normalized) {
      var milk = { description: 'milk', normalized: normalized };
      expect(quantity.normalizeIngredient(milk)).toStrictEqual(milk);
    });
  });

  [
    { amount: NaN }, { amount: Infinity }, { amount: -Infinity }, { amount: -1 }, { amount: '2' }, { amount: null },
    { amount: [] }, { amount: {} }, { amount: range(1, NaN) }, { amount: range('1', 2) }, { amount: range(2, 1) },
    { amount: 1, unit: 'blob' }, { amount: 1, unit: 2 }, { amount: 1, unit: 'cups' }
  ].forEach(function(given) {
    it('should reject the normalized amount ' + util.inspect(given), function() {
      var milk = { description: 'milk', normalized: Object.assign({ text: '2 cups' }, given) };

      expect(quantity.normalizeIngredient(milk).normalized)
        .toStrictEqual({ note: '2 cups', uncertain: true, text: '2 cups' });
      expect(quantity.normalizeIngredient([milk])[0].normalized.uncertain).toBe(true);
      expect(quantity.normalizeIngredient(Object.assign({ quantity: '1' }, milk)).normalized)
        .toStrictEqual({ amount: 1, unit: 'each', kind: 'count', text: '1' });
    });
  });

  it('should reject a normalized that is not an object', function() {
    [null, 2, 'x'].forEach(function(normalized) {
      expect(quantity.normalizeIngredient({ description: 'milk', normalized: normalized }).normalized.amount)
        .toBeUndefined();
    });
  });

  it('should normalize a list and a group', function() {
    var lime = { quantity: '1', description: 'lime' },
        normalized = quantity.normalizeIngredient(lime),
        group = { description: 'Or', isDivider: true, ingredients: [lime] };

    expect(quantity.normalizeIngredient([lime, lime])).toStrictEqual([normalized, normalized]);
    expect(quantity.normalizeIngredient(group))
      .toStrictEqual({ description: 'Or', isDivider: true, ingredients: [normalized] });
  });
});

// Lines through the real parsers, with every field of `normalized` except `kind`.
['ci', 'se'].forEach(function(site) {
  describe('normalizeIngredient after the parser ' + site, function() {
    var normalize = function(line) {
      var parsed = quantity.normalizeIngredient(recipeParser.parseIngredient(site, line)),
          list = Array.isArray(parsed) ? parsed : parsed.isDivider ? parsed.ingredients : [parsed];

      return list.map(function(ingredient) { return ingredient.normalized; });
    };

    [
      ['lb', 'lb'], ['oz', 'oz'], ['g', 'g'], ['kg', 'kg'], ['ml', 'ml'], ['l', 'l'], ['tsp', 'tsp'],
      ['tbsp', 'tbsp'], ['T', 'tbsp'], ['t', 'tsp'], ['c', 'cup'], ['fl oz', 'fl oz'], ['pt', 'pint'],
      ['qt', 'quart'], ['pkg', 'package'], ['lbs.', 'lb'], ['Oz.', 'oz'], ['Tbsp.', 'tbsp'], ['C.', 'cup'],
      ['fl. oz.', 'fl oz'], ['fluid ounces', 'fl oz'], ['doz', 'dozen']
    ].forEach(function(row) {
      it('should find the unit ' + row[0], function() {
        expect(normalize('2 ' + row[0] + ' foo'))
          .toStrictEqual([{ amount: 2, unit: row[1], kind: units.kindOf(row[1]), text: '2 ' + row[0] }]);
      });
    });

    [
      ['250g flour', { amount: 250, unit: 'g', text: '250 g' }],
      ['250ml milk', { amount: 250, unit: 'ml', text: '250 ml' }],
      ['1-2 lb beef', { amount: range(1, 2), unit: 'lb', text: '1 to 2 lb' }],
      ['100 to 150 g flour', { amount: range(100, 150), unit: 'g', text: '100 to 150 g' }],
      ['4 oz (113 g) butter', { amount: 4, unit: 'oz', text: '4 oz' }],
      ['8 ounces milk', { amount: 8, unit: 'oz', text: '8 ounces' }],
      ['1 cup 2% milk', { amount: 1, unit: 'cup', text: '1 cup' }],
      // Qualifiers
      ['1 heaping cup flour', { amount: 1, unit: 'cup', note: 'heaping', text: '1 heaping cup' }],
      ['1 heaped tbsp sugar', { amount: 1, unit: 'tbsp', note: 'heaped', text: '1 heaped tbsp' }],
      ['1 scant cup flour', { amount: 1, unit: 'cup', note: 'scant', text: '1 scant cup' }],
      ['1 rounded tsp salt', { amount: 1, unit: 'tsp', note: 'rounded', text: '1 rounded tsp' }],
      ['1 level tbsp sugar', { amount: 1, unit: 'tbsp', note: 'level', text: '1 level tbsp' }],
      ['1 generous cup milk', { amount: 1, unit: 'cup', note: 'generous', text: '1 generous cup' }],
      ['2 US cups milk', { amount: 2, unit: 'cup', note: 'US', text: '2 US cups' }],
      ['2 heaping c flour', { amount: 2, unit: 'cup', note: 'heaping', text: '2 heaping c' }],
      ['2 tb butter', { amount: 2, unit: 'tbsp', text: '2 tb' }],
      ['3 tbs butter', { amount: 3, unit: 'tbsp', text: '3 tbs' }],
      ['3 tbsps butter', { amount: 3, unit: 'tbsp', text: '3 tbsps' }],
      // Not a unit
      ['3 dried bay leaves', { amount: 3, unit: 'each', text: '3' }],
      ['2 peanut butter cups', { amount: 2, unit: 'each', text: '2' }],
      ['2 limes', { amount: 2, unit: 'each', text: '2' }],
      ['2 T-bone steaks', { amount: 2, unit: 'each', text: '2' }],
      ['2 large eggs', { amount: 2, unit: 'each', note: 'large', text: '2 large' }],
      // Fractions
      ['1\u00bd lb beef', { amount: 1.5, unit: 'lb', text: '1 1/2 lb' }],
      ['1\u00bd cups milk', { amount: 1.5, unit: 'cup', text: '1 1/2 cups' }],
      ['\u00bd tsp salt', { amount: 0.5, unit: 'tsp', text: '1/2 tsp' }],
      ['1 and 1/2 cups milk', { amount: 1.5, unit: 'cup', text: '1 1/2 cups' }],
      ['2 and 1/2 lb beef', { amount: 2.5, unit: 'lb', text: '2 1/2 lb' }],
      ['1 and 1/2 onions', { amount: 1.5, unit: 'each', text: '1 1/2' }],
      ['1 and \u00bd cups milk', { amount: 1.5, unit: 'cup', text: '1 1/2 cups' }],
      ['1\u00bd-2 cups milk', { amount: range(1.5, 2), unit: 'cup', text: '1 1/2 to 2 cups' }],
      // Compound amounts
      ['1 lb 4 oz beef', { amount: 1.25, unit: 'lb', text: '1 lb 4 oz' }],
      ['1 lb, 4 oz beef', { amount: 1.25, unit: 'lb', text: '1 lb 4 oz' }],
      ['1 pound 4 ounces beef', { amount: 1.25, unit: 'lb', text: '1 pound 4 ounces' }],
      ['2 cups, 3 tbsp milk', { amount: 2.1875, unit: 'cup', text: '2 cups 3 tbsp' }],
      ['2 cups plus 3 tbsp milk', { amount: 2.1875, unit: 'cup', text: '2 cups plus 3 tbsp' }],
      // Package sizes
      ['2 (14 oz) cans tomatoes', { amount: 2, unit: 'can', note: '14 oz', text: '2 (14 oz) cans' }],
      ['1 package 10 ounces spinach', { amount: 1, unit: 'package', note: '10 ounces', text: '1 package 10 ounces' }],
      ['2 x 400g', { amount: 2, unit: 'each', note: '400g', text: '2 x 400g' }],
      ['2x400g', { amount: 2, unit: 'each', note: '400g', text: '2 x 400g' }],
      ['2 x 400g tins tomatoes', { amount: 2, unit: 'tin', note: '400g', text: '2 x 400g tins' }],
      ['2x400g tins tomatoes', { amount: 2, unit: 'tin', note: '400g', text: '2 x 400g tins' }],
      // The parsers leave an amount in words in the description, or in the measurement.
      ['two thirds cup milk', { amount: 2 / 3, unit: 'cup', text: 'two thirds cup' }],
      ['a quarter cup milk', { amount: 0.25, unit: 'cup', text: 'a quarter cup' }],
      ['a third of a cup milk', { amount: 1 / 3, unit: 'cup', text: 'a third of a cup' }],
      ['half a cup milk', { amount: 0.5, unit: 'cup', text: 'half a cup' }],
      ['half cup milk', { amount: 0.5, unit: 'cup', text: 'half cup' }],
      ['two cups milk', { amount: 2, unit: 'cup', text: 'two cups' }],
      ['one to two cups milk', { amount: range(1, 2), unit: 'cup', text: 'one to two cups' }],
      ['a scant cup flour', { amount: 1, unit: 'cup', note: 'scant', text: 'a scant cup' }],
      ['scant 1 cup flour', { amount: 1, unit: 'cup', note: 'scant', text: 'scant 1 cup' }],
      ['a pinch salt', { amount: 1, unit: 'pinch', text: 'a pinch' }],
      ['two limes', { amount: 2, unit: 'each', text: 'two' }],
      ['twenty five limes', { amount: 25, unit: 'each', text: 'twenty five' }],
      ['thirty-two limes', { amount: 32, unit: 'each', text: 'thirty-two' }],
      ['ninety limes', { amount: 90, unit: 'each', text: 'ninety' }],
      ['twenty five cups milk', { amount: 25, unit: 'cup', text: 'twenty five cups' }],
      ['two one-inch steaks', { amount: 2, unit: 'each', text: 'two' }],
      ['a large egg', { amount: 1, unit: 'each', text: 'a' }],
      ['half an onion', { amount: 0.5, unit: 'each', text: 'half an' }],
      // No amount
      ['all-purpose flour', undefined],
      ['a few sprigs thyme', undefined]
    ].forEach(function(row) {
      it('should normalize ' + JSON.stringify(row[0]), function() {
        var expected = row[1] && Object.assign({ kind: units.kindOf(row[1].unit) }, row[1]);
        expect(normalize(row[0])).toStrictEqual([expected]);
      });
    });

    // A size does not hide the unit. The parsers know only `small`, `medium` and `large`, and
    // leave the other words in the description.
    [
      'small', 'medium', 'large', 'extra-large', 'big', 'tiny', 'healthy', 'hefty', 'good', 'generous', 'heaping', 'scant'
    ].forEach(function(size) {
      ['pinch', 'dash', 'splash', 'drizzle', 'teaspoon', 'handful'].forEach(function(name) {
        it('should find the unit of a ' + size + ' ' + name, function() {
          var unit = units.findUnit(name),
              expected = { unit: unit, kind: units.kindOf(unit), note: size },
              one = Object.assign({ amount: 1 }, expected);

          expect(unit).toBeDefined();
          ['', 'of '].forEach(function(of) {
            var text = size + ' ' + name;
            expect(normalize(text + ' ' + of + 'thyme')).toStrictEqual([Object.assign({ text: text }, expected)]);
            ['a ', 'one ', '1 '].forEach(function(number) {
              expect(normalize(number + text + ' ' + of + 'thyme')).toStrictEqual([Object.assign({ text: number + text }, one)]);
            });
          });
        });
      });
    });

    [
      ['large pinches thyme', { unit: 'pinch', note: 'large', text: 'large pinches' }],
      ['2 healthy pinches of thyme', { amount: 2, unit: 'pinch', note: 'healthy', text: '2 healthy pinches' }],
      ['a good big pinch thyme', { amount: 1, unit: 'pinch', note: 'good big', text: 'a good big pinch' }],
      ['a drizzle of honey', { amount: 1, unit: 'drizzle', text: 'a drizzle' }],
      ['2 big cans tomatoes', { amount: 2, unit: 'can', note: 'big', text: '2 big cans' }],
      ['1 large tbsp honey', { amount: 1, unit: 'tbsp', note: 'large', text: '1 large tbsp' }],
      ['2 large cloves', { amount: 2, unit: 'each', note: 'large', text: '2 large' }],
      ['large head garlic', { unit: 'head', note: 'large', text: 'large head' }],
      // Not a unit, or not before a food
      ['large egg', undefined], ['good olive oil', undefined], ['large cloves', undefined], ['good T bone steaks', undefined]
    ].forEach(function(row) {
      it('should read the size in ' + JSON.stringify(row[0]), function() {
        var expected = row[1] && Object.assign({ kind: units.kindOf(row[1].unit) }, row[1]);
        expect(normalize(row[0])).toStrictEqual([expected]);
      });
    });

    it('should be uncertain about a mixed number that is a size', function() {
      expect(normalize('1\u00bd-inch-thick steaks')).toStrictEqual([
        { note: '1 1/2-inch-thick steaks', uncertain: true, text: '1\u00bd-inch-thick steaks' }
      ]);
    });

    it('should not copy an amount to a pinch with a size', function() {
      expect(normalize('1 cup sugar and big pinch of salt')[1])
        .toStrictEqual({ unit: 'pinch', kind: 'count', note: 'big', text: 'big pinch' });
    });

    // The line, and the text that is not clear.
    [
      ['2 T', '2 T'], ['2 c', '2 c'], ['2 T bone steaks', '2 T'],
      ['1 cup minus 1 tbsp flour', '1 cup minus 1 tbsp'], ['1 cup to 2 cups milk', '1 cup to 2 cups'],
      ['1 cup/240 ml milk', '1 cup 240 ml'], ['1 quarter cup milk', '1 quarter cup milk'],
      ['1e3 g flour', '1 e3 g flour'], ['1 000 g flour', '1 to 000 g'],
      ['0,500 g flour', '0 500 g flour'], ['1 1/2 1/2 cups milk', '1 1/2 to 1/2 cups'],
      ['1.125/2 cups milk', '1.125/2 cups milk'],
      ['1-1/2-inch-thick steaks', '1-1/2-inch-thick steaks'],
      ['1 1/0 cups milk', '1 1/0 cups'], ['2% milk', '2 % milk'],
      ['3 pounds \u00bd-inch-thick steaks', '3 pounds \u00bd-inch-thick steaks'],
      ['2 \u00bd-inch pieces ginger', '2 \u00bd-inch pieces ginger'],
      // The size of the pieces, and not how many.
      ['1\u00bd-inch pieces ginger', '1 1/2 inch pieces'], ['1-1/2-inch pieces ginger', '1 1/2 inch pieces'],
      ['1 and 1/2-inch pieces ginger', '1 1/2 inch pieces'], ['1 1/2 inch pieces ginger', '1 1/2 inch pieces'],
      ['1 1/2-inch pieces ginger', '1 1/2 inch pieces'], ['2-1/2 inch pieces', '2 1/2 inch pieces'],
      // The number can be a part of the name.
      ['five spice powder', 'five spice powder'], ['seven grain crackers', 'seven grain crackers'],
      ['a good olive oil', 'a good olive'],
      // More than one number.
      ['two three limes', 'two three limes'], ['twenty three four limes', 'twenty three four'],
      ['twenty five-ounce steaks', 'twenty five-ounce steaks'],
      ['twenty five hundred limes', 'twenty five hundred'],
      ['1 & 1/2 cups milk', '1 & 1/2 cups'],
      // An unknown word before the unit.
      ['a metric cup milk', 'a metric cup milk'],
      ['1 metric cup milk', '1 metric cup milk'], ['1 slightly heaping cup flour', '1 slightly heaping cup'],
      ['2 dented cans tomatoes', '2 dented cans tomatoes'],
      // The parsers make a range of these.
      ['2 14 oz cans tomatoes', '2 to 14 oz cans'], ['2 14 ounce cans tomatoes', '2 to 14 ounce cans'],
      ['1 14-oz can tomatoes', '1 to 14 -oz can tomatoes'],
      ['1 14-ounce can black beans', '1 to 14 -ounce can black']
    ].forEach(function(row) {
      it('should be uncertain about ' + JSON.stringify(row[0]), function() {
        expect(normalize(row[0]))
          .toStrictEqual([{ note: row[1].replaceAll('\u00bd', '1/2'), uncertain: true, text: row[1] }]);
      });
    });

    // The parsers write ` to ` between two adjacent numbers.
    it('should not make a range of a count and a size', function() {
      [
        ['2 12 oz steaks', '2 to 12 oz'], ['4 16 ounce steaks', '4 to 16 ounce'],
        ['1 12 oz steak', '1 to 12 oz'], ['1 500 g flour', '1 to 500 g'],
        ['1 to 12 tablespoons milk', '1 to 12 tablespoons']
      ].forEach(function(row) {
        expect(normalize(row[0])).toStrictEqual([{ note: 'wide range: ' + row[1], uncertain: true, text: row[1] }]);
      });
      ['2 6 oz fillets', '2 5 oz cans tuna'].forEach(function(line) {
        expect(normalize(line)[0].uncertain, line).toBe(true);
      });
      // A known limit: the parsers return the same for both lines.
      [['4 6 oz steaks', '4-6 oz steaks'], ['2 3 lb chickens', '2-3 lb chickens']].forEach(function(lines) {
        expect(recipeParser.parseIngredient(site, lines[0])).toStrictEqual(recipeParser.parseIngredient(site, lines[1]));
      });
      expect(normalize('4 6 oz steaks')[0].amount).toStrictEqual(range(4, 6));
      expect(normalize('1-2 cups milk')[0].amount).toStrictEqual(range(1, 2));
      expect(normalize('2 to 3 lb beef')[0].amount).toStrictEqual(range(2, 3));
      expect(normalize('1 to 3 tablespoons milk')[0].amount).toStrictEqual(range(1, 3));
      expect(normalize('2 to 8 limes')[0].amount).toStrictEqual(range(2, 8));
    });

    it('should be uncertain when an amount follows the name', function() {
      [
        ['1 cup milk plus 2 tablespoons', '1 cup plus 2 tablespoons'],
        ['1 cup sugar, plus 2 tablespoons', '1 cup plus 2 tablespoons'],
        ['1 cup milk + 2 tablespoons', '1 cup + 2 tablespoons'],
        ['two cups milk plus 2 tablespoons', 'two cups plus 2 tablespoons'],
        ['1 cup sugar, plus 2 tablespoons for dusting', '1 cup plus 2 tablespoons'],
        ['1 cup sugar plus 1 tablespoon more', '1 cup plus 1 tablespoon'],
        ['4 tablespoons butter, plus 1 tablespoon melted', '4 tablespoons plus 1 tablespoon'],
        ['4 tablespoons butter, plus 1 tablespoon butter, softened', '4 tablespoons plus 1 tablespoon'],
        ['1 cup plus 2 tablespoons milk plus 1 teaspoon', '1 cup plus 2 tablespoons plus 1 teaspoon']
      ].forEach(function(row) {
        expect(normalize(row[0]), row[0]).toStrictEqual([{ note: row[1], uncertain: true, text: row[1] }]);
      });
      [
        ['1 cup plus 2 tablespoons milk', 1.125], ['1 lb plus 4 oz beef', 1.25],
        // Another food
        ['2 tablespoons butter plus 1 teaspoon oil', 2], ['2 eggs plus one yolk', 2],
        ['6 ounces bacon, crumbled, plus 1 tablespoon reserved bacon fat', 6],
        ['2 tablespoons lemon juice, plus 1 lemon, cut into wedges', 2],
        ['1 cup milk plus more for serving', 1], ['1 cup sugar, plus extra for dusting', 1]
      ].forEach(function(row) {
        expect(normalize(row[0])[0].amount, row[0]).toBe(row[1]);
      });
    });

    it('should read a decimal with more than two digits as one number', function() {
      [
        ['2.125 cups milk', 2.125], ['1.375 cups milk', 1.375], ['1.666 cups milk', 1.666],
        ['1.333 cups milk', 1.333], ['1.125 cups milk', 1.125], ['0.333 cups milk', 0.333],
        ['1.252 cups milk', 1.252], ['3.14159 pounds beef', 3.14159], ['10.0625 oz beef', 10.0625],
        ['2.125 onions', 2.125], ['1.12 cups milk', 1.12]
      ].forEach(function(row) {
        var normalized = normalize(row[0])[0];
        expect(normalized.amount, row[0]).toBe(row[1]);
        expect(normalized.uncertain, row[0]).toBeUndefined();
      });
    });

    it('should keep a range that starts at a decimal', function() {
      [
        ['0.33 to 1 cups milk', range(0.33, 1)], ['0.33-1 cups milk', range(0.33, 1)],
        ['2.12 to 5 cups milk', range(2.12, 5)], ['1.125 to 2 cups milk', range(1.125, 2)],
        ['1.25 to 2 cups milk', range(1.25, 2)], ['1.25-2 cups milk', range(1.25, 2)],
        ['1.75 to 3 cups milk', range(1.75, 3)], ['1.5-2 cups milk', range(1.5, 2)],
        ['0.5 to 1 cup milk', range(0.5, 1)], ['1.33 to 1.66 cups milk', range(1.33, 1.66)]
      ].forEach(function(row) {
        var normalized = normalize(row[0])[0];
        expect(normalized.amount, row[0]).toStrictEqual(row[1]);
        expect(normalized.uncertain, row[0]).toBeUndefined();
      });
    });

    // The parsers split these at `and` or `or`.
    [
      ['one and a half cups milk', { quantity: 'one and a half', description: 'cups milk' },
        { amount: 1.5, unit: 'cup', text: 'one and a half cups' }],
      ['1 and a half cups milk', { quantity: '1 and a half', description: 'cups milk' },
        { amount: 1.5, unit: 'cup', text: '1 and a half cups' }],
      ['two and 1/2 cups milk, warm',
        { quantity: 'two and 1/2', measurement: 'cups', description: 'milk', direction: 'warm' },
        { amount: 2.5, unit: 'cup', text: 'two and 1/2 cups' }]
    ].forEach(function(row) {
      it('should join the parts of ' + JSON.stringify(row[0]), function() {
        var normalized = Object.assign({ kind: units.kindOf(row[2].unit) }, row[2]),
            expected = [Object.assign({}, row[1], { normalized: normalized })],
            actual = quantity.normalizeIngredient(recipeParser.parseIngredient(site, row[0]));

        expect(actual).toStrictEqual(expected);
        expect(quantity.normalizeIngredient(actual)).toStrictEqual(expected);
      });
    });

    it('should join the parts of a list that is split already', function() {
      var expected = [{
        quantity: '1 and 1/2', measurement: 'cups', description: 'milk',
        normalized: { amount: 1.5, unit: 'cup', kind: 'volume', text: '1 and 1/2 cups' }
      }];

      expect(quantity.normalizeIngredient([
        { quantity: '1' }, { quantity: '1/2', measurement: 'cups', description: 'milk' }
      ])).toStrictEqual(expected);
      expect(quantity.normalizeIngredient(expected)).toStrictEqual(expected);
      expect(quantity.normalizeIngredient([
        { quantity: '2', description: 'lb beef or 1' }, { quantity: '1/2', description: 'lb pork' }
      ])[1].normalized).toStrictEqual({ note: '1/2', uncertain: true, text: '1/2' });
    });

    it('should join only the parts of one amount', function() {
      var cream = { amount: 1.5, unit: 'cup', kind: 'volume', text: '1 1/2 cups' },
          milk = { amount: 1, unit: 'cup', kind: 'volume', text: '1 cup' },
          uncertain = function(text) { return { note: text, uncertain: true, text: text }; };

      expect(normalize('1 cup milk and 1 and 1/2 cups cream')).toStrictEqual([milk, cream]);
      expect(normalize('1 or 2 cups milk'))
        .toStrictEqual([{ amount: range(1, 2), unit: 'cup', kind: 'volume', text: '1 or 2 cups' }]);
      expect(normalize('1 and 2 cups milk')).toStrictEqual([uncertain('1 and 2'), uncertain('1 and 2')]);
      expect(normalize('1 or 1/2 cup milk')).toStrictEqual([uncertain('1 or 1/2'), uncertain('1 or 1/2')]);
      expect(normalize('2 lb beef or 1 and 1/2 lb pork')[1])
        .toStrictEqual({ amount: 1.5, unit: 'lb', kind: 'mass', text: '1 1/2 lb' });
    });

    // The parsers split these into an amount alone, and one with the name.
    it('should add up the parts of a compound amount', function() {
      var normalized = { amount: 1.25, unit: 'lb', kind: 'mass', text: '1 pound and 4 ounces' },
          joined = quantity.normalizeIngredient(recipeParser.parseIngredient(site, '1 pound and 4 ounces beef'));

      expect(joined).toStrictEqual([
        { quantity: '1', measurement: 'pound', description: 'and 4 ounces beef', normalized: normalized }
      ]);
      expect(quantity.normalizeIngredient(joined)).toStrictEqual(joined);
      [
        ['1 cup and 2 tablespoons milk', 1.125, 'cup'], ['1 lb and 4 oz beef', 1.25, 'lb'],
        ['one pound and four ounces beef', 1.25, 'lb'], ['1 cup (packed) and 2 tablespoons sugar', 1.125, 'cup']
      ].forEach(function(row) {
        var actual = normalize(row[0]);

        expect(actual).toHaveLength(1);
        expect([actual[0].amount, actual[0].unit]).toStrictEqual(row.slice(1));
      });
    });

    it('should be uncertain about all parts that do not add up', function() {
      [
        ['1 pound and 450 grams beef', '1 pound and 450 grams'], ['1 dozen and 2 eggs', '1 dozen and 2'],
        ['1 stick and 2 tablespoons butter', '1 stick and 2 tablespoons'],
        ['1 to 2 cups and 1 tablespoon milk', '1 to 2 cups and 1 tablespoon'],
        ['1 cup and a half milk', '1 cup and a half'], ['a cup and a half of milk', 'a cup and a half']
      ].forEach(function(row) {
        var unclear = { note: row[1], uncertain: true, text: row[1] };
        expect(normalize(row[0])).toStrictEqual([unclear, unclear]);
      });
      expect(normalize('1 cup and 2 tablespoons and 1 teaspoon milk').map(function(item) { return item.uncertain; }))
        .toStrictEqual([true, true, true]);
      expect(normalize('1 cup 2 tbsp 1 tsp milk')[0].uncertain).toBe(true);
    });

    it('should not join two ingredients', function() {
      var amounts = function(line) { return normalize(line).map(function(item) { return item.amount; }); };

      expect(amounts('2 cloves and 1 stick cinnamon')).toStrictEqual([2, 1]);
      expect(amounts('2 fillets and 3 lemons')).toStrictEqual([2, 3]);
      expect(amounts('1 cup milk and 2 tablespoons sugar')).toStrictEqual([1, 2]);
      expect(amounts('1 cup or 240 ml milk')).toStrictEqual([1, 240]);
    });

    it('should not copy an amount to an ingredient with its own', function() {
      expect(normalize('1 cup sugar and a pinch of salt')[1])
        .toStrictEqual({ amount: 1, unit: 'pinch', kind: 'count', text: 'a pinch' });
    });

    it('should not count an ingredient that lost its unit', function() {
      var beef = { amount: 2, unit: 'lb', kind: 'mass', text: '2 lb' },
          unclear = { note: '2', uncertain: true, text: '2' };

      expect(normalize('2 lb beef and pork')).toStrictEqual([beef, unclear]);
      expect(normalize('2 lb beef or pork')).toStrictEqual([beef, unclear]);
    });
  });
});

describe('golden file of the normalization', function() {
  it('should match normalized-ingredients.json', function() {
    var capture = require('./golden/capture-normalized');

    expect(capture.inputs.length).toBeGreaterThanOrEqual(60);
    expect(capture.capture()).toStrictEqual(require('./golden/normalized-ingredients.json'));
  });
});

describe('normalization of the corpus', function() {
  var flatten = function(parsed) {
    if (Array.isArray(parsed)) { return parsed.flatMap(flatten); }
    return parsed.isDivider ? parsed.ingredients.flatMap(flatten) : [parsed];
  };

  // The percentage of the ingredients that get a numeric amount.
  var percentWithAmount = function(site, lines) {
    var parser = recipeParser.getParser(site),
        ingredients = lines.flatMap(function(line) {
          return flatten(quantity.normalizeIngredient(parser.parseIngredient(line)));
        }),
        withAmount = ingredients.filter(function(ingredient) {
          return ingredient.normalized && ingredient.normalized.amount !== undefined;
        });

    return 100 * withAmount.length / ingredients.length;
  };

  var linesOf = function(name) { return require('./data/' + name).flatMap(Object.keys); };

  // Measured: 129 of 136, 94.85%. The rest has no quantity, such as `Table salt`.
  it("should find the amounts of the Cook's Illustrated lines", function() {
    expect(percentWithAmount('ci', linesOf('cooks-illustrated'))).toBeGreaterThanOrEqual(94.8);
  });

  // Measured: 164 of 180, 91.11%. The rest has no quantity.
  it('should find the amounts of the Serious Eats lines', function() {
    expect(percentWithAmount('se', linesOf('serious-eats'))).toBeGreaterThanOrEqual(91.1);
  });

  // Measured: 11 of 6670, 0.16%. This is a list of names, such as `kosher salt`, so
  // there is hardly an amount to find. The test shows that no name throws. `2% milk`
  // must not count as 2.
  it('should normalize the Good Eats names', function() {
    var names = Object.values(require('../src/data/good-eats')).flatMap(function(episode) {
      return episode.ingredients;
    });

    expect(names.length).toBe(6474);
    expect(percentWithAmount('se', names)).toBeCloseTo(0.165, 2);
  });
});

describe('README example', function() {
  it('should print what its comments say', function() {
    var readme = fs.readFileSync(path.join(import.meta.dirname, '..', 'README.md'), 'utf8'),
        section = readme.split('## Normalize amounts')[1],
        code = /```ts\n([^]*?)```/.exec(section)[1],
        expected = code.match(/^\/\/ (?!The ).*/gm).map(function(line) { return line.slice(3); }),
        script = code.replace(/^import (\{[^}]*\}) from 'recipe-parser';/, 'const $1 = api;'),
        printed = [];

    new Function('api', 'console', script)(recipeParser, {
      log: function(value) { printed.push(util.inspect(value, { breakLength: Infinity })); }
    });
    expect(printed).toStrictEqual(expected);
  });
});
