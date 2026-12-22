import { execFile } from 'node:child_process';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var MAX_SUMMARIES = require('../dist/sites/limits').MAX_SUMMARIES,
    MAX_TEXT_LENGTH = require('../dist/sites/jsonld/limits').MAX_TEXT_LENGTH,
    helper = path.join(import.meta.dirname, 'helpers', 'scrape-page.js'),
    pages = require(helper).pages,
    repeated = require(helper).repeated;

// The whole scrape, with the report, of pages that took from seconds to minutes. A scrape
// that is still that slow is killed, and the test fails with the signal.
var run = function(args) {
  return new Promise(function(resolve, reject) {
    execFile(process.execPath, [helper].concat(args), { timeout: 60000, killSignal: 'SIGKILL' }, function(err, stdout) {
      if (err) reject(new Error(args[0] + ': ' + (err.signal || err.message)));
      else resolve(JSON.parse(stdout));
    });
  });
};

// The lengths of the summaries of a page where all the text is in one paragraph.
var one = function(length) {
  return { se: [length], fn: undefined, ci: [length], generic: [Math.min(length, MAX_TEXT_LENGTH)] };
};

// The text of these is only what is left out.
var empty = Array(MAX_SUMMARIES).fill(0),
    nested = { se: empty, fn: undefined, ci: empty, generic: [] };

// These pages are over a limit, so their markup is not read.
var none = { se: [], fn: undefined, ci: [], generic: [4] };

var summaries = {
  'one paragraph of 100 KB': Object.assign(one(99999), { generic: [MAX_TEXT_LENGTH - 1] }),
  'one paragraph of 200 KB': Object.assign(one(199999), { generic: [MAX_TEXT_LENGTH - 1] }),
  'a word of 200 KB': one(200000),
  'a comment of 1 MB': one(4),
  '48 steps of 20,000 characters': { se: [], fn: [], ci: [], generic: [] },
  'script, a slash and a long name': one(4),
  'script, a slash and a long name, 40,000 levels': one(4),
  'script, a slash and a long value': one(4),
  'a long name before a value': one(4),
  'script, a long name and a slash': none,
  'a long value and a slash': none,
  'a slash and a long value': none,
  'a long value before =': none,
  'a long value before a quote': none,
};

// Only `ci` reads a style. These pages have no summary.
var styled = { se: [], fn: undefined, ci: [], generic: undefined };

describe('the time of a scrape', { timeout: 90000 }, function() {
  pages.forEach(function(page) {
    it('should be short: ' + page, async function() {
      var output = await run([page]),
          results = output.result,
          isStyle = page.startsWith('an image style'),
          expected = isStyle || repeated.includes(page) ? styled : summaries[page] || nested;

      Object.keys(results).forEach(function(id) {
        expect(results[id].summaries, id).toStrictEqual(expected[id]);
        expect(results[id].ms, id).toBeLessThan(results[id].slowness * (isStyle ? 1000 : 3000));
      });
      expect(output.rss, 'KiB of memory').toBeLessThan(1024 * 1024);
    });
  });

  it('should keep all of the steps', async function() {
    var results = (await run(['48 steps of 20,000 characters'])).result;

    ['se', 'fn', 'generic'].forEach(function(id) {
      expect(results[id].title, id).toBe('Test');
      expect(results[id].procedures, id).toStrictEqual(Array(48).fill(19999));
      expect(results[id].ingredients, id).toBe(1);
    });
  });

  it('should find no image in a style that is over a limit', async function() {
    var results = await Promise.all(['1,000,000 parentheses', '1,000,000 commas', '100,001 quotes',
      '100,000 quotes and another one', 'a quote, parentheses and commas'].map(function(name) {
      return run(['an image style of ' + name]);
    }));

    results.forEach(function(output) {
      expect(output.result.ci.found).toBe(true);
      expect(output.result.ci.image).toStrictEqual({});
    });
  });

  // Four times the size takes 4 times as long when the work is linear, and 16 times when it
  // is quadratic. Below the floor, in ms, the time is mostly noise.
  ['one paragraph of 200 KB', 'nested, a comment of 1 MB',
    '48 steps of 20,000 characters'].forEach(function(page) {
    it('should not be quadratic: ' + page, async function() {
      var results = (await run([page, 'scaling'])).result;

      Object.keys(results).forEach(function(id) {
        expect(results[id].ms, id).toBeLessThan(8 * Math.max(results[id].quarter, 25));
      });
    });
  });
});
