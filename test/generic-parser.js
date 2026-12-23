import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var GenericParser = require('../dist/sites/jsonld/parser'),
    MAX_INGREDIENT_LENGTH = require('../dist/sites/jsonld/limits').MAX_INGREDIENT_LENGTH;

var parse = function(line) {
  return new GenericParser().parseIngredient(line);
};

var alternatives = function(fields, first, second) {
  return {
    description: 'Or',
    isDivider: true,
    ingredients: [Object.assign({ description: first }, fields), Object.assign({ description: second }, fields)]
  };
};

describe('generic ingredient parser', function() {
  [
    // The other parsers read the `to` of `tomato` as a range.
    ['1 tomato, diced', { quantity: '1', description: 'tomato', direction: 'diced' }],
    ['2 to 3 tomatoes', { quantity: '2 to 3', description: 'tomatoes' }],
    ['1½ cups flour', { quantity: '1 1/2', measurement: 'cups', description: 'flour' }],
    ['200g sugar', { quantity: '200', measurement: 'g', description: 'sugar' }],
    ['0.33333334 cup milk', { quantity: '0.33333334', measurement: 'cup', description: 'milk' }],
    ['2.125 cups milk', { quantity: '2.125', measurement: 'cups', description: 'milk' }],
    ['16/3 tablespoons milk', { quantity: '16/3', measurement: 'tablespoons', description: 'milk' }],
    ['1 tbsp. olive oil', { quantity: '1', measurement: 'tbsp', description: 'olive oil' }],
    ['3 (10-ounce) bags spinach, washed',
      { quantity: '3 (10-ounce)', measurement: 'bags', description: 'spinach', direction: 'washed' }],
    ['1 cup (240 ml) whole milk',
      { quantity: '1', measurement: 'cup', description: 'whole milk', alt: '240 ml' }],
    // Throws a TypeError with the other parsers.
    ['1 cup sugar (organic)',
      { quantity: '1', measurement: 'cup', description: 'sugar', direction: 'organic' }],
    ['zest and juice of 1 lemon', { description: 'zest and juice of 1 lemon' }],
    ['1 pound peeled and deveined shrimp',
      { quantity: '1', measurement: 'pound', description: 'peeled and deveined shrimp' }],
    ['salt and pepper', [{ description: 'salt' }, { description: 'pepper' }]],
    ['1 tablespoon zest and 2 tablespoons juice', [
      { quantity: '1', measurement: 'tablespoon', description: 'zest' },
      { quantity: '2', measurement: 'tablespoons', description: 'juice' }
    ]],
    ['butter or margarine', {
      description: 'Or',
      isDivider: true,
      ingredients: [{ description: 'butter' }, { description: 'margarine' }]
    }],
    // WP Recipe Maker puts its notes in a second pair of parentheses, or starts them with a comma.
    ['1 cup nuts ((such as almonds))',
      { quantity: '1', measurement: 'cup', description: 'nuts', direction: 'such as almonds' }],
    ['1 cup nuts (, toasted)',
      { quantity: '1', measurement: 'cup', description: 'nuts', direction: 'toasted' }],
    ['9 oz. box shells (dry, (20 pieces) $1.11)',
      { quantity: '9', measurement: 'oz box', description: 'shells', direction: 'dry, 20 pieces $1.11' }],
    ['3 turkey thighs (, 90 - 120g / 3 - 4 oz each (Note 7))',
      { quantity: '3', description: 'turkey thighs', alt: '90 - 120 g / 3 - 4 oz each Note 7' }],
    ['2 cups flour (a (b)', { quantity: '2', measurement: 'cups', description: 'flour', direction: 'a (b' }],
    ['1 tsp each salt and pepper', [
      { quantity: '1', measurement: 'tsp', description: 'salt', direction: 'each' },
      { quantity: '1', measurement: 'tsp', description: 'pepper' }
    ]],
    ['1/2 cup each of flour and sugar', [
      { quantity: '1/2', measurement: 'cup', description: 'flour', direction: 'each' },
      { quantity: '1/2', measurement: 'cup', description: 'sugar' }
    ]],
    ['1 tsp each cumin and coriander', [
      { quantity: '1', measurement: 'tsp', description: 'cumin', direction: 'each' },
      { quantity: '1', measurement: 'tsp', description: 'coriander' }
    ]],
    // They can share a word.
    ['1/2 cup each of lemon and lime juice',
      { quantity: '1/2', measurement: 'cup', description: 'of lemon and lime juice', direction: 'each' }],
    ['1/2 cup each red and green grapes',
      { quantity: '1/2', measurement: 'cup', description: 'red and green grapes', direction: 'each' }],
    ['1 cup each half and half', { quantity: '1', measurement: 'cup', description: 'half and half', direction: 'each' }],
    ['1 cup each peeled and diced', { quantity: '1', measurement: 'cup', description: 'peeled and diced', direction: 'each' }],
    ['light or dark brown sugar', alternatives({}, 'light brown sugar', 'dark brown sugar')],
    ['1 cup packed light or dark brown sugar, sifted', alternatives(
      { quantity: '1', measurement: 'cup', direction: 'sifted' }, 'packed light brown sugar', 'dark brown sugar')],
    ['2 cups red or white wine', alternatives({ quantity: '2', measurement: 'cups' }, 'red wine', 'white wine')],
    // These share no food, or it is not clear.
    ['orange or yellow squash', alternatives({}, 'orange', 'yellow squash')],
    ['light or brown sugar', alternatives({}, 'light', 'brown sugar')],
    ['light cream or dark rum', alternatives({}, 'light cream', 'dark rum')],
    ['dark or light', alternatives({}, 'dark', 'light')],
    ['7 drops of red food coloring', { quantity: '7', measurement: 'drops', description: 'red food coloring' }],
    ['Large handful of basil', { measurement: 'Large handful', description: 'basil' }],
    ['cream of tartar', { description: 'cream of tartar' }],
    ['basil and/or mint', {
      description: 'Or',
      isDivider: true,
      ingredients: [{ description: 'basil' }, { description: 'mint' }]
    }],
    ['3 x 250g tins plum tomatoes, drained',
      { quantity: '3 (250 g)', measurement: 'tins', description: 'plum tomatoes', direction: 'drained' }],
    ['1 large (about 150g) onion',
      { quantity: '1', measurement: 'large', description: 'onion', alt: 'about 150 g' }],
    ['  1 cup\n sugar ', { quantity: '1', measurement: 'cup', description: 'sugar' }],
    ['2 cups', { quantity: '2', measurement: 'cups' }],
    ['-', { description: '-' }],
    ['or', { description: 'or' }],
    ['', {}]
  ].forEach(function(item) {
    it('should parse ' + JSON.stringify(item[0]), function() {
      expect(parse(item[0])).toStrictEqual(item[1]);
    });
  });

  it('should not expand replacement patterns inside parentheses', function() {
    // Each $` used to insert the text before it, so the line doubled each time.
    var line = 'a ' + '($`$`$`)'.repeat(60);

    expect(JSON.stringify(parse(line)).length).toBeLessThan(2 * line.length);
  });

  it('should not lose a line with many parentheses', function() {
    ['('.repeat(250) + ')'.repeat(250), '('.repeat(500), '(,'.repeat(250), '1 x '.repeat(125)].forEach(function(line) {
      expect(Object.keys(parse('1 cup nuts ' + line))).not.toHaveLength(0);
    });
  });

  it('should limit the length of a line', function() {
    expect(parse('a'.repeat(100000)).description).toHaveLength(MAX_INGREDIENT_LENGTH);
  });

  it('should not throw, or lose a line, on random text', function() {
    var words = ['1', '1/2', '½', '2.5', 'to', '-', 'or', 'and', '(', ')', '(or', '(organic)', ',', 'cup', 'oz',
          'salt', 'pepper', '$&', '$`', '__proto__', 'constructor', '-placeholder-', '\n', '\u0000', '😀'],
        seed = 7,
        random = function(max) {
          seed = (seed * 16807) % 2147483647;
          return seed % max;
        };

    for (var i = 0; i < 5000; i++) {
      var line = Array.from({ length: 1 + random(12) }, function() { return words[random(words.length)]; }).join(' '),
          parsed = parse(line);
      if (line.trim()) { expect(Object.keys(parsed), line).not.toHaveLength(0); }
    }
  });
});
