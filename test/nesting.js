import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var MAX_NESTING = require('../dist/sites/limits').MAX_NESTING;

// The time to parse a page and to select from it grows with the square of its nesting.

var extractor = function(name) {
  return require('../dist/sites/' + name + '/extractor').extract;
};

var nest = function(count, html) {
  return '<div>'.repeat(count) + html + '</div>'.repeat(count);
};

// CPU time in ms, which other processes hardly change.
var timed = function(run) {
  var start = process.cpuUsage(),
      result = run(),
      used = process.cpuUsage(start);
  return { result: result, ms: (used.user + used.system) / 1000 };
};

var fastest = function(run) {
  return Math.min(timed(run).ms, timed(run).ms, timed(run).ms);
};

var jsonLd = '<script type="application/ld+json">' +
  JSON.stringify({ '@type': 'Recipe', name: 'From JSON-LD', recipeIngredient: ['1 egg'] }) +
  '</script>';

// A title in the markup that each extractor reads, and its levels of nesting.
var sites = {
  'serious-eats': {
    markup: '<div class="hrecipe"><h1 class="fn">Test</h1></div>',
    levels: 2,
  },
  'food-network': {
    markup: '<div class="section title"><div class="title"><h1 itemprop="name">Test</h1></div></div>',
    levels: 3,
  },
  'cooks-illustrated': {
    markup: '<div class="recipe content"><h2 itemprop="name">Test</h2></div>',
    levels: 2,
  },
};

// The timeout is above the guard, so that a slow page fails with the time that it took.
describe('pages with much nesting', { timeout: 120000 }, function() {
  var guard = 10000;

  Object.keys(sites).forEach(function(name) {
    var extract = extractor(name),
        site = sites[name];

    it('should find nothing in the markup of 40,000 nested elements: ' + name, function() {
      var page = timed(function() { return extract(nest(40000, site.markup)); });
      expect(page.result).toStrictEqual(extract(''));
      expect(page.result.title).toBeUndefined();
      expect(page.ms).toBeLessThan(guard);
    });

    it('should read a page up to the limit: ' + name, function() {
      var most = MAX_NESTING - site.levels;
      expect(extract(nest(most, site.markup)).title).toBe('Test');
      expect(extract(nest(most + 1, site.markup)).title).toBeUndefined();
    });

    it('should count the levels like the parser: ' + name, function() {
      // The parser ignores the closing tag of an element that is not open, and the
      // slash of <div/>. Elements next to each other, and void ones, add no level.
      ['<div></b>', '<div/>', '<div><!--</div>-->', '<div title="</div>">'].forEach(function(tag) {
        expect(extract(site.markup + tag.repeat(MAX_NESTING + 1)).title, tag).toBeUndefined();
      });
      ['<br>', '<p>', '<i></i>', '<!--<div>-->', '</p>'].forEach(function(tag) {
        expect(extract(site.markup + tag.repeat(MAX_NESTING + 1)).title, tag).toBe('Test');
      });
    });
  });

  ['serious-eats', 'food-network'].forEach(function(name) {
    it('should still read the JSON-LD of such a page: ' + name, function() {
      var page = extractor(name)(jsonLd + nest(40000, sites[name].markup));
      expect(page.title).toBe('From JSON-LD');
      expect(page.ingredients).toStrictEqual([{ text: '1 egg' }]);
    });
  });

  it('should read JSON-LD and microdata in 40,000 nested elements: generic', function() {
    var extract = extractor('jsonld'),
        microdata = '<div itemscope itemtype="https://schema.org/Recipe">' +
          nest(40000, '<b itemprop="name">Test</b>') + '</div>',
        pages = timed(function() {
          return [nest(40000, 'x'), nest(40000, jsonLd), microdata].map(extract);
        });
    expect(pages.result.map(function(page) { return page && page.title; }))
      .toStrictEqual([undefined, 'From JSON-LD', 'Test']);
    expect(pages.ms).toBeLessThan(guard);
  });

  // Four times the elements take 4 times as long when the work is linear, and 16 times
  // when it is quadratic. Below the floor, in ms, the time is mostly noise.
  Object.keys(sites).concat('jsonld').forEach(function(name) {
    it('should not take quadratic time: ' + name, function() {
      var extract = extractor(name),
          floor = 25,
          time = function(count) {
            var html = nest(count, 'x');
            return fastest(function() { return extract(html); });
          };
      expect(time(40000)).toBeLessThan(6 * Math.max(time(10000), floor));
    });
  });
});
