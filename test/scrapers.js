import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var fs = require('fs'),
    path = require('path'),
    recipeParser = require('../');

// Offline only: every scrape gets a stub `fetch`. fixtures/<site>.html is
// hand-made, and fixtures/<site>.json is what the extractor returns for it.
// fixtures/<site>-json-ld.html has the shape of a current page and invented text.
//
// Suspected bug in the shared text helpers, frozen in these files: `&frac12;`
// decodes to œ.

var sites = {
  'serious-eats': {
    parser: 'se',
    counts: { summaries: 2, ingredients: 9, headings: 2, procedures: 3, tags: 3 },
    recipe: { saveIngredients: 7, ingredients: 5, categories: 7, procedures: 3, notes: 0, times: 2, tags: 3 }
  },
  'cooks-illustrated': {
    parser: 'ci',
    counts: { summaries: 2, ingredients: 9, headings: 2, procedures: 3, notes: 2, courses: 3, asideNotes: 2 },
    recipe: { saveIngredients: 7, ingredients: 2, procedures: 3, notes: 7 }
  },
  'food-network': {
    parser: 'fn',
    counts: { ingredients: 8, headings: 3, tags: 3 },
    recipe: { saveIngredients: 5, ingredients: 3, categories: 3 }
  }
};

var read = function(name) {
  return fs.readFileSync(path.join(import.meta.dirname, 'fixtures', name), 'utf8');
};

var normalize = function(value) {
  return JSON.parse(JSON.stringify(value));
};

var expectCounts = function(value, counts) {
  Object.keys(counts).forEach(function(field) {
    var items = field === 'headings' ?
      value.ingredients.filter(function(line) { return 'heading' in line; }) :
      value[field];
    expect(items, field).toHaveLength(counts[field]);
  });
};

var scrape = function(name, response, parser) {
  var id = sites[name].parser,
      urls = [];

  return recipeParser.getScraper(id)
    .scrape('http://example.com/recipe?ref=1', parser || recipeParser.getParser(id), {
      fetch: async function(url) {
        urls.push(url);
        return response;
      }
    })
    .then(function(items) {
      expect(urls).toStrictEqual(['http://example.com/recipe?ref=1']);
      expect(items).toHaveLength(1);
      return items[0];
    });
};

Object.keys(sites).forEach(function(name) {
  describe(name + ' scraper', function() {
    var html = read(name + '.html'),
        extract = require('../dist/sites/' + name + '/extractor').extract;

    it('should extract the fixture', function() {
      var page = normalize(extract(html));

      expectCounts(page, sites[name].counts);
      expect(page).toStrictEqual(JSON.parse(read(name + '.json')));
    });

    it('should extract an empty page', function() {
      var page = extract('');

      expect(page.title).toBe(undefined);
      expect(page.image).toStrictEqual({});
      expect(page.ingredients).toStrictEqual([]);
    });

    it('should not throw on very deep nesting', { timeout: 60000 }, function() {
      expect(extract('<div>'.repeat(5000) + 'x').ingredients).toStrictEqual([]);
    });

    it('should map the fixture to a recipe', async function() {
      var recipe = await scrape(name, new Response(html));

      expectCounts(recipe, sites[name].recipe);
      expect(recipe.title).toBe(JSON.parse(read(name + '.json')).title);
      expect(recipeParser.getExporter('mgd').exportRecipe(recipe, '').URL)
        .toBe('http://example.com/recipe');
    });

    it('should reject when the request fails', async function() {
      var failure = new Error('offline'),
          id = sites[name].parser;

      await expect(recipeParser.getScraper(id).scrape('http://example.com/', recipeParser.getParser(id), {
        fetch: async function() { throw failure; }
      })).rejects.toBe(failure);
    });

    it('should reject on an error status', async function() {
      await expect(scrape(name, new Response('', { status: 404 })))
        .rejects.toThrow('returned status 404');
    });
  });
});

// Reduced from real pages: the counts are what those pages gave.
var jsonLdSites = {
  'serious-eats': {
    counts: { summaries: 1, ingredients: 16, headings: 0, procedures: 6, tags: 4 },
    recipe: { saveIngredients: 16, ingredients: 16, procedures: 6, times: 2, tags: 4 },
    times: [{ kind: 9, hours: 0, minutes: 5 }, { kind: 30, hours: 1, minutes: 5 }]
  },
  'food-network': {
    counts: { summaries: 1, ingredients: 7, headings: 0, procedures: 4, tags: 11 },
    recipe: { saveIngredients: 7, ingredients: 7, procedures: 4, times: 2, tags: 11 },
    times: [{ kind: 9, hours: 0, minutes: 20 }, { kind: 30, hours: 1, minutes: 30 }]
  }
};

