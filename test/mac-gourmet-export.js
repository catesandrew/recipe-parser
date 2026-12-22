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

  it('should reject when the write fails', async function() {
    var writeFile = fs.writeFile,
        failure = new Error('disk full'),
        saved;

    fs.writeFile = function(file, data, options, callback) { callback(failure); };
    try {
      saved = util.writePlist([], 'out.plist');
    } finally {
      fs.writeFile = writeFile;
    }

    await expect(saved).rejects.toBe(failure);
  });
});
