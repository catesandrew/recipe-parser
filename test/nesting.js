import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var cpu = require('./helpers/cpu-budget'),
    timed = cpu.timed,
    fastest = cpu.fastest,
    limits = require('../dist/sites/limits'),
    MAX_NESTING = limits.MAX_NESTING,
    MAX_ELEMENTS = limits.MAX_ELEMENTS,
    MAX_STEPS = limits.MAX_STEPS,
    MAX_NOTES = limits.MAX_NOTES,
    MAX_NODES = require('../dist/sites/jsonld/limits').MAX_NODES;

// The time to parse a page and to select from it grows with the square of its nesting.

var extractor = function(name) {
  return require('../dist/sites/' + name + '/extractor').extract;
};

var nest = function(count, html) {
  return '<div>'.repeat(count) + html + '</div>'.repeat(count);
};

// A guard against catastrophic work, for each page. Each takes less than two seconds on a
// fast machine.
var guard = cpu.budget(10000);

// Below this, in ms, the time is mostly noise. It is not a budget: a slow machine takes as
// many times longer for the small page as for the large one, and a higher floor would hide
// quadratic time.
var floor = 25;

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

  [
    ['no recipe', nest(40000, 'x'), undefined],
    ['JSON-LD', nest(40000, jsonLd), 'From JSON-LD'],
    ['microdata', '<div itemscope itemtype="https://schema.org/Recipe">' +
      nest(40000, '<b itemprop="name">Test</b>') + '</div>', 'Test'],
  ].forEach(function(test) {
    it('should read ' + test[0] + ' in 40,000 nested elements: generic', function() {
      var page = timed(function() { return extractor('jsonld')(test[1]); });
      expect(page.result && page.result.title).toBe(test[2]);
      expect(page.ms).toBeLessThan(guard);
    });
  });

  // Four times the elements take 4 times as long when the work is linear, and 16 times
  // when it is quadratic.
  Object.keys(sites).concat('jsonld').forEach(function(name) {
    it('should not take quadratic time: ' + name, function() {
      var extract = extractor(name),
          time = function(count) {
            var html = nest(count, 'x');
            return fastest(function() { return extract(html); });
          };
      expect(time(40000)).toBeLessThan(6 * Math.max(time(10000), floor));
    });
  });
});

// Repeats `html`, which has `size` elements, and adds <br> to get `count` elements.
var fill = function(count, html, size) {
  return html.repeat(Math.floor(count / size)) + '<br>'.repeat(count % size);
};

var attributes = Array.from({ length: 20 }, function(_, i) {
  return ' data-a' + i + '="1 &amp; 2"';
}).join('');

// The filler of a page, and its number of elements.
var fillers = {
  'siblings': ['<p>', 1],
  'mixed nesting': ['<div><section><p>a<b>b</b></p><p>c</p></section></div>', 5],
  'tables': ['<table><tr><td><ul><li>a</li><li>b</li></ul></td><td>c</td></tr></table>', 7],
  'attributes': ['<li class="a b c" itemprop="ingredients"' + attributes + '>a</li>', 1],
};

// The part of the markup in which each extractor reads the same elements most often.
var lists = {
  'serious-eats': {
    open: '<div class="hrecipe"><div class="content-unit"><div class="ingredients"><ul>',
    size: 4,
    item: '<li><span>1 egg</span></li>',
    itemSize: 2,
  },
  'food-network': {
    open: '<div class="ingredients"><ul>',
    size: 2,
    item: '<li itemprop="ingredients">1 egg</li>',
    itemSize: 1,
  },
  'cooks-illustrated': {
    open: '<div class="ingredients"><ul>',
    size: 2,
    item: '<li itemprop="ingredients">1 egg</li>',
    itemSize: 1,
  },
};