Object.keys(jsonLdSites).forEach(function(name) {
  describe(name + ' scraper with JSON-LD', function() {
    var html = read(name + '-json-ld.html'),
        expected = jsonLdSites[name],
        extract = require('../dist/sites/' + name + '/extractor').extract;

    it('should extract the fixture', function() {
      var page = normalize(extract(html));

      expectCounts(page, expected.counts);
      expect(page).toStrictEqual(JSON.parse(read(name + '-json-ld.json')));
    });

    it('should map the fixture to a recipe', async function() {
      var recipe = await scrape(name, new Response(html));

      expectCounts(recipe, expected.recipe);
      expect(recipe.times).toStrictEqual(expected.times);
    });

    it('should use the selectors when no JSON-LD block has a recipe', function() {
      var blocks = ['{ not JSON', '[{"@type":"WebPage"}, null]'].map(function(json) {
        return '<script type="application/ld+json">' + json + '</script>';
      });

      expect(extract(blocks.join('') + read(name + '.html')))
        .toStrictEqual(extract(read(name + '.html')));
    });

    it('should read group headings, and the heading and image of a step', function() {
      var page = extract('<script type="application/ld+json">' + JSON.stringify({ '@graph': [{
        '@type': 'Recipe',
        recipeIngredient: ['For the sauce:', '1 egg'],
        recipeInstructions: [{ '@type': 'HowToStep', name: 'Boil', text: 'Heat to 200 degrees F.', image: 'http://example.com/1.jpg' }]
      }] }) + '</script>');

      expect(page.ingredients).toStrictEqual([{ heading: 'For the sauce' }, { text: '1 egg' }]);
      expect(page.procedures)
        .toStrictEqual([{ header: 'Boil', text: 'Heat to 200°F.', image: { src: 'http://example.com/1.jpg' } }]);
    });

    it('should use the selectors when the JSON-LD recipe is empty', function() {
      var recipes = ['{"@type":"Recipe","name":"Card"}',
        '{"@type":"Recipe","name":"Card","recipeIngredient":[" "],"recipeInstructions":[{"text":""}]}'];

      recipes.forEach(function(json) {
        expect(extract('<script type="application/ld+json">' + json + '</script>' + read(name + '.html')))
          .toStrictEqual(extract(read(name + '.html')));
      });
    });

    it('should prefer a recipe with ingredients or steps', function() {
      ['"recipeIngredient":["1 egg"]', '"recipeInstructions":[{"@type":"HowToStep","text":"Boil."}]'].forEach(function(field) {
        var page = extract('<script type="application/ld+json">[{"@type":"Recipe","name":"Card"},' +
          '{"@type":"Recipe","name":"Full",' + field + '}]</script>');

        expect(page.title).toBe('Full');
        expect(page.ingredients.length + page.procedures.length).toBe(1);
      });
    });

    [
      ['PT53M', 53],
      ['PT5400S', 90],
      ['PT1.5H', 90],
      ['P1W', 7 * 24 * 60],
      ['P1DT1M', 24 * 60 + 1],
      ['PT0M', undefined],
      ['P', undefined],
      ['53 minutes', undefined],
      ['PT' + '9'.repeat(400) + 'H', undefined]
    ].forEach(function(test) {
      it('should read the duration ' + test[0].slice(0, 20), function() {
        var json = JSON.stringify({ '@type': 'Recipe', name: 'Timed', recipeIngredient: ['1 egg'], totalTime: test[0] });

        expect(extract('<script type="application/ld+json">' + json + '</script>').totalTime)
          .toStrictEqual(test[1] && { text: test[0], minutes: test[1] });
      });
    });

    it('should keep the title of an empty recipe when the selectors find nothing', function() {
      var page = extract('<script type="application/ld+json">{"@type":"Recipe","name":"Card"}</script>');

      expect(page.title).toBe('Card');
      expect(page.image).toStrictEqual({});
      expect(page.ingredients).toStrictEqual([]);
      expect(page.procedures).toStrictEqual([]);
      expect(page.totalTime).toBe(undefined);
    });
  });
});

