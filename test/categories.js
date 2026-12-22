/*global require, describe, it */
var expect = require('chai').expect,
    capture = require('./golden/capture');

describe('category classifier golden', function() {
  var golden = capture.readJson('categories.json');

  it('should cover every input', function() {
    expect(golden.length).to.be.at.least(20);
    expect(capture.classifierInputs).to.have.length(golden.length);
  });

  // Training has no random step, so results are stable without a seed.
  // Suspected bug frozen here: a category needs votes from two ingredients, so
  // any recipe with fewer than two usable ingredients gets no categories.
  golden.forEach(function(expected, i) {
    it('should match golden for [' + expected.input.join(', ') + ']', function() {
      expect(capture.captureCategories(capture.classifierInputs[i])).to.deep.equal(expected);
    });
  });

  it('should return the same result when called again', function() {
    var input = capture.classifierInputs[4],
        first = capture.captureCategories(input);

    expect(first.categories).to.not.have.length(0);
    expect(capture.captureCategories(input)).to.deep.equal(first);
  });
});
