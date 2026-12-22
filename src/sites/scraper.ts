import type { IngredientParser } from '../model/ingredient';
import { decodePage, fetchBytes, type FetchOptions } from '../util/fetch';
import type { ScrapedRecipe } from './mapping';
import { reportRecipe } from './report';

/** Reads a recipe from a page of one site. */
export interface Scraper {
  /**
   * Fetch a page and read its recipe. Rejects when the page cannot be fetched, or
   * `url` is not an http or https URL. The list is empty when the `generic`
   * scraper finds no recipe.
   */
  scrape(
    url: string,
    parser: IngredientParser,
    options?: FetchOptions,
  ): Promise<ScrapedRecipe[]>;
}

export function createScraper<Page>(
  extract: (html: string) => Page,
  map: (
    page: Page,
    parser: IngredientParser,
    url: string,
  ) => ScrapedRecipe | undefined,
): Scraper {
  return {
    async scrape(url, parser, options) {
      const { bytes, contentType } = await fetchBytes(url, options);
      const recipe = map(extract(decodePage(bytes, contentType)), parser, url);
      if (!recipe) return [];
      reportRecipe(recipe);
      return [recipe];
    },
  };
}
