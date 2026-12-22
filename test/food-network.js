import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var capture = require('./golden/capture');

describe('food network parser golden', function() {
  var golden = capture.readJson('food-network-ingredients.json');

  it('should cover every input', function() {
    expect(golden.length).toBeGreaterThanOrEqual(94);
    expect(capture.foodNetworkInputs).toHaveLength(golden.length);
  });

  golden.forEach(function(expected, i) {
    it('should match golden for "' + expected.input + '"', function() {
      expect(capture.captureFoodNetwork(capture.foodNetworkInputs[i])).toStrictEqual(expected);
    });
  });
});
