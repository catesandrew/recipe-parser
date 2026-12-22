/*!
 * recipe-parser
 * Copyright(c) 2014 Andrew Cates <catesandrwe@gmail.com>
 * MIT Licensed
 */

import pkg from '../package.json';
import CooksIllustratedParser from './cooks-illustrated-parser';
import FoodNetworkParser from './food-network-parser';
import log from './log';
import MacGourmetExport from './mac-gourmet-export';
import type { Recipe } from './model/recipe';
import type BaseRecipeParser from './parsing/base-recipe-parser';
import cooksIllustratedScraper from './scrub-cooks-illustrated';
import foodNetworkScraper from './scrub-food-network';
import seriousEatsScraper from './scrub-serious-eats';
import SeriousEatsParser from './serious-eats-parser';
import util from './util';

interface RecipeParserOptions {
  debug?: boolean;
  verbose?: boolean;
}

// The scrapers are still JavaScript. This is the type of what they export.
interface Scraper {
  scrape(
    callback: (err: Error | null, items: Recipe[]) => void,
    parser: BaseRecipeParser,
    url: string,
  ): void;
}

// Each getter returns undefined for a name it does not know.
class RecipeParser {
  static util = util;
  static log = log;
  static package = pkg;
  static version = pkg.version;

  readonly options: RecipeParserOptions;

  constructor(options?: RecipeParserOptions) {
    this.options = options || {};
  }

  getParser(name?: string): BaseRecipeParser | undefined {
    switch (name) {
      case 'se':
        return new SeriousEatsParser();
      case 'ci':
      case 'atk':
      case 'cc':
        return new CooksIllustratedParser();
      case 'fn':
        return new FoodNetworkParser();
    }
    return undefined;
  }

  getScraper(name?: string): Scraper | undefined {
    switch (name) {
      case 'se':
        return seriousEatsScraper;
      case 'ci':
      case 'atk':
      case 'cc':
        return cooksIllustratedScraper;
      case 'fn':
        return foodNetworkScraper;
    }
    return undefined;
  }

  getExporter(name?: string): MacGourmetExport | undefined {
    return name === 'mgd' ? new MacGourmetExport() : undefined;
  }
}

export = RecipeParser;
