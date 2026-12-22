import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var RecipeParser = require('../'),
    CooksIllustratedParser = require('../dist/cooks-illustrated-parser'),
    SeriousEatsParser = require('../dist/serious-eats-parser'),
    FoodNetworkParser = require('../dist/food-network-parser'),
    MacGourmetExport = require('../dist/mac-gourmet-export'),
    cooksIllustratedScraper = require('../dist/scrub-cooks-illustrated'),
    seriousEatsScraper = require('../dist/scrub-serious-eats'),
    foodNetworkScraper = require('../dist/scrub-food-network'),
    pkg = require('../package.json');

describe('RecipeParser factory', function() {
  var recipeParser = new RecipeParser(),
      aliases = [
        ['se', SeriousEatsParser, seriousEatsScraper],
        ['ci', CooksIllustratedParser, cooksIllustratedScraper],
        ['atk', CooksIllustratedParser, cooksIllustratedScraper],
        ['cc', CooksIllustratedParser, cooksIllustratedScraper],
        ['fn', FoodNetworkParser, foodNetworkScraper]
      ];

  aliases.forEach(function(alias) {
    it('should resolve parser and scraper for ' + alias[0], function() {
      var parser = recipeParser.getParser(alias[0]),
          scraper = recipeParser.getScraper(alias[0]);

      expect(parser.constructor).toBe(alias[1]);
      expect(recipeParser.getParser(alias[0])).not.toBe(parser);
      expect(scraper).toBe(alias[2]);
      expect(scraper.scrape).toBeTypeOf('function');
      expect(recipeParser.getExporter(alias[0])).toBe(undefined);
    });
  });

  it('should resolve only the exporter for mgd', function() {
    var exporter = recipeParser.getExporter('mgd');

    expect(exporter.constructor).toBe(MacGourmetExport);
    expect(recipeParser.getExporter('mgd')).not.toBe(exporter);
    expect(recipeParser.getParser('mgd')).toBe(undefined);
    expect(recipeParser.getScraper('mgd')).toBe(undefined);
  });

  it('should return undefined for unknown, miscased and missing names', function() {
    ['nope', 'SE', '', undefined].forEach(function(name) {
      expect(recipeParser.getParser(name)).toBe(undefined);
      expect(recipeParser.getScraper(name)).toBe(undefined);
      expect(recipeParser.getExporter(name)).toBe(undefined);
    });
  });

  it('should keep the options it is given', function() {
    var options = { debug: true };

    expect(new RecipeParser(options).options).toBe(options);
    expect(new RecipeParser().options).toStrictEqual({});
  });

  it('should expose util, log, package and version', function() {
    expect(Object.keys(RecipeParser)).toStrictEqual(['util', 'log', 'package', 'version']);
    expect(RecipeParser.util).toBe(require('../dist/util'));
    expect(RecipeParser.log).toBe(require('../dist/log'));
    expect(RecipeParser.package).toBe(pkg);
    expect(RecipeParser.version).toBe(pkg.version);
  });
});
