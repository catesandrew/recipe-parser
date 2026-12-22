import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var capture = require('./golden/capture'),
    RecipeParser = require('../');

var STRIP = 'description:strip-parentheses',
    AND = 'description:split-on-and',
    OR = 'description:split-on-or',
    ADJUST = 'adjust:qty-desc-direc';

describe('parser hooks golden', function() {
  var golden = capture.readJson('hooks.json'),
      index = 0;

  it('should cover every parser, input and hook', function() {
    var events = {};

    golden.forEach(function(entry) {
      entry.trace.forEach(function(call) {
        events[entry.parser + ' ' + call.event] = true;
      });
    });
    expect(golden).toHaveLength(capture.hookParsers.length * capture.hookInputs.length);
    expect(Object.keys(events)).toHaveLength(capture.hookParsers.length * 4);
  });

  // Event order, arguments and return values. The adjust call of 'fn' has no
  // `returned` because its method throws; see food-network.js.
  capture.hookParsers.forEach(function(parserName) {
    capture.hookInputs.forEach(function(input) {
      var expected = golden[index++];

      it('should match ' + parserName + ' trace for "' + input + '"', function() {
        expect(capture.captureHooks(parserName, input)).toStrictEqual(expected);
      });
    });
  });
});

// Replace one hook and check that the base parser uses what it returns.
capture.hookParsers.forEach(function(parserName) {
  describe('hook return values, ' + parserName, function() {
    // Override the template method of a hook. An error keeps the method from
    // returning a value.
    function override(parser, event, handler) {
      parser[capture.hookMethods[event]] = function() {
        var result;
        handler.apply(parser, Array.from(arguments).concat(function(err, retval) {
          if (!err) { result = retval; }
        }));
        return result;
      };
    }

    function parserWith(event, handler) {
      var parser = new RecipeParser().getParser(parserName);
      override(parser, event, handler);
      return parser;
    }

    it('should use parentheses and description from strip-parentheses', function() {
      var result = parserWith(STRIP, function(parentheses, description, callback) {
        callback(null, { parentheses: 'P', description: 'D' });
      }).getDescriptions('1 cup walnuts (toasted)');

      expect(result.parentheses).toBe('P');
      expect(result.descriptions).toStrictEqual(['D']);
    });

    it('should ignore the strip-parentheses value on error', function() {
      var result = parserWith(STRIP, function(parentheses, description, callback) {
        callback(new Error('no'), { parentheses: 'P', description: 'D' });
      }).getDescriptions('1 cup walnuts (toasted)');

      expect(result.parentheses).toBe('toasted');
      expect(result.descriptions).toStrictEqual(['walnuts (toasted)']);
    });

    it('should use descriptions from split-on-and and then skip split-on-or', function() {
      var orCalls = 0,
          parser = parserWith(AND, function(descriptions, callback) {
            callback(null, { descriptions: ['A', 'B'] });
          });
      override(parser, OR, function() { orCalls++; });

      var result = parser.getDescriptions('1 cup walnuts');
      expect(result.descriptions).toStrictEqual(['A', 'B']);
      expect(result.isOrSplit).toBe(false);
      expect(orCalls).toBe(0);
    });

    it('should throw when split-on-and reports an error', function() {
      var parser = parserWith(AND, function(descriptions, callback) {
        callback(new Error('no'));
      });

      expect(function() { parser.getDescriptions('1 cup walnuts'); }).toThrow(TypeError);
    });

    it('should use descriptions but not parentheses from the first split-on-or', function() {
      var result = parserWith(OR, function(descriptions, parentheses, callback) {
        callback(null, { parentheses: 'P', descriptions: ['A', 'B'] });
      }).getDescriptions('1 cup walnuts');

      expect(result.descriptions).toStrictEqual(['A', 'B']);
      expect(result.parentheses).toBe(undefined);
      expect(result.isOrSplit).toBe(true);
    });

    it('should use both values from the split-on-or call for parentheses', function() {
      var calls = [],
          result = parserWith(OR, function(descriptions, parentheses, callback) {
            calls.push(parentheses);
            callback(null, parentheses === null ?
              { descriptions: ['A'] } :
              { parentheses: 'P', descriptions: ['X', 'Y', 'Z'] });
          }).getDescriptions('1 cup walnuts (or pecans)');

      expect(calls).toStrictEqual([null, 'or pecans']);
      expect(result.descriptions).toStrictEqual(['X', 'Y', 'Z']);
      expect(result.parentheses).toBe('P');
      expect(result.isOrSplit).toBe(true);
    });

    it('should use quantities, descriptions and directions from adjust', function() {
      var result = parserWith(ADJUST, function(args, callback) {
        args.measurementObjs[0].matched = 'M';
        callback(null, {
          quantities: ['Q'],
          descriptions: ['D'],
          directions: [{ direction: 'R', alt: 'L' }]
        });
      }).parseIngredient('1 cup walnuts');

      // `measurement` is passed back by mutating the argument, not by return.
      expect(result).toStrictEqual({
        quantity: 'Q', measurement: 'M', description: 'D', direction: 'R', alt: 'L'
      });
    });

    it('should keep the parsed pieces when adjust reports an error', function() {
      var result = parserWith(ADJUST, function(args, callback) {
        callback(new Error('no'));
      }).parseIngredient('1 cup walnuts');

      expect(result).toStrictEqual({ quantity: '1', measurement: 'cup', description: 'walnuts' });
    });
  });
});
