import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var fs = require('fs'),
    path = require('path'),
    RecipeParser = require('../');

// Offline only: every scrape gets a stub `fetch`. fixtures/<site>.html is
// hand-made, and fixtures/<site>.json is what the extractor returns for it.
//
// Suspected bugs in the shared text helpers, frozen in these files: `&frac12;`
// decodes to œ, and '325 degrees for' becomes '325°For'.
RecipeParser.log.muted = true;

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
    // The parser throws on the first ingredient, so only its heading is kept.
    recipe: { saveIngredients: 0, ingredients: 1, categories: 0 }
  }
};

var read = function(name) {
  return fs.readFileSync(path.join(import.meta.dirname, 'fixtures', name), 'utf8');
};

var normalize = function(value) {
  return JSON.parse(JSON.stringify(value));
};

var scrape = function(name, response, parser) {
  var recipeParser = new RecipeParser(),
      id = sites[name].parser,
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
      var page = normalize(extract(html)),
          counts = sites[name].counts;

      Object.keys(counts).forEach(function(field) {
        var items = field === 'headings' ?
          page.ingredients.filter(function(line) { return 'heading' in line; }) :
          page[field];
        expect(items, field).toHaveLength(counts[field]);
      });
      expect(page).toStrictEqual(JSON.parse(read(name + '.json')));
    });

    it('should extract an empty page', function() {
      var page = extract('');

      expect(page.title).toBe(undefined);
      expect(page.image).toStrictEqual({});
      expect(page.ingredients).toStrictEqual([]);
    });

    it('should map the fixture to a recipe', async function() {
      var recipe = await scrape(name, new Response(html)),
          counts = sites[name].recipe;

      Object.keys(counts).forEach(function(field) {
        expect(recipe[field], field).toHaveLength(counts[field]);
      });
      expect(recipe.title).toBe(JSON.parse(read(name + '.json')).title);
      expect(new RecipeParser().getExporter('mgd').exportRecipe(recipe, '').URL)
        .toBe('http://example.com/recipe');
    });

    it('should reject when the request fails', async function() {
      var failure = new Error('offline'),
          recipeParser = new RecipeParser(),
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

  it('should trim and decode the food network tags', async function() {
    var recipe = await scrape('food-network', new Response(read('food-network.html')));

    expect(recipe.tags).toStrictEqual(['Pie', 'Mac & Cheese', 'Thanksgiving']);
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
