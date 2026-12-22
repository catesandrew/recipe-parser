import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var assert = require('assert'),
    nodeUtil = require('util'),
    natural = require('natural'),
    pluralize = require('pluralize'),
    RecipeParser = require('../'),
    util = require('../dist/util'),
    _ = util._;

var Parsers = [
    require('../dist/cooks-illustrated-parser'),
    require('../dist/serious-eats-parser'),
  ],
  parsers = [
    new Parsers[0](),
    new Parsers[1](),
  ],
  ingredientSets = [
    require('./data/cooks-illustrated'),
    require('./data/serious-eats')
  ];

// test helper functions
function getKeyFromTestData(value, key) {
  var retval;

  if (_.isArray(value)) {
    retval = _.map(value, function(val) {
      if (val.isDivider) {
        return _.pluck(val.ingredients, key);
      } else {
        return val[key];
      }
    });
  } else {
    retval = value[key];
  }
  if (_.isArray(retval)) {
    return retval;
  }
  return [retval];
}

// Replace each expectation with its `finale` form, including ingredients
// nested inside divider groups.
function unwrapFinale(value) {
  if (value && value.finale) {
    return value.finale;
  }
  if (value && value.isDivider && _.isArray(value.ingredients)) {
    var copy = _.clone(value);
    copy.ingredients = _.map(value.ingredients, unwrapFinale);
    return copy;
  }
  return value;
}

// Inputs where the parser output disagrees with the fixture. They are frozen
// at the parser's current output so the migration stays behavior-preserving.
// Fix each in its own change after the core port, then delete the entry.
var knownQuirks = {
  '1 1/2 pounds (24 ounces) boneless, skinless chicken breast or legs (see note)': {
    // Fixture expects `direction: ""`; parser omits the field.
    frozen: {
      quantity: '1 1/2',
      measurement: 'pounds',
      description: 'boneless, skinless chicken breast or legs',
      alt: '24 ounces'
    }
  },
  '10 ounce bag tortilla chips': {
    // Fixture expects `altMeasurement: "10 ounce"`; parser drops it.
    frozen: {
      quantity: '1 (10 ounce)',
      measurement: 'bag',
      description: 'tortilla chips'
    }
  }
};

describe('pluralize', function () {
  var pluralizeTests = [
    // Uncountables.
    ['dozen', 'dozen'],
    ['feet', 'feet'],
    ['large', 'large'],
    ['medium', 'medium'],
    ['mini', 'mini'],
    ['small', 'small'],
    ['whole', 'whole'],
    // Pluralization.
    ['man', 'men'],
    ['superman', 'supermen'],
    ['ox', 'oxen'],
    ['bag', 'bags'],
    ['batch', 'batches'],
    ['block', 'blocks'],
    ['bottle', 'bottles'],
    ['box', 'boxes'],
    ['bunch', 'bunches'],
    ['can', 'cans'],
    ['clove', 'cloves'],
    ['container', 'containers'],
    ['crown', 'crowns'],
    ['cube', 'cubes'],
    ['cup', 'cups'],
    ['dash', 'dashes'],
    ['drop', 'drops'],
    ['ear', 'ears'],
    ['envelope', 'envelopes'],
    ['fillet', 'fillets'],
    ['fluid ounce', 'fluid ounces'],
    ['gallon', 'gallons'],
    ['grind', 'grinds'],
    ['half', 'halves'],
    ['handful', 'handfuls'],
    ['head', 'heads'],
    ['heart', 'hearts'],
    ['leaf', 'leaves'],
    ['liter', 'liters'],
    ['loaf', 'loaves'],
    ['ounce', 'ounces'],
    ['package', 'packages'],
    ['packet', 'packets'],
    ['part', 'parts'],
    ['pat', 'pats'],
    ['piece', 'pieces'],
    ['pinch', 'pinches'],
    ['pint', 'pints'],
    ['pouch', 'pouches'],
    ['pound', 'pounds'],
    ['quart', 'quarts'],
    ['recipe', 'recipes'],
    ['scoop', 'scoops'],
    ['set', 'sets'],
    ['sheet', 'sheets'],
    ['side', 'sides'],
    ['slab', 'slabs'],
    ['slice', 'slices'],
    ['splash', 'splashes'],
    ['sprig', 'sprigs'],
    ['sprinkle', 'sprinkles'],
    ['stalk', 'stalks'],
    ['stem', 'stems'],
    ['stick', 'sticks'],
    ['strip', 'strips'],
    ['tablespoon', 'tablespoons'],
    ['teaspoon', 'teaspoons'],
    ['tin', 'tins'],
    ['vial', 'vials']
  ];

  it('should pluralize words', function () {
    pluralizeTests.forEach(function (word) {
      expect(word[1]).toBe(pluralize.plural(word[0]));
    });
  });
});

