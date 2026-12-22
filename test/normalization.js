import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var createRandom = require('./golden/plist-cases').createRandom,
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

  // The approximate grams of a US cup.
  [
    ['water', 237], ['milk', 244], ['butter', 227], ['Olive Oil', 216], ['honey', 339],
    ['all-purpose flour', 125], ['sugar', 200], ['salt', 292], ['rice', 185], ['oats', 81]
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
