import type BaseRecipeParser from '../parsing/base-recipe-parser';
import type { IngredientParser, ScrapedRecipe } from './mapping';
import { reportRecipe } from './report';

export type Fetch = (url: string) => Promise<Response>;

export interface Scraper {
  // Rejects when the page cannot be fetched.
  scrape(
    url: string,
    parser: BaseRecipeParser,
    options?: { fetch?: Fetch },
  ): Promise<ScrapedRecipe[]>;
}

export function createScraper<Page>(
  extract: (html: string) => Page,
  map: (page: Page, parser: IngredientParser, url: string) => ScrapedRecipe,
): Scraper {
  return {
    async scrape(url, parser, { fetch = globalThis.fetch } = {}) {
      const response = await fetch(url);
      if (!response.ok) {
        throw new Error(`${url} returned status ${response.status}`);
      }

      const recipe = map(extract(await response.text()), parser, url);
      reportRecipe(recipe);
      return [recipe];
    },
  };
}
