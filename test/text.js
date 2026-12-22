import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var util = require('../dist/util');

describe('substituteDegree', function() {
  [
    ['bake at 160 degrees F', 'bake at 160°F'],
    ['160 degree f, then rest', '160°F, then rest'],
    ['325 degrees for 5 minutes', '325°F for 5 minutes'],
    ['350 degrees F for 30 minutes', '350°F for 30 minutes'],
    ['350 degrees Fahrenheit', '350°F'],
    ['12345 degrees', '12345°F'],
    ['no temperature', 'no temperature']
  ].forEach(function(test) {
    it('should convert "' + test[0] + '"', function() {
      expect(util.substituteDegree(test[0])).toBe(test[1]);
    });
  });
});

describe('substituteFraction', function() {
  [
    ['1 1/2 cups', '1½ cups'],
    ['3/4 cup', '¾ cup'],
    ['12345 1/2', '12345½']
  ].forEach(function(test) {
    it('should convert "' + test[0] + '"', function() {
      expect(util.substituteFraction(test[0])).toBe(test[1]);
    });
  });
});

// The time limit only guards against a match from every digit, which takes minutes.
// The timeout is above it, so that a slow run fails with the time that it took.
describe('a text of 1,000,000 digits', { timeout: 60000 }, function() {
  var digits = '1'.repeat(1000000);

  ['substituteDegree', 'substituteFraction'].forEach(function(name) {
    it('should pass through ' + name + ' in less than 10 s of CPU time', function() {
      var start = process.cpuUsage(),
          result = util[name](digits),
          used = process.cpuUsage(start);

      expect(result).toBe(digits);
      expect((used.user + used.system) / 1000).toBeLessThan(10000);
    });
  });
});
