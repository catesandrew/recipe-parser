import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var createLogger = require('../dist/util/logger').createLogger,
    log = require('../dist/log'),
    MAX_REPORT_LENGTH = require('../dist/sites/limits').MAX_REPORT_LENGTH,
    reportRecipe = require('../dist/sites/report').reportRecipe;

var wraptext = createLogger({ write: function() {} }).wraptext;

// The first version, which took quadratic time. The output must stay the same.
var oldWraptext = function(width, text) {
  var result = [], captured = [], charlen = 0, matches, color, space;

  // eslint-disable-next-line no-control-regex -- matches ANSI color codes
  while ((matches = text.match(/(?:(\x1B\[\d+m)|\n|(.))([\s\S]*)/))) {
    text = matches[3];
    if (matches[1]) {
      color = matches[1];
      captured.push(matches[1]);
      continue;
    } else if (matches[2]) {
      if (charlen === 0 && color) captured.push(color);
      captured.push(matches[2]);
      charlen++;
      if (charlen <= width || matches[2] === ' ') continue;
      space = captured.lastIndexOf(' ');
      text = captured.slice(space === -1 ? space : space + 1).join('') + text;
      captured = captured.slice(0, space);
    }
    result.push(captured.join(''));
    captured = [];
    charlen = 0;
  }
  result.push(captured.join(''));
  return result.join('\n');
};

// Random numbers from a seed, so that a failure can be repeated.
var createRandom = function(seed) {
  return function(below) {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return Math.floor(seed / 4294967296 * below);
  };
};

var pieces = ['a', 'b', 'word', 'longer', 'x'.repeat(30), ' ', ' ', ' ', '  ', '\t', '\n', '\n\n', '\r\n',
  '\r', '\u2028', '\u2029', '\u00a0', 'é', '½', '漢字', '😀', '\ud83d', '\x1B', '\x1B[', '\x1B[3', '[31m', '1m',
  'm', '\x1B[31m', '\x1B[0m', '\x1B[39m', '\x1B[1;2m', '\x1B[m', '%s', '$1', '_a_', '*b*', '\0'];

describe('wraptext', function() {
  it('should wrap like the first version', { timeout: 120000 }, function() {
    var random = createRandom(1);

    for (var i = 0; i < 100000; i++) {
      var text = '',
          width = 1 + random(random(2) ? 12 : 80);
      for (var left = random(60); left > 0; left--) text += pieces[random(pieces.length)];

      var actual = wraptext(width, text),
          expected = oldWraptext(width, text);
      // An `expect` for each input would be slow.
      if (actual !== expected) {
        expect(actual, JSON.stringify([width, text])).toBe(expected);
      }
    }
  });

  it('should wrap words, and split a word that is too long', function() {
    expect(wraptext(5, 'ab cd ef')).toBe('ab cd\nef');
    expect(wraptext(3, 'abcdefg')).toBe('abc\ndef\ng');
    expect(wraptext(3, '\x1B[31mabcd')).toBe('\x1B[31m\x1B[31mabc\n\x1B[31md');
  });

  it('should wrap a very long line in a short time', { timeout: 120000 }, function() {
    [
      ['word '.repeat(40000), Math.ceil(40000 / 15)],
      ['x'.repeat(200000), Math.ceil(200000 / 77)],
      ['\x1B[31m'.repeat(40000) + 'x', 1],
    ].forEach(function(test) {
      var start = process.cpuUsage(),
          lines = wraptext(77, test[0]).split('\n').length,
          used = process.cpuUsage(start);
      expect(lines).toBe(test[1]);
      expect((used.user + used.system) / 1000).toBeLessThan(1000);
    });
  });
});

describe('the report of a recipe', function() {
  var report = function(recipe) {
    var write = process.stdout.write,
        output = '';
    process.stdout.write = function(text) {
      output += text;
      return true;
    };
    log.muted = false;
    try {
      reportRecipe(recipe);
    } finally {
      log.muted = true;
      process.stdout.write = write;
    }
    return output;
  };

  var count = function(output, char) {
    return output.split(char).length - 1;
  };

  it('should shorten each long text, and not change the recipe', function() {
    var create = function() {
          var text = 'z'.repeat(MAX_REPORT_LENGTH + 1);
          return {
            title: text,
            summaries: [text, text],
            ingredients: [{ description: text }, { isDivider: true, description: text, ingredients: [] }],
            procedures: [{ header: 'Boil', text: text }],
            notes: [{ text: text }],
            tags: [text, text],
          };
        },
        recipe = create(),
        output = report(recipe);

    expect(recipe).toStrictEqual(create());
    expect(count(output, '…')).toBe(8);
    expect(count(output, 'z')).toBe(8 * MAX_REPORT_LENGTH - 'Boil # '.length);
  });

  it('should print a text up to the limit', function() {
    var output = report({ title: 'z'.repeat(MAX_REPORT_LENGTH), ingredients: [] });

    expect(count(output, '…')).toBe(0);
    expect(count(output, 'z')).toBe(MAX_REPORT_LENGTH);
  });
});
