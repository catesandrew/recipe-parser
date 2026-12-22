import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var limits = require('../dist/sites/limits'),
    cpu = require('./helpers/cpu-budget'),
    timed = cpu.timed,
    budget = cpu.budget,
    loadPage = require('../dist/sites/page').loadPage,
    gaps = require('./helpers/scrape-page').gaps,
    MAX_NODE_LENGTH = limits.MAX_NODE_LENGTH,
    MAX_SUMMARIES = limits.MAX_SUMMARIES,
    MAX_SUMMARY_LENGTH = limits.MAX_SUMMARY_LENGTH;

var extractor = function(name) {
  return require('../dist/sites/' + name + '/extractor').extract;
};

// Where each extractor reads a title and, except on Food Network, the summaries.
var sites = {
  'serious-eats': {
    title: ['<div class="hrecipe"><h1 class="fn">', '</h1></div>'],
    summary: '<div class="hrecipe"><div class="content-unit"><div class="summary">',
  },
  'food-network': {
    title: ['<div class="section title"><div class="title"><h1 itemprop="name">', '</h1></div></div>'],
  },
  'cooks-illustrated': {
    title: ['<div class="recipe content"><h2 itemprop="name">', '</h2></div>'],
    summary: '<div class="why"><div class="full">',
  },
};

describe('the tree of a page', function() {
  // The nodes in <p>, as their type and their text or attributes.
  var nodes = function(html) {
    return loadPage('<p>' + html + '</p>')('p')[0].children.map(function(node) {
      return [node.type, node.data || node.attribs];
    });
  };

  it('should have each node up to the limit, and no longer one', function() {
    var most = 'x'.repeat(MAX_NODE_LENGTH),
        value = most.slice(1); // The name of the attribute counts too.

    expect(nodes(most)).toStrictEqual([['text', most]]);
    expect(nodes(most + 'x')).toStrictEqual([]);
    expect(nodes('<!--' + most + '-->')).toStrictEqual([['comment', most]]);
    expect(nodes('<!--' + most + 'x-->')).toStrictEqual([]);
    expect(nodes('<?' + most.slice(1) + '>')).toStrictEqual([['directive', '?' + most.slice(1)]]);
    expect(nodes('<?' + most + '>')).toStrictEqual([]);
    expect(nodes('<i a="1" b="' + value + '" c>')).toStrictEqual([['tag', { a: '1', b: value, c: '' }]]);
    expect(nodes('<i a="1" b="' + value + 'x" c>')).toStrictEqual([['tag', { a: '1', c: '' }]]);
  });
});

describe('what is around a long attribute', function() {
  Object.keys(gaps).forEach(function(name) {
    it('should be read in the same way: ' + name, function() {
      var $ = loadPage('<p>Test</p>' + gaps[name]),
          isHidden = /^script, a slash|^a long name/.test(name);

      // Either no tag of the gap is an element, or the page is over a limit.
      expect($('div')).toHaveLength(0);
      expect($('p')).toHaveLength(isHidden ? 1 : 0);
    });
  });
});

Object.keys(sites).forEach(function(name) {
  var extract = extractor(name),
      site = sites[name],
      title = function(html) {
        return extract(site.title[0] + html + site.title[1]).title;
      };

  describe('the limits of one node: ' + name, function() {
    var long = 'x'.repeat(MAX_NODE_LENGTH);

    it('should read a text up to the limit, and leave out a longer one', function() {
      expect(title(long)).toBe(long);
      expect(title(long + 'x<b>y</b>Test')).toBe('Test');
      // The parser reports this text in parts.
      expect(title('a < ' + long + '</i>x<b>y</b>Test')).toBe('Test');
      expect(extract(site.title.join('Test') + long + 'x').title).toBe('Test');
    });

    it('should leave out a long comment, attribute, script or declaration', function() {
      [
        '<!--' + long + '-->',
        '<![CDATA[' + long + ']]>',
        '<?' + long + '>',
        '<!' + long + '>',
        '<i title="' + long + '">y</i>',
        "<i a='1' title='" + long + "' b>y</i>",
        '<i title=' + long + '>y</i>',
        '<i ' + long + 'x>y</i>',
        '<script>' + long + 'x</script>',
        '<style>' + long + 'x</style>',
      ].forEach(function(html) {
        expect(title('Te' + html + 'st'), html.slice(0, 20)).toBe('Test');
        expect(title(html + html + 'Test'), html.slice(0, 20)).toBe('Test');
      });
      expect(extract(site.title.join('Test') + '<!--' + long).title).toBe('Test');
    });

    it('should not make a tag of what is around a long comment', function() {
      expect(title('1 <<!--' + long + '-->b>Test')).toBe('1 <b>Test');
    });
  });

  if (!site.summary) return;

  describe('the summaries: ' + name, function() {
    var summaries = function(html) {
      return extract(site.summary + html).summaries;
    };

    it('should have the text only', function() {
      expect(summaries('<p>Mix <b title="no">1 1/2</b> cups<!-- no --><script>no</script><style>no</style><?no?> ' +
        '&amp;<br>heat to 200 degrees F.</p>')).toStrictEqual(['Mix 1½ cups &\nheat to 200°F.']);
    });

    it('should have a limit on their number', function() {
      expect(summaries('<p>a</p>'.repeat(MAX_SUMMARIES))).toHaveLength(MAX_SUMMARIES);
      expect(summaries('<p>a</p>'.repeat(MAX_SUMMARIES + 1))).toHaveLength(MAX_SUMMARIES);
      expect(summaries('<b><p>'.repeat(100) + 'a')).toStrictEqual(Array(MAX_SUMMARIES).fill('a'));
    });

    it('should have a limit on their length together', function() {
      var part = 'x'.repeat(MAX_SUMMARY_LENGTH * 0.4);

      expect(summaries(('<p>' + part + '</p>').repeat(4)))
        .toStrictEqual([part, part, part.slice(0, MAX_SUMMARY_LENGTH * 0.2)]);
    });
  });
});

