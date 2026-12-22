import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var capture = require('./golden/capture'),
    plistCases = require('./golden/plist-cases'),
    plist = require('../dist/export/plist');

// The serializer rejects these on purpose. The fork wrote invalid output for them.
var isRejected = function(value) {
  if (Object.prototype.toString.call(value) === '[object Number]') { return !Number.isFinite(Number(value)); }
  if (value instanceof Date) { return Number.isNaN(value.getTime()); }
  if (ArrayBuffer.isView(value)) { return true; }
  if (!value || typeof value !== 'object') { return false; }
  return Object.keys(value).some(function(key) {
    return (Array.isArray(value) || key !== 'IMAGE') && isRejected(value[key]);
  });
};

// The characters that plist-cases.js uses and XML 1.0 forbids.
var withoutIllegal = function(text) {
  return text.replace(/[\0\x1f\ufffe]|\ud83c(?!\udf4b)/g, '');
};

// The fork wrote a missing value as bare text, or as the data of IMAGE.
var withoutMissing = function(text) {
  return text
    .replace(/\n<key>[^<]*<\/key>(?:undefined|<data>(?:undefined|null)<\/data>)/g, '')
    .replace(/>(?:undefined)+(?=[\n<])/g, '>');
};

describe('plist serializer golden', function() {
  var expected = capture.readJson('plist-cases.json'),
      cases = plistCases.cases.map(function(value, index) {
        return { value: value, expected: expected[index] };
      }),
      accepted = cases.filter(function(item) { return !isRejected(item.value); }),
      rejected = cases.filter(function(item) { return isRejected(item.value); });

  it('should write what the node-plist fork wrote, without illegal characters and missing values', function() {
    expect(cases).toHaveLength(expected.length);
    expect(accepted).toHaveLength(141);
    accepted.forEach(function(item) {
      // In an array, because the fork returned `undefined` for a missing root value.
      expect(plist.stringify([item.value])).toBe(withoutMissing(withoutIllegal(item.expected)));
    });
  });

  it('should reject the cases that the fork wrote wrongly', function() {
    expect(rejected).toHaveLength(24);
    rejected.forEach(function(item) {
      expect(function() { plist.stringify([item.value]); }).toThrow(TypeError);
    });
  });
});

describe('plist serializer', function() {
  it('should strip the characters that XML 1.0 forbids', function() {
    expect(plist.stringify('a\0\x08\x0b\x0c\x1fb\ufffe\uffffc')).toBe('\n<string>abc</string>');
    expect(plist.stringify('\ud83c\udf4b\t\n\r \x7f\ud7ff\ue000\ufffd\u{10ffff}'))
      .toBe('\n<string>\ud83c\udf4b\t\n\r \x7f\ud7ff\ue000\ufffd\u{10ffff}</string>');
    expect(plist.stringify('a\ud83c \udf4bb')).toBe('\n<string>a b</string>');
    expect(plist.stringify({ 'k\0ey': 1 })).toBe('\n<dict>\n<key>key</key>\n<integer>1</integer>\n</dict>');
  });

  it('should reject numbers and dates that have no value', function() {
    [NaN, Infinity, -Infinity, Object(NaN), new Date(NaN)].forEach(function(value) {
      expect(function() { plist.stringify({ a: [value] }); }).toThrow(TypeError);
    });
  });

  it('should reject binary data, except as IMAGE', function() {
    [Buffer.from('IMG'), new Uint8Array(2), new Float64Array(0), new ArrayBuffer(2)].forEach(function(value) {
      expect(function() { plist.stringify({ DATA: value }); }).toThrow(TypeError);
    });
    expect(plist.stringify({ IMAGE: Buffer.from('SU1H') }))
      .toBe('\n<dict>\n<key>IMAGE</key><data>SU1H</data>\n</dict>');
  });
});
