import type { IngredientParser } from '../model/ingredient';
import { type Fetch, fetchOk } from '../util/fetch';
import type { ScrapedRecipe } from './mapping';
import { reportRecipe } from './report';

/** Reads a recipe from a page of one site. */
export interface Scraper {
  /**
   * Fetch a page and read its recipe. Rejects when the page cannot be fetched.
   * `options.fetch` replaces the global `fetch`.
   */
  scrape(
    url: string,
    parser: IngredientParser,
    options?: { fetch?: Fetch },
  ): Promise<ScrapedRecipe[]>;
}

export function createScraper<Page>(
  extract: (html: string) => Page,
  map: (page: Page, parser: IngredientParser, url: string) => ScrapedRecipe,
): Scraper {
  return {
    async scrape(url, parser, { fetch = globalThis.fetch } = {}) {
      const response = await fetchOk(url, fetch);
      const recipe = map(extract(await response.text()), parser, url);
      reportRecipe(recipe);
      return [recipe];
    },
  };
}