describe('pages with many elements', { timeout: 120000 }, function() {
  Object.keys(sites).forEach(function(name) {
    var extract = extractor(name),
        site = sites[name],
        most = MAX_ELEMENTS - site.levels, // each level of the markup is one element
        list = lists[name];

    Object.keys(fillers).forEach(function(shape) {
      it('should read ' + shape + ' up to the limit: ' + name, function() {
        var html = site.markup + fill(most, fillers[shape][0], fillers[shape][1]),
            page = timed(function() { return extract(html); });
        expect(page.result.title).toBe('Test');
        expect(page.ms).toBeLessThan(guard);
        expect(extract(html + '<br>')).toStrictEqual(extract(''));
      });
    });

    it('should read a list up to the limit: ' + name, function() {
      var html = list.open + fill(MAX_ELEMENTS - list.size, list.item, list.itemSize),
          page = timed(function() { return extract(html); });
      expect(page.result.ingredients).toHaveLength((MAX_ELEMENTS - list.size) / list.itemSize);
      expect(page.result.ingredients.at(-1)).toStrictEqual({ text: '1 egg' });
      expect(page.ms).toBeLessThan(guard);
      expect(extract(html + '<br>').ingredients).toStrictEqual([]);
    });

    it('should count comments, and no text or closing tags: ' + name, function() {
      expect(extract(site.markup + '<!---->'.repeat(most)).title).toBe('Test');
      expect(extract(site.markup + '<!---->'.repeat(most + 1)).title).toBeUndefined();
      expect(extract(site.markup + 'a</b>'.repeat(MAX_ELEMENTS + 1)).title).toBe('Test');
    });

    it('should find nothing in the markup of 10 MB of elements: ' + name, function() {
      var html = site.markup + '<p>'.repeat(3400000),
          page = timed(function() { return extract(html); });
      expect(page.result).toStrictEqual(extract(''));
      expect(page.ms).toBeLessThan(guard);
    });

    it('should limit the text by its nesting: ' + name, function() {
      // 10,000 characters count for 1,000,000 at level 10, and for 100,000,000 at 100.
      var text = 'a'.repeat(10000);
      expect(extract(site.markup + nest(10, text)).title).toBe('Test');
      expect(extract(site.markup + nest(100, text)).title).toBeUndefined();
      expect(extract(site.markup + nest(100, '<script>' + text + '</script>')).title).toBe('Test');
    });

    it('should not take quadratic time for siblings: ' + name, function() {
      var time = function(count) {
        // Inside other elements, which made each comparison of two siblings slower.
        var html = nest(100, '<p>'.repeat(count - 100)) + '<p>'.repeat(count);
        return fastest(function() { return extract(html); });
      };
      expect(time(MAX_ELEMENTS / 2)).toBeLessThan(6 * Math.max(time(MAX_ELEMENTS / 8), floor));
    });
  });

  ['serious-eats', 'food-network'].forEach(function(name) {
    it('should still read the JSON-LD of a page over the limit: ' + name, function() {
      var page = extractor(name)(sites[name].markup + '<p>'.repeat(MAX_ELEMENTS) + jsonLd);
      expect(page.title).toBe('From JSON-LD');
      expect(page.ingredients).toStrictEqual([{ text: '1 egg' }]);
    });
  });

  Object.keys(fillers).forEach(function(shape) {
    it('should read JSON-LD, and microdata with ' + shape + ' up to its limit: generic', function() {
      // This limit counts each `<`, so a closing tag too.
      var extract = extractor('jsonld'),
          tags = fillers[shape][0].split('<').length - 1,
          html = '<div itemscope itemtype="https://schema.org/Recipe"><b itemprop="name">Test</b>' +
            fill(MAX_NODES - 3, fillers[shape][0], tags),
          page = timed(function() { return extract(html); });
      expect(page.result.title).toBe('Test');
      expect(page.ms).toBeLessThan(guard);
      expect(extract(html + '<br>')).toBeUndefined();
      expect(extract(html + '<br>' + jsonLd).title).toBe('From JSON-LD');
    });
  });

  it('should not take quadratic time for siblings: generic', function() {
    var extract = extractor('jsonld'),
        time = function(count) {
          var html = '<div itemscope itemtype="https://schema.org/Recipe">' +
            '<b itemprop="recipeIngredient">a'.repeat(count);
          return fastest(function() { return extract(html); });
        };
    expect(time(400)).toBeLessThan(6 * Math.max(time(100), floor));
  });

  // The same text is read for each element around it.
  describe('text in nested elements', function() {
    var hidden = '<i></i>'.repeat(9000),
        read = function(name, html) {
          var page = timed(function() { return extractor(name)(html); });
          expect(page.ms).toBeLessThan(guard);
          return page.result;
        };

    it('should be read in a short time, for steps: serious-eats', function() {
      var page = read('serious-eats', '<div class="hrecipe"><div class="procedure"><ol class="instructions">' +
        '<li><b>'.repeat(80) + '<div class="procedure-text">'.repeat(160) + '<p><b>'.repeat(80) + hidden);
      // Each of these directions reads all of its 80 paragraphs.
      expect(page.procedures).toHaveLength(Math.ceil(MAX_STEPS / 81));
    });

    it('should be read in a short time, for steps: cooks-illustrated', function() {
      var page = read('cooks-illustrated', '<div class="instructions"><ol><li itemprop="recipeInstructions">' +
        '<div>'.repeat(200) + '&amp; '.repeat(200) + hidden);
      expect(page.procedures).toHaveLength(200);
    });

    it('should be read in a short time, for notes: cooks-illustrated', function() {
      var asides = read('cooks-illustrated', '<div class="asides"><div class="aside">'.repeat(120) +
        '<div class="page-item">'.repeat(240) + '<figure><figcaption>' + hidden).asideNotes;
      expect(asides).toHaveLength(120);
      expect(asides.flatMap(function(aside) { return aside.notes; })).toHaveLength(MAX_NOTES);
    });

    it('should be read in a short time, for ingredients: generic', function() {
      var page = read('jsonld', '<div itemscope itemtype="https://schema.org/Recipe">' +
        '<b itemprop="recipeIngredient">'.repeat(200) + 'a '.repeat(2000000));
      expect(page.ingredients).toHaveLength(200);
    });
  });

  it('should read a long heading in a short time', function() {
    var heading = timed(function() {
      return extractor('food-network')('<div class="ingredients"><ul><li>' + 'a'.repeat(1000000));
    });
    expect(heading.result.ingredients).toHaveLength(1);
    expect(heading.ms).toBeLessThan(guard);
  });
});
