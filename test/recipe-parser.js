/*global require, describe, it */
var expect = require('chai').expect,
    RecipeParser = require('../'),
    CooksIllustratedParser = require('../lib/cooks-illustrated-parser'),
    SeriousEatsParser = require('../lib/serious-eats-parser'),
    FoodNetworkParser = require('../lib/food-network-parser'),
    MacGourmetExport = require('../lib/mac-gourmet-export'),
    cooksIllustratedScraper = require('../lib/scrub-cooks-illustrated'),
    seriousEatsScraper = require('../lib/scrub-serious-eats'),
    foodNetworkScraper = require('../lib/scrub-food-network'),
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

      expect(parser.constructor).to.equal(alias[1]);
      expect(recipeParser.getParser(alias[0])).to.not.equal(parser);
      expect(scraper).to.equal(alias[2]);
      expect(scraper.scrape).to.be.a('function');
      expect(recipeParser.getExporter(alias[0])).to.equal(undefined);
    });
  });

  it('should resolve only the exporter for mgd', function() {
    var exporter = recipeParser.getExporter('mgd');

    expect(exporter.constructor).to.equal(MacGourmetExport);
    expect(recipeParser.getExporter('mgd')).to.not.equal(exporter);
    expect(recipeParser.getParser('mgd')).to.equal(undefined);
    expect(recipeParser.getScraper('mgd')).to.equal(undefined);
  });

  it('should return undefined for unknown, miscased and missing names', function() {
    ['nope', 'SE', '', undefined].forEach(function(name) {
      expect(recipeParser.getParser(name)).to.equal(undefined);
      expect(recipeParser.getScraper(name)).to.equal(undefined);
      expect(recipeParser.getExporter(name)).to.equal(undefined);
    });
  });

  it('should keep the options it is given', function() {
    var options = { debug: true };

    expect(new RecipeParser(options).options).to.equal(options);
    expect(new RecipeParser().options).to.deep.equal({});
  });

  it('should expose util, log, package and version', function() {
    expect(Object.keys(RecipeParser)).to.deep.equal(['util', 'log', 'package', 'version']);
    expect(RecipeParser.util).to.equal(require('../lib/util'));
    expect(RecipeParser.log).to.equal(require('../lib/log'));
    expect(RecipeParser.package).to.equal(pkg);
    expect(RecipeParser.version).to.equal(pkg.version);
  });
});