// The texts that a recipe can repeat, or that take long to parse.
describe('the limits of the lists', function() {
  var MAX_LINE = limits.MAX_LINE_LENGTH,
      MAX_HEADING = limits.MAX_HEADING_LENGTH,
      MAX_STEP = limits.MAX_STEP_LENGTH,
      MAX_NOTES = limits.MAX_NOTES,
      MAX_SOURCE = limits.MAX_SOURCE_LENGTH,
      heading = 'X' + 'x'.repeat(MAX_HEADING - 1),
      step = 'x'.repeat(MAX_STEP),
      se = extractor('serious-eats'),
      fn = extractor('food-network'),
      ci = extractor('cooks-illustrated');

  // An ingredient line and a heading in the markup of each site.
  var lines = {
    'serious-eats': ['<div class="hrecipe"><div class="content-unit"><div class="ingredients"><ul>',
      '<li><span>', '</span></li>', '<li><span><strong>', '</strong></span></li>'],
    'food-network': ['<div class="ingredients"><ul>',
      '<li itemprop="ingredients">', '</li>', '<li>', '</li>'],
    'cooks-illustrated': ['<div class="ingredients"><ul>',
      '<li itemprop="ingredients">', '</li>', '<li><h5>', '</h5></li>'],
  };

  Object.keys(lines).forEach(function(name) {
    var part = lines[name],
        most = '1 ' + 'x'.repeat(MAX_LINE - 2),
        ingredients = function(html) { return extractor(name)(part[0] + html).ingredients; };

    it('should leave out a longer ingredient line, and keep the others: ' + name, function() {
      expect(ingredients([most, most + 'x', '1 egg'].map(function(line) {
        return part[1] + line + part[2];
      }).join(''))).toStrictEqual([{ text: most }, { text: '1 egg' }]);
    });

    it('should cut a longer heading: ' + name, function() {
      expect(ingredients([heading, heading + 'x'].map(function(text) {
        return part[3] + text + part[4];
      }).join(''))).toStrictEqual([{ heading: heading }, { heading: heading + '…' }]);
    });
  });

  var seSteps = function(items) {
    return se('<div class="hrecipe"><div class="procedure"><ol class="instructions">' + items).procedures;
  };
  var direction = function(html) { return '<div class="procedure-text">' + html + '</div>'; };

  it('should cut a longer direction, header and picture address: serious-eats', function() {
    var image = function(length) {
      return '<div class="recipe-image-large"><img src="' + 'x'.repeat(length) + '"></div>';
    };

    expect(seSteps(
      '<li>' + image(MAX_SOURCE) + direction('<strong>' + heading + '</strong><p>' + step + '</p>') + '</li>' +
      '<li>' + image(MAX_SOURCE + 1) + direction('<strong>' + heading + 'x</strong><p>' + step + 'x</p>') + '</li>'
    )).toStrictEqual([
      { header: heading, text: 'x'.repeat(MAX_STEP), image: { src: 'x'.repeat(MAX_SOURCE) } },
      { header: heading + '…', text: 'x'.repeat(MAX_STEP) + '…', image: { src: undefined } },
    ]);
  });

  it('should repeat the header and the text of an item: serious-eats', function() {
    expect(seSteps('<li>' + direction('<strong>for the SAUCE:</strong><p>for the SAUCE: \n Mix.</p>') +
      direction('<p>For The Sauce:  Stir.</p>') + '</li>')).toStrictEqual([
      { header: 'For The Sauce', text: 'Mix.', image: { src: undefined } },
      { header: 'For The Sauce', text: 'Mix.Stir.', image: { src: undefined } },
    ]);
  });

  it('should limit all the directions together: serious-eats', function() {
    var count = limits.MAX_STEPS_LENGTH / MAX_STEP,
        found = seSteps('<li>' + direction('<p>' + step + '</p>') + direction('').repeat(count) + '</li>');
    expect(found).toHaveLength(count);
    expect(found.at(-1).text).toBe(step);
  });

  it('should cut a longer direction, header and note: cooks-illustrated', function() {
    var page = ci('<div class="instructions"><ol><li itemprop="recipeInstructions">' +
      '<div>1. ' + step + '</div><div>1. ' + step + 'x</div><div><b>' + heading + 'x</b>y</div></li></ol></div>' +
      '<div class="serves"><p>' + step + 'x</p></div>');

    expect(page.procedures).toStrictEqual([
      { header: undefined, text: step },
      { header: undefined, text: step + '…' },
      { header: heading + '…', text: heading + 'xy' },
    ]);
    expect(page.notes).toStrictEqual([step + '…']);
  });

  it('should cut what the notes repeat: cooks-illustrated', function() {
    var long = heading + 'x',
        item = '<div class="page-item"></div>',
        cut = heading + '…',
        src = 'x'.repeat(MAX_SOURCE);

    expect(ci('<div class="asides"><div class="aside"><h4>' + long + '</h4><h3>' + long + '</h3>' +
      '<p>' + long + '</p>' + item +
      '<div class="page-item"><figure><img src="' + src + '"><figcaption>1. ' + long + '</figcaption></figure></div>' +
      '<div class="page-item"><figure><img src="' + src + 'x"></figure></div>').asideNotes).toStrictEqual([{
      h4: cut,
      h3: cut,
      intros: [long],
      notes: [
        { text: cut, image: { src: undefined } },
        { text: cut, image: { src: src } },
        { text: cut, image: { src: undefined } },
      ],
    }]);
  });

  it('should keep the spaces and lines after a number: cooks-illustrated', function() {
    expect(ci('<div class="instructions"><ol><li itemprop="recipeInstructions">' +
      '<div>1.&#32;&#32; Mix.</div><div>2.<br> Mix.</div><div>3. Mix.<br>Stir.</div>').procedures.map(function(found) {
      return found.text;
    })).toStrictEqual(['Mix.', 'Mix.', '3. Mix.\nStir.']);
  });

  it('should limit the notes of a recipe: cooks-illustrated', async function() {
    var recipeParser = require('../dist/index.js'),
        scrape = async function(html) {
          var recipes = await recipeParser.getScraper('ci').scrape('https://example.com/a',
            recipeParser.getParser('ci'), { fetch: async function() { return new Response(html); } });
          return recipes[0].notes;
        },
        notes = await scrape('<div class="serves">' + '<p>a</p>'.repeat(MAX_NOTES - 1) + '</div>' +
          '<div class="asides">' + '<div class="aside"><p>b</p></div>'.repeat(5));

    expect(notes).toHaveLength(MAX_NOTES);
    expect(notes.at(-2).text).toBe('a');
    expect(notes.at(-1).text).toContain('<p>b</p>');
    expect(await scrape('<div class="serves">' + '<p>a</p>'.repeat(MAX_NOTES + 1))).toHaveLength(MAX_NOTES);
  });

  it('should limit the attributes of a page: ' + limits.MAX_ATTRIBUTES, function() {
    var title = '<div class="section title"><div class="title"><h1 itemprop="name">Test</h1></div></div>', // has 3
        tags = function(count) { return '<i ' + 'a '.repeat(count) + '></i>'; };

    expect(fn(title + tags(limits.MAX_ATTRIBUTES - 4) + tags(1)).title).toBe('Test');
    expect(fn(title + tags(limits.MAX_ATTRIBUTES - 4) + tags(2)).title).toBeUndefined();
  });
});

describe('a line with parentheses that do not end', function() {
  ['se', 'fn', 'ci'].forEach(function(site) {
    it('should be parsed in a short time: ' + site, function() {
      var parser = require('../dist/index.js').getParser(site);

      ['('.repeat(20000), '() '.repeat(20000), '1 cup a, ' + '('.repeat(20000)].forEach(function(line) {
        var parse = timed(function() { return parser.parseIngredient(line); });
        expect(parse.ms, line.slice(0, 12)).toBeLessThan(budget(1000));
      });
    });
  });
});
