import type { IngredientParser } from '../../model/ingredient';
import { mapIngredients, mapUrl, type ScrapedRecipe } from '../mapping';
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
    parsedUrl: mapUrl(url),
  };
}
