import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var fs = require('fs'),
    path = require('path'),
    recipeParser = require('../'),
    goldens = require('./golden/regen-jsonld');

// Offline only: every scrape gets a stub `fetch`.
var scrape = function(json, parser) {
  var html = '<script type="application/ld+json">' + JSON.stringify(Object.assign({ '@type': 'Recipe' }, json)) + '</script>';
  return recipeParser.getScraper('generic').scrape(
    'http://example.com/a/recipe?ref=1',
    parser || recipeParser.getParser('generic'),
    { fetch: async function() { return new Response(html); } }
  );
};

describe('generic scraper', function() {
  goldens.names.forEach(function(name) {
    it('should match the golden of ' + name, async function() {
      var file = path.join(import.meta.dirname, 'golden', 'jsonld', name + '.json'),
          json = await goldens.capture(name);

      expect(json).toBe(fs.readFileSync(file, 'utf8'));
      // Every ingredient line has a result with a description.
      JSON.parse(json).forEach(function(recipe) {
        expect(recipe.saveIngredients).not.toHaveLength(0);
        recipe.saveIngredients.forEach(function(saved) {
          expect(JSON.stringify(Object.values(saved)[0])).toContain('"description":');
        });
      });
    });
  });

  it('should have a golden for each of at least 23 fixtures', function() {
    expect(goldens.names.length).toBeGreaterThanOrEqual(23);
  });

  it('should return no recipe for a page without one', async function() {
    expect(await scrape({ '@type': 'Article', name: 'News' })).toStrictEqual([]);
  });

  it('should resolve addresses, and leave out what cannot be fetched', async function() {
    var recipe = (await scrape({
      name: 'Test',
      image: '../soup.jpg',
      video: { contentUrl: '//video.example.com/1.mp4' },
      recipeInstructions: ['javascript:alert(1)', 'data:image/png;base64,AA', 'file:///etc/passwd', 'http://['].map(function(url) {
        return { '@type': 'HowToStep', text: 'Mix.', image: url };
      })
    }))[0];

    expect(recipe.image).toStrictEqual({ src: 'http://example.com/soup.jpg' });
    expect(recipe.videoUrl).toBe('http://video.example.com/1.mp4');
    expect(recipe.procedures.map(function(step) { return step.image; }))
      .toStrictEqual([undefined, undefined, undefined, undefined]);
  });

  it('should map categories, the course and the tags', async function() {
    var recipe = (await scrape({ name: 'Test', recipeCategory: 'soup, Main Course, Brand New', recipeCuisine: 'Thai', keywords: ['Soup', 'thai'] }))[0];

    expect(recipe.categories).toStrictEqual([{ id: 22, name: 'Soups' }]);
    expect(recipe.course).toStrictEqual({ id: 2, name: 'Main' });
    expect(recipe.tags).toStrictEqual(['Soup', 'thai', 'Main Course', 'Brand New']);
  });

  it('should make notes of the tips between the steps', async function() {
    var recipe = (await scrape({
      name: 'Test',
      recipeInstructions: [
        { '@type': 'HowToSection', name: 'Dough', itemListElement: [
          { '@type': 'HowToTip', text: 'Chill the bowl.' },
          { '@type': 'HowToStep', text: 'Mix.' }
        ] },
        { '@type': 'HowToStep', text: 'Bake.' },
        { '@type': 'HowToTip', text: 'Freezes well.' }
      ]
    }))[0];

    expect(recipe.procedures.map(function(step) { return [step.header, step.text]; }))
      .toStrictEqual([['Dough', 'Mix.'], [undefined, 'Bake.']]);
    expect(recipe.notes).toStrictEqual([{ text: 'Chill the bowl.' }, { text: 'Freezes well.' }]);
  });

  it('should cut the colon at the end of the name of a step', async function() {
    var recipe = (await scrape({
      name: 'Test',
      recipeInstructions: [{ '@type': 'HowToStep', name: 'Part 2: Shape the buns: ', text: 'Roll.' }]
    }))[0];

    expect(recipe.procedures[0].header).toBe('Part 2: Shape the buns');
  });

  ['main-dish', 'Main_Dish', 'MAIN DISH', 'main - dish', ' main-course '].forEach(function(category) {
    it('should map the category ' + JSON.stringify(category) + ' to a course', async function() {
      var recipe = (await scrape({ name: 'Test', recipeCategory: category }))[0];

      expect(recipe.course).toStrictEqual({ id: 2, name: 'Main' });
    });
  });

  it('should keep the lines that a parser throws on', async function() {
    var parser = recipeParser.getParser('generic');
    var recipe = (await scrape(
      { name: 'Test', recipeIngredient: ['1 cup sugar', 'bad line', '2 limes'] },
      {
        parseIngredient: function(text) {
          if (text === 'bad line') { throw new TypeError('Cannot parse'); }
          return parser.parseIngredient(text);
        }
      }
    ))[0];

    expect(recipe.ingredients).toStrictEqual([
      { quantity: '1', measurement: 'cup', description: 'sugar' },
      { description: 'bad line' },
      { quantity: '2', description: 'limes' }
    ]);
  });

  it('should make a recipe that can be exported', async function() {
    var recipe = JSON.parse(await goldens.capture('howto-sections'))[0],
        exported = recipeParser.getExporter('mgd').exportRecipe(recipe, 'Example');

    expect(exported.NAME).toBe('Layer Cake');
    expect(exported.URL).toBe('https://example.com/recipes/howto-sections');
  });
});

describe('choosing a scraper by URL', function() {
  [
    ['https://www.seriouseats.com/chili', 'se'],
    ['http://seriouseats.com', 'se'],
    ['https://WWW.FoodNetwork.com./recipes/pie', 'fn'],
    ['https://www.cooksillustrated.com/recipes/1', 'ci'],
    ['https://www.americastestkitchen.com/recipes/1', 'atk'],
    ['https://www.cookscountry.com/recipes/1', 'cc'],
    ['https://example.com/recipe', 'generic'],
    ['https://notseriouseats.com/', 'generic'],
    ['https://seriouseats.com.example.com/', 'generic'],
    ['https://example.com/?u=https://seriouseats.com/', 'generic'],
    ['not a url', 'generic'],
    ['', 'generic']
  ].forEach(function(item) {
    it('should choose ' + item[1] + ' for ' + JSON.stringify(item[0]), function() {
      expect(recipeParser.siteForUrl(item[0])).toBe(item[1]);
      expect(recipeParser.scraperForUrl(item[0])).toBe(recipeParser.getScraper(item[1]));
    });
  });
});
