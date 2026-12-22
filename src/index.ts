/*!
 * recipe-parser
 * Copyright(c) 2014 Andrew Cates <catesandrew@gmail.com>
 * MIT Licensed
 */

import CooksIllustratedParser from './cooks-illustrated-parser';
import FoodNetworkParser from './food-network-parser';
import MacGourmetExport from './mac-gourmet-export';
import type { IngredientParser, ParsedIngredient } from './model/ingredient';
import type { Recipe } from './model/recipe';
import cooksIllustratedScraper from './scrub-cooks-illustrated';
import foodNetworkScraper from './scrub-food-network';
import seriousEatsScraper from './scrub-serious-eats';
import SeriousEatsParser from './serious-eats-parser';
import { siteForUrl } from './sites/hosts';
import GenericParser from './sites/jsonld/parser';
import genericScraper from './sites/jsonld/scrape';
import type { Scraper } from './sites/scraper';

export type {
  Ingredient,
  IngredientGroup,
  IngredientParser,
  ParsedIngredient,
} from './model/ingredient';
export type {
  Category,
  IngredientNode,
  IngredientSection,
  Note,
  ParsedUrl,
  Procedure,
  Recipe,
  RecipeTime,
} from './model/recipe';
export {
  normalizeIngredient,
  type NormalizedQuantity,
  normalizeQuantity,
} from './model/quantity';
export {
  type Amount,
  convertQuantity,
  type Unit,
  type UnitKind,
} from './parsing/units';
export {
  type MissingIngredient,
  recommend,
  type Recommendation,
  type RecommendOptions,
} from './recommend/recommend';
export type { Aisle } from './shopping/aisles';
export {
  buildShoppingList,
  type Quantity,
  type ShoppingAisle,
  type ShoppingIngredient,
  type ShoppingItem,
  type ShoppingList,
  type ShoppingListOptions,
  type ShoppingRecipe,
  type ShoppingSection,
} from './shopping/shopping-list';
export { siteForUrl } from './sites/hosts';
export type { Nutrition, Rating } from './sites/jsonld/extractor';
export type { ScrapedRecipe } from './sites/mapping';
export type { Scraper } from './sites/scraper';
export type {
  Fetch,
  FetchOptions,
  FetchResponse,
  FetchSignal,
} from './util/fetch';
export type { RecipeImage } from './util/images';

/**
 * A supported site:
 *
 * - `se`: Serious Eats
 * - `ci`, `atk`, `cc`: Cook's Illustrated, America's Test Kitchen and Cook's
 *   Country, which share one parser and one scraper
 * - `fn`: Food Network. Its parser handles some lines poorly. See the known issues in
 *   CHANGELOG.md.
 * - `generic`: any other site. Its scraper reads the schema.org `Recipe` in the
 *   JSON-LD of a page, or else in its microdata.
 */
export type SiteId = 'se' | 'ci' | 'atk' | 'cc' | 'fn' | 'generic';

/** A supported export format. `mgd` is MacGourmet Deluxe. */
export type ExporterId = 'mgd';

/** Converts a recipe to the object that another application imports. */
export interface Exporter {
  /** `source` is the name of the publication, such as `Serious Eats`. */
  exportRecipe(recipe: Recipe, source: string): Record<string, unknown>;
}

/** Thrown for a site or exporter id that does not exist. */
export class UnknownIdError extends Error {
  override readonly name = 'UnknownIdError';

  constructor(
    /** What was looked up. */
    readonly kind: 'site' | 'exporter',
    /** The id that was not found. */
    readonly id: string,
  ) {
    super(`unknown ${kind} '${id}'`);
  }
}

// Set from package.json by tsup.config.mjs.
declare const __VERSION__: string;

/** The version of this package. */
export const version: string = __VERSION__;

/**
 * Create the ingredient parser of a site.
 *
 * @throws {@link UnknownIdError} if `site` is not a {@link SiteId}.
 */
export function getParser(site: SiteId): IngredientParser {
  switch (site) {
    case 'se':
      return new SeriousEatsParser();
    case 'ci':
    case 'atk':
    case 'cc':
      return new CooksIllustratedParser();
    case 'fn':
      return new FoodNetworkParser();
    case 'generic':
      return new GenericParser();
    default:
      throw new UnknownIdError('site', site);
  }
}

/**
 * Get the scraper of a site.
 *
 * @experimental The scrapers of the sites were checked on one page per site at most.
 * See docs/scraper-status.md in the repository.
 * @throws {@link UnknownIdError} if `site` is not a {@link SiteId}.
 */
export function getScraper(site: SiteId): Scraper {
  switch (site) {
    case 'se':
      return seriousEatsScraper;
    case 'ci':
    case 'atk':
    case 'cc':
      return cooksIllustratedScraper;
    case 'fn':
      return foodNetworkScraper;
    case 'generic':
      return genericScraper;
    default:
      throw new UnknownIdError('site', site);
  }
}

/**
 * Get the scraper for a page: the one of its site, or else the `generic` one.
 *
 * @experimental See {@link getScraper}.
 */
export function scraperForUrl(url: string): Scraper {
  return getScraper(siteForUrl(url));
}

/**
 * Create an exporter.
 *
 * @throws {@link UnknownIdError} if `name` is not an {@link ExporterId}.
 */
export function getExporter(name: ExporterId): Exporter {
  switch (name) {
    case 'mgd':
      return new MacGourmetExport();
    default:
      throw new UnknownIdError('exporter', name);
  }
}

/**
 * Parse one ingredient line with the rules of a site.
 *
 * @example
 * ```ts
 * parseIngredient('se', '2 limes, cut into wedges');
 * // { quantity: '2', description: 'limes', direction: 'cut into wedges' }
 * ```
 *
 * @throws {@link UnknownIdError} if `site` is not a {@link SiteId}.
 * @throws TypeError on some lines. See the known issues in CHANGELOG.md.
 */
export function parseIngredient(site: SiteId, text: string): ParsedIngredient {
  return getParser(site).parseIngredient(text);
}
