// Inputs for the plist serializer. plist-cases.json holds what the node-plist fork
// wrote for each of them.

// A seeded generator (mulberry32), so that every run makes the same values.
exports.createRandom = function(seed) {
  return function() {
    seed = (seed + 0x6D2B79F5) | 0;
    var t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

var pieces = ['&', '<', '>', '"', '\'', '&amp;', ']]>', ' ', '\n', '\t', 'a', 'Z', '0', '\u00bd',
  '\u00e9', '\u2044', '\u6f22', '\ud83c\udf4b', '\ud83c', '\u0000', '\ufffe', '$&', '\\'];

exports.randomValue = function(random, depth) {
  var int = function(n) { return Math.floor(random() * n); },
      text = function() {
        return Array.from({ length: int(8) }, function() { return pieces[int(pieces.length)]; }).join('');
      },
      kind = int(depth > 0 ? 10 : 8),
      result;

  switch (kind) {
    case 0: return int(2000) - 1000;
    // `Number('1e' + n)` is exact on every CPU. `Math.pow` is not, and one value differed
    // by a unit in the last place between arm64 and x86 CI.
    case 1: return (random() - 0.5) * Number('1e' + (int(60) - 30));
    case 2: return random() < 0.5;
    case 3: return new Date(Math.floor(random() * 4e12) - 1e12);
    case 4: return random() < 0.5 ? undefined : null;
    case 5: return Buffer.from(text());
    case 6:
    case 7: return text();
    case 8:
      return Array.from({ length: int(5) }, function() { return exports.randomValue(random, depth - 1); });
  }
  result = {};
  for (var i = int(5); i > 0; i--) {
    result[text()] = exports.randomValue(random, depth - 1);
  }
  if (random() < 0.3) {
    result.IMAGE = random() < 0.5 ? Buffer.from(text()).toString('base64') : Buffer.from(text());
  }
  return result;
};

var random = exports.createRandom(1);

exports.cases = [
  // Strings
  '', ' ', 'plain', '& < > " \'', '&amp; &#39; <![CDATA[x]]>', 'line\nbreak\ttab\r\n',
  '\u00bd cup cr\u00e8me fra\u00eeche', '\ud83c\udf4b', '\ud83c', '\u0000\u001f\ufffe', '$& $1 \\',
  // Numbers
  0, -0, 1, -1, 1.5, -0.1, 0.1 + 0.2, 1e-7, 1e20, 1e21, -1e21, 1.5e300, 5e-324,
  Number.MAX_SAFE_INTEGER, Number.MAX_VALUE, NaN, Infinity, -Infinity,
  // Booleans and missing values
  true, false, undefined, null,
  // Dates: no leading zeros and no milliseconds
  new Date(0), new Date(Date.UTC(2014, 0, 2, 3, 4, 5, 678)), new Date(Date.UTC(1969, 11, 31, 23, 59, 59)),
  new Date(NaN),
  // Boxed primitives
  Object(1), Object(1.5), Object('a & b'), Object(true), Object(false),
  // Arrays
  [], [[]], [[], [[], {}]], [1, 'a', undefined, null, [true]], new Array(2),
  // Dicts
  {}, { a: {} }, { b: 1, a: 2, 10: 3, 9: 4 }, { '<&>"\'': 1, '': 2 }, { missing: undefined, none: null },
  // IMAGE is <data>, whatever its value. Under another key, a buffer is a dict.
  { IMAGE: 'SU1H' }, { IMAGE: '' }, { IMAGE: '<&>' }, { IMAGE: undefined }, { IMAGE: null }, { IMAGE: 1 },
  { IMAGE: Buffer.from('IMG') }, { IMAGE: [1, 2] }, { a: { IMAGE: 'SU1H', b: 1 } }, { image: 'SU1H' },
  Buffer.from('IMG'), { DATA: Buffer.from('IMG') }, Buffer.alloc(0)
].concat(Array.from({ length: 100 }, function() { return exports.randomValue(random, 3); }));
