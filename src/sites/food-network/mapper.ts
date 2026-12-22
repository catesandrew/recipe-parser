import type { IngredientParser } from '../../model/ingredient';
import {
  mapIngredients,
  mapTimes,
  mapUrl,
  type ScrapedRecipe,
} from '../mapping';
import type { FoodNetworkPage } from './extractor';

export function mapPage(
  page: FoodNetworkPage,
  parser: IngredientParser,
  url: string,
): ScrapedRecipe {
  return {
    title: page.title,
    servings: page.servings,
    image: page.image,
    ...mapIngredients(page.ingredients, parser),
    tags: page.tags,
    summaries: page.summaries,
    procedures: page.procedures,
    times: page.prepTime || page.totalTime ? mapTimes(page) : undefined,
    parsedUrl: mapUrl(url),
  };
}
