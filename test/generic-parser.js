import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var GenericParser = require('../dist/sites/jsonld/parser'),
    MAX_INGREDIENT_LENGTH = require('../dist/sites/jsonld/limits').MAX_INGREDIENT_LENGTH;

var parse = function(line) {
  return new GenericParser().parseIngredient(line);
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
