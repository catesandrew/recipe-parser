import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var capture = require('./golden/capture');

describe('category classifier golden', function() {
  var golden = capture.readJson('categories.json');

  it('should cover every input', function() {
    expect(golden.length).toBeGreaterThanOrEqual(20);
    expect(capture.classifierInputs).toHaveLength(golden.length);
  });

  // Training has no random step, so results are stable without a seed.
  // Suspected bug frozen here: a category needs votes from two ingredients, so
  // any recipe with fewer than two usable ingredients gets no categories.
  golden.forEach(function(expected, i) {
    it('should match golden for [' + expected.input.join(', ') + ']', function() {
      expect(capture.captureCategories(capture.classifierInputs[i])).toStrictEqual(expected);
    });
  });

  it('should return the same result when called again', function() {
    var input = capture.classifierInputs[4],
        first = capture.captureCategories(input);

    expect(first.categories).not.toHaveLength(0);
    expect(capture.captureCategories(input)).toStrictEqual(first);
  });
});
