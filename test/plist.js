import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var capture = require('./golden/capture'),
    plistCases = require('./golden/plist-cases'),
    plist = require('../dist/export/plist');

describe('plist serializer golden', function() {
  it('should write what the node-plist fork wrote', function() {
    // In an array, because the fork returned `undefined` for a missing root value.
    expect(plistCases.cases.map(function(value) { return plist.stringify([value]); }))
      .toStrictEqual(capture.readJson('plist-cases.json'));
  });
});
