import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var recipeParser = require('../'),
    CooksIllustratedParser = require('../dist/cooks-illustrated-parser'),
    SeriousEatsParser = require('../dist/serious-eats-parser'),
    FoodNetworkParser = require('../dist/food-network-parser'),
    MacGourmetExport = require('../dist/mac-gourmet-export'),
    cooksIllustratedScraper = require('../dist/scrub-cooks-illustrated'),
    seriousEatsScraper = require('../dist/scrub-serious-eats'),
    foodNetworkScraper = require('../dist/scrub-food-network'),
    GenericParser = require('../dist/sites/jsonld/parser'),
    genericScraper = require('../dist/sites/jsonld/scrape'),
    pkg = require('../package.json');

var UnknownIdError = recipeParser.UnknownIdError;

describe('public api', function() {
  var aliases = [
    ['se', SeriousEatsParser, seriousEatsScraper],
    ['ci', CooksIllustratedParser, cooksIllustratedScraper],
    ['atk', CooksIllustratedParser, cooksIllustratedScraper],
    ['cc', CooksIllustratedParser, cooksIllustratedScraper],
    ['fn', FoodNetworkParser, foodNetworkScraper],
    ['generic', GenericParser, genericScraper]
  ];

  aliases.forEach(function(alias) {
    it('should resolve parser and scraper for ' + alias[0], function() {
      var parser = recipeParser.getParser(alias[0]),
          scraper = recipeParser.getScraper(alias[0]);

      expect(parser.constructor).toBe(alias[1]);
      expect(recipeParser.getParser(alias[0])).not.toBe(parser);
      expect(scraper).toBe(alias[2]);
      expect(scraper.scrape).toBeTypeOf('function');
      expect(function() { recipeParser.getExporter(alias[0]); }).toThrow(UnknownIdError);
    });
  });

  it('should resolve only the exporter for mgd', function() {
    var exporter = recipeParser.getExporter('mgd');

    expect(exporter.constructor).toBe(MacGourmetExport);
    expect(recipeParser.getExporter('mgd')).not.toBe(exporter);
    expect(function() { recipeParser.getParser('mgd'); }).toThrow(UnknownIdError);
    expect(function() { recipeParser.getScraper('mgd'); }).toThrow(UnknownIdError);
  });

  it('should throw for unknown, miscased and missing names', function() {
    ['nope', 'SE', '', undefined, 'constructor'].forEach(function(name) {
      expect(function() { recipeParser.getParser(name); }).toThrow(UnknownIdError);
      expect(function() { recipeParser.getScraper(name); }).toThrow(UnknownIdError);
      expect(function() { recipeParser.getExporter(name); }).toThrow(UnknownIdError);
      expect(function() { recipeParser.parseIngredient(name, '1 cup sugar'); }).toThrow(UnknownIdError);
    });
  });

  it('should describe the unknown name in the error', function() {
    var error;

    try { recipeParser.getParser('nope'); } catch (e) { error = e; }
    expect(error).toBeInstanceOf(Error);
    expect([error.name, error.kind, error.id, error.message])
      .toStrictEqual(['UnknownIdError', 'site', 'nope', "unknown site 'nope'"]);
  });

  it('should parse an ingredient like the parser of the site', function() {
    var line = '2 limes, cut into wedges';

    expect(recipeParser.parseIngredient('se', line))
      .toStrictEqual({ quantity: '2', description: 'limes', direction: 'cut into wedges' });
    expect(recipeParser.parseIngredient('se', line))
      .toStrictEqual(recipeParser.getParser('se').parseIngredient(line));
  });

  it('should export only the documented names', function() {
    // The names with `normalize` and `convert` turn the strings of the parsers into
    // numbers. They are separate functions so that `parseIngredient` returns what it
    // always did. `buildShoppingList` and `recommend` are the features that use them.
    expect(Object.keys(recipeParser).sort()).toStrictEqual([
      'UnknownIdError', 'buildShoppingList', 'convertQuantity', 'getExporter', 'getParser',
      'getScraper', 'normalizeIngredient', 'normalizeQuantity', 'parseIngredient', 'recommend',
      // A caller with only a URL needs the scraper, and the id to get its parser.
      'scraperForUrl', 'siteForUrl',
      'version'
    ]);
    expect(recipeParser.version).toBe(pkg.version);
  });
});
