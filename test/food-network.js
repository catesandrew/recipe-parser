/*global require, describe, it */
var expect = require('chai').expect,
    capture = require('./golden/capture');

describe('food network parser golden', function() {
  var golden = capture.readJson('food-network-ingredients.json');

  it('should cover every input', function() {
    expect(golden.length).to.be.at.least(30);
    expect(capture.foodNetworkInputs).to.have.length(golden.length);
  });

  // Suspected bugs frozen here:
  // - parseIngredient throws a TypeError on every input, because the adjust hook
  //   reads `measurementObj` and the base parser now sends `measurementObjs`.
  // - '1 tomato ...' loses its first two letters ('mato'): quantityRe takes the
  //   'to' of 'tomato' for a range separator. This is in the base parser.
  golden.forEach(function(expected, i) {
    it('should match golden for "' + expected.input + '"', function() {
      expect(capture.captureFoodNetwork(capture.foodNetworkInputs[i])).to.deep.equal(expected);
    });
  });
});