describe('scraped recipes', function() {
  it('should nest parsed ingredients under their heading', async function() {
    var recipe = await scrape('serious-eats', new Response(read('serious-eats.html'))),
        serve = recipe.ingredients[4];

    expect(serve).toStrictEqual({
      description: 'To Serve',
      isDivider: true,
      ingredients: [{ quantity: '2', description: 'limes', direction: 'cut into wedges' }]
    });
    // The blank line is dropped from the salsa, but not from saveIngredients.
    expect(recipe.ingredients[3].ingredients).toHaveLength(2);
    expect(Object.keys(recipe.saveIngredients[5])).toStrictEqual(['']);
  });

  it('should convert the times', async function() {
    var recipe = await scrape('serious-eats', new Response(read('serious-eats.html')));

    expect(recipe.times).toStrictEqual([
      { kind: 9, hours: 1, minutes: 30 },
      { kind: 30, hours: 2, minutes: 45 }
    ]);
  });

  it('should combine notes and aside notes in order', async function() {
    var recipe = await scrape('cooks-illustrated', new Response(read('cooks-illustrated.html')));

    expect(recipe.notes.map(function(note) { return note.order; })).toStrictEqual([0, 1, 2, 3, 4, 5, 6]);
    expect(recipe.notes[2].text)
      .toBe('<h4>Technique</h4>\n<h3>Rolling the Dough</h3>\n<p>Work fast — keep it under 70°F.</p>');
    expect(recipe.notes[3]).toStrictEqual({
      text: '<p>Roll to ¼ inch.</p>',
      image: { src: 'http://example.com/aside-1.jpg' },
      order: 3,
      kind: 10
    });
    expect(recipe.course).toStrictEqual({ id: 3, name: 'Dessert' });
  });

  it('should read the image from a background, up to its limits', function() {
    var extract = require('../dist/sites/cooks-illustrated/extractor').extract,
        limits = require('../dist/sites/limits'),
        image = function(background) {
          return extract('<div class="recipe-image"><div class="image" style="background: ' +
            background.replaceAll('"', '&quot;') + '"></div></div>').image;
        },
        nest = function(depth) { return '('.repeat(depth) + 'a' + ')'.repeat(depth); },
        long = 'a'.repeat(limits.MAX_BACKGROUND_LENGTH);

    expect(image("#fff url('a.jpg') no-repeat, url('b.jpg')")).toStrictEqual({ src: 'a.jpg' });
    expect(image("url('a,(b).jpg')")).toStrictEqual({ src: 'a,(b).jpg' });
    expect(image('url("a.jpg")')).toStrictEqual({ src: 'url("a.jpg")' });
    expect(image(nest(limits.MAX_BACKGROUND_DEPTH))).toStrictEqual({ src: nest(limits.MAX_BACKGROUND_DEPTH) });
    expect(image(nest(limits.MAX_BACKGROUND_DEPTH + 1))).toStrictEqual({});
    expect(image(long)).toStrictEqual({ src: long });
    expect(image(long + 'a')).toStrictEqual({});
  });

  it('should split a CSS value', function() {
    var splitCSS = require('../dist/util/text').splitCSS;

    [
      ['', ['']],
      ['a, b ,', ['a', 'b', '']],
      ['url("a,\'(b") no-repeat, red', ['url("a,\'(b")', 'red']],
      ["f(g( 'a)' , b), url(\"it's\")), c", ["f(g('a)',b),url(\"it's\"))", 'c']],
      ['f(a) g(b), c', ['f(a)']],
      ['a), b', ['a']],
      ['f(g(a', ['f(g(a))']],
      // A quote without an end runs to the end.
      ["a, 'b), c(", ['a', "'b), c("]],
      ['f("a", "b), c', ['f("a","b), c)']],
    ].forEach(function(test) {
      expect(splitCSS(test[0], 2), test[0]).toStrictEqual(test[1]);
    });
    expect(splitCSS('a, f(g(h(b)))', 2)).toStrictEqual([]);
  });

  it('should trim and decode the food network tags', async function() {
    var recipe = await scrape('food-network', new Response(read('food-network.html')));

    expect(recipe.tags).toStrictEqual(['Pie', 'Mac & Cheese', 'Thanksgiving']);
  });

  it('should leave out text with very deep nesting', { timeout: 60000 }, function() {
    // An extractor reads no page with this much nesting. See nesting.js.
    var fulltext = require('../dist/util/dom').fulltext,
        node = { type: 'text', data: 'x' };
    for (var i = 0; i < 10000; i++) {
      node = { type: 'tag', name: 'b', children: [node] };
    }

    expect(fulltext({ children: [{ type: 'text', data: '1 egg' }, node] })).toBe('1 egg');
  });

  it('should group food network ingredients when the parser accepts them', async function() {
    var recipe = await scrape('food-network', new Response(read('food-network.html')), {
      parseIngredient: function(text) { return { description: text }; }
    });

    expect(recipe.saveIngredients).toHaveLength(5);
    expect(recipe.ingredients.map(function(group) {
      return [group.description, group.ingredients.length];
    })).toStrictEqual([['For The Crust', 2], ['Filling and Topping', 2], ['', 1]]);
  });
});
