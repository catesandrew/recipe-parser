import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var capture = require('./golden/capture');

describe('food network parser golden', function() {
  var golden = capture.readJson('food-network-ingredients.json');

  it('should cover every input', function() {
    expect(golden.length).toBeGreaterThanOrEqual(30);
    expect(capture.foodNetworkInputs).toHaveLength(golden.length);
  });

  // Suspected bugs frozen here:
  // - parseIngredient throws a TypeError on every input, because the adjust hook
  //   reads `measurementObj` and the base parser now sends `measurementObjs`.
  // - '1 tomato ...' loses its first two letters ('mato'): quantityRe takes the
  //   'to' of 'tomato' for a range separator. This is in the base parser.
  golden.forEach(function(expected, i) {
    it('should match golden for "' + expected.input + '"', function() {
      expect(capture.captureFoodNetwork(capture.foodNetworkInputs[i])).toStrictEqual(expected);
    });
  });
});
