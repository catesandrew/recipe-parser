import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var fs = require('fs'),
    capture = require('./golden/capture'),
    util = require('../dist/util');

describe('mac gourmet exporter golden', function() {
  it('should cover both recipes', function() {
    expect(Object.keys(capture.recipes)).toStrictEqual(['full', 'minimal']);
  });

  // Suspected bug frozen in the minimal plist: missing values are written as the
  // bare text `undefined`, which is not a valid plist.
  Object.keys(capture.recipes).forEach(function(name) {
    it('should export the ' + name + ' recipe object', function() {
      expect(capture.normalize(capture.exportObject(name)))
        .toStrictEqual(capture.readJson('mac-gourmet-' + name + '.json'));
    });

    it('should save the ' + name + ' recipe as a plist on the desktop', function() {
      var writes = capture.captureSavedPlist(name);

      expect(writes).toHaveLength(1);
      expect(writes[0].file).toBe('/nonexistent-home/Desktop/recipe.mgourmet4');
      expect(writes[0].data).toBe(capture.read('mac-gourmet-' + name + '.plist'));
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

    expect(calls).toHaveLength(2);
    expect(calls[0][0]).toBe(failure);
    expect(calls[1]).toStrictEqual([null, 'successfully saved file to out.plist']);
  });
});
