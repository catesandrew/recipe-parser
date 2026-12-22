import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var parseIngredient = require('../').parseIngredient;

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
});
