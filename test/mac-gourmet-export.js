/*global require, describe, it */
var fs = require('fs'),
    expect = require('chai').expect,
    capture = require('./golden/capture'),
    util = require('../lib/util');

describe('mac gourmet exporter golden', function() {
  it('should cover both recipes', function() {
    expect(Object.keys(capture.recipes)).to.deep.equal(['full', 'minimal']);
  });

  // Suspected bug frozen in the minimal plist: missing values are written as the
  // bare text `undefined`, which is not a valid plist.
  Object.keys(capture.recipes).forEach(function(name) {
    it('should export the ' + name + ' recipe object', function() {
      expect(capture.normalize(capture.exportObject(name)))
        .to.deep.equal(capture.readJson('mac-gourmet-' + name + '.json'));
    });

    it('should save the ' + name + ' recipe as a plist on the desktop', function() {
      var writes = capture.captureSavedPlist(name);

      expect(writes).to.have.length(1);
      expect(writes[0].file).to.equal('/nonexistent-home/Desktop/recipe.mgourmet4');
      expect(writes[0].data).to.equal(capture.read('mac-gourmet-' + name + '.plist'));
    });
  });

  // Suspected bug frozen here: a failed write also reports success.
  it('should call back twice when the write fails', function() {
    var writeFile = fs.writeFile,
        failure = new Error('disk full'),
        calls = [];

    fs.writeFile = function(file, data, callback) { callback(failure); };
    try {
      util.writePlist(function(err, message) {
        calls.push([err, message]);
      }, [], 'out.plist');
    } finally {
      fs.writeFile = writeFile;
    }

    expect(calls).to.have.length(2);
    expect(calls[0][0]).to.equal(failure);
    expect(calls[1]).to.deep.equal([null, 'successfully saved file to out.plist']);
  });
});