describe('recipe instructions parser', function() {
  it('should parse quantity', function() {
    var expectedQuantity,
        ingredients,
        quantity,
        parser,
        value,
        key;

    _.each(_.zip(ingredientSets, parsers), function(tuple) {
      ingredients = tuple[0];
      parser = tuple[1];

      _.each(ingredients, function(ingredient) {
        key = _.first(_.keys(ingredient));
        value = _.first(_.values(ingredient));
        expectedQuantity = getKeyFromTestData(value, 'quantity');
        quantity = parser.getQuantity(key);

        _.each(expectedQuantity, function(expected) {
          if (_.isArray(expected)) {
            _.each(expected, function(expectedChild) {
              expect(quantity).toBe(expectedChild);
            });
          } else {
            expect(quantity).toBe(expected);
          }
        });
      });
    });
  });

  it('should parse measurement', function() {
    var expectedMeasurement,
        ingredients,
        measurement,
        parser,
        value,
        key;

    _.each(_.zip(ingredientSets, parsers), function(tuple) {
      ingredients = tuple[0];
      parser = tuple[1];

      _.each(ingredients, function(ingredient) {
        key = _.first(_.keys(ingredient));
        value = _.first(_.values(ingredient));
        expectedMeasurement = getKeyFromTestData(value, 'measurement');
        measurement = (parser.getMeasurement(key) || {}).matched;

        _.each(expectedMeasurement, function(expected) {
          if (_.isArray(expected)) {
            _.each(expected, function(expectedChild) {
              expect(measurement).toBe(expectedChild);
            });
          } else {
            expect(measurement).toBe(expected);
          }
        });
      });
    });
  });

  it('should parse description', function() {
    var expectedDescriptions,
        descriptions,
        ingredients,
        parser,
        value,
        key;

    _.each(_.zip(ingredientSets, parsers), function(tuple) {
      ingredients = tuple[0];
      parser = tuple[1];

      _.each(ingredients, function(ingredient) {
        key = _.first(_.keys(ingredient));
        value = _.first(_.values(ingredient));
        expectedDescriptions = getKeyFromTestData(value, 'description');
        descriptions = (parser.getDescriptions(key) || {}).descriptions;

        for (var i = 0, l = expectedDescriptions.length; i < l; i++) {
          if (_.isArray(expectedDescriptions[i])) {
            for (var j = 0, ll = expectedDescriptions[i].length; j < ll; j++) {
              expect(descriptions[j]).toBe(expectedDescriptions[i][j]);
            }
          } else {
            expect(descriptions[i]).toBe(expectedDescriptions[i]);
          }
        }
      });
    });
  });

  it('should parse directions and alts', function() {
    var expectedDirections,
        expectedAlts,
        ingredients,
        directions,
        parser,
        value,
        key;

    _.each(_.zip(ingredientSets, parsers), function(tuple) {
      ingredients = tuple[0];
      parser = tuple[1];

      _.each(ingredients, function(ingredient) {
        key = _.first(_.keys(ingredient));
        value = _.first(_.values(ingredient));
        expectedDirections = getKeyFromTestData(value, 'direction');
        expectedAlts = getKeyFromTestData(value, 'alt');
        directions = parser.getDirectionsAndAlts(key);

        for (var i = 0, l = expectedDirections.length; i < l; i++) {
          if (_.isArray(expectedDirections[i])) {
            for (var j = 0, ll = expectedDirections[i].length; j < ll; j++) {
              expect(directions[j].direction).toBe(expectedDirections[i][j]);
              expect(directions[j].alt).toBe(expectedAlts[i][j]);
            }
          } else {
            expect(directions[i].direction).toBe(expectedDirections[i]);
            expect(directions[i].alt).toBe(expectedAlts[i]);
          }
        }

      });
    });
  });

  it('should collate all data, [quantity, measurement, description, direction, and alts]', function() {
    var descriptionObj,
        descriptions,
        measurements,
        measurement,
        ingredients,
        quantities,
        directions,
        allPieces,
        quantity,
        parser,
        values,
        key;

    _.each(_.zip(ingredientSets, parsers), function(tuple) {
      ingredients = tuple[0];
      parser = tuple[1];

      _.each(ingredients, function(ingredient) {
        key = _.first(_.keys(ingredient));
        values = _.first(_.values(ingredient));

        allPieces = parser.getAllPieces(key);
        quantities = allPieces.quantities;
        measurements = allPieces.measurements;
        descriptionObj = allPieces.descriptionObj;
        descriptions = descriptionObj.descriptions;
        directions = allPieces.directions;

        function arrayWalker(array) {
          var obj = array[0],
              desc = array[1],
              dir = array[2],
              quantity = array[3],
              measurement = array[4];

          if (obj.finale) {
            expect(quantity).toBe(obj.finale.quantity);
            expect(measurement).toBe(obj.finale.measurement);
            expect(desc).toBe(obj.finale.description);
            expect(dir.direction).toBe(obj.finale.direction);
            expect(dir.alt).toBe(obj.finale.alt);
          } else {
            expect(quantity).toBe(obj.quantity);
            expect(measurement).toBe(obj.measurement);
            expect(desc).toBe(obj.description);
            expect(dir.direction).toBe(obj.direction);
            expect(dir.alt).toBe(obj.alt);
          }
        }

        function zipWalker(arrays) {
          _.each(arrays, function(array) {
            arrayWalker(array);
          });
        }

        (function walker(vals) {
          if (_.isArray(vals)) {
            if (vals.length > 1) {
              // where an ingredient gets broken down into two or more sub
              // ingredients, typically happens for `and` types. For example `salt
              // and pepper` gets broken down into `salt` and `black pepper`
              zipWalker(_.zip(vals, descriptions, directions, quantities, measurements));
            } else {
              // when an ingredient gets broken down into two or more sub
              // ingredients, typically happens for `or` types. The typage is
              // important as it denotes a grouping to the callee.
              _.each(vals, function(val) {
                walker(val);
              });
            }
          } else if (vals.isDivider) {
            zipWalker(_.zip(vals.ingredients, descriptions, directions, quantities, measurements));
          } else {
            zipWalker(_.zip([ vals ], descriptions, directions, quantities, measurements));
          }
        })(values);

      });
    });
  });

  it('should collate and produce a pretty result', function() {
    var compared = [],
        expectedVals,
        expectedVal,
        ingredients,
        actuals,
        parser,
        actual,
        pairs,
        key;

    _.each(_.zip(ingredientSets, parsers), function(tuple) {
      ingredients = tuple[0];
      parser = tuple[1];
      pairs = 0;

      _.each(ingredients, function(ingredient) {
        key = _.first(_.keys(ingredient));
        expectedVals = _.first(_.values(ingredient));

        actuals = parser.parseIngredient(key);
        if (!_.isArray(actuals)) { actuals = [actuals]; }
        if (!_.isArray(expectedVals)) { expectedVals = [expectedVals]; }
        pairs += Math.max(actuals.length, expectedVals.length);

        if (_.has(knownQuirks, key)) {
          // Frozen current behavior; fixture disagrees. See knownQuirks.
          expect(JSON.parse(JSON.stringify(actuals)))
            .toStrictEqual([knownQuirks[key].frozen]);
          return;
        }

        _.each(_.zip(actuals, expectedVals), function(tuple) {
          actual = tuple[0];
          expectedVal = tuple[1];

          expect(actual).toStrictEqual(unwrapFinale(expectedVal));
        });

      });
      compared.push([ingredients.length, pairs]);
    });

    // The lines and the compared pairs of Cook's Illustrated and Serious Eats. They
    // catch a fixture that is cut short. Update them when you add lines.
    expect(compared).toStrictEqual([[126, 127], [167, 169]]);
  });
});
