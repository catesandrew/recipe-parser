/*global require, describe, it */
var expect = require('chai').expect,
    capture = require('./golden/capture'),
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
    expect(golden).to.have.length(capture.hookParsers.length * capture.hookInputs.length);
    expect(Object.keys(events)).to.have.length(capture.hookParsers.length * 4);
  });

  // Event order, arguments and callback values. The adjust call of 'fn' has no
  // `returned` because its subscriber throws; see food-network.js.
  capture.hookParsers.forEach(function(parserName) {
    capture.hookInputs.forEach(function(input) {
      var expected = golden[index++];

      it('should match ' + parserName + ' trace for "' + input + '"', function() {
        expect(capture.captureHooks(parserName, input)).to.deep.equal(expected);
      });
    });
  });
});

// Replace one hook and check that the base parser uses what it returns.
capture.hookParsers.forEach(function(parserName) {
  describe('hook return values, ' + parserName, function() {
    function parserWith(event, handler) {
      var parser = new RecipeParser().getParser(parserName);
      parser.off(event);
      parser.on(event, handler);
      return parser;
    }

    it('should use parentheses and description from strip-parentheses', function() {
      var result = parserWith(STRIP, function(parentheses, description, callback) {
        callback(null, { parentheses: 'P', description: 'D' });
      }).getDescriptions('1 cup walnuts (toasted)');

      expect(result.parentheses).to.equal('P');
      expect(result.descriptions).to.deep.equal(['D']);
    });

    it('should ignore the strip-parentheses value on error', function() {
      var result = parserWith(STRIP, function(parentheses, description, callback) {
        callback(new Error('no'), { parentheses: 'P', description: 'D' });
      }).getDescriptions('1 cup walnuts (toasted)');

      expect(result.parentheses).to.equal('toasted');
      expect(result.descriptions).to.deep.equal(['walnuts (toasted)']);
    });

    it('should use descriptions from split-on-and and then skip split-on-or', function() {
      var orCalls = 0,
          parser = parserWith(AND, function(descriptions, callback) {
            callback(null, { descriptions: ['A', 'B'] });
          });
      parser.on(OR, function() { orCalls++; });

      var result = parser.getDescriptions('1 cup walnuts');
      expect(result.descriptions).to.deep.equal(['A', 'B']);
      expect(result.isOrSplit).to.equal(false);
      expect(orCalls).to.equal(0);
    });

    it('should throw when split-on-and reports an error', function() {
      var parser = parserWith(AND, function(descriptions, callback) {
        callback(new Error('no'));
      });

      expect(function() { parser.getDescriptions('1 cup walnuts'); }).to.throw(TypeError);
    });

    it('should use descriptions but not parentheses from the first split-on-or', function() {
      var result = parserWith(OR, function(descriptions, parentheses, callback) {
        callback(null, { parentheses: 'P', descriptions: ['A', 'B'] });
      }).getDescriptions('1 cup walnuts');

      expect(result.descriptions).to.deep.equal(['A', 'B']);
      expect(result.parentheses).to.equal(undefined);
      expect(result.isOrSplit).to.equal(true);
    });

    it('should use both values from the split-on-or call for parentheses', function() {
      var calls = [],
          result = parserWith(OR, function(descriptions, parentheses, callback) {
            calls.push(parentheses);
            callback(null, parentheses === null ?
              { descriptions: ['A'] } :
              { parentheses: 'P', descriptions: ['X', 'Y', 'Z'] });
          }).getDescriptions('1 cup walnuts (or pecans)');

      expect(calls).to.deep.equal([null, 'or pecans']);
      expect(result.descriptions).to.deep.equal(['X', 'Y', 'Z']);
      expect(result.parentheses).to.equal('P');
      expect(result.isOrSplit).to.equal(true);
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
      expect(result).to.deep.equal({
        quantity: 'Q', measurement: 'M', description: 'D', direction: 'R', alt: 'L'
      });
    });

    it('should keep the parsed pieces when adjust reports an error', function() {
      var result = parserWith(ADJUST, function(args, callback) {
        callback(new Error('no'));
      }).parseIngredient('1 cup walnuts');

      expect(result).to.deep.equal({ quantity: '1', measurement: 'cup', description: 'walnuts' });
    });
  });
});
