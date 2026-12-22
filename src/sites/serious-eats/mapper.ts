import type { IngredientParser } from '../../model/ingredient';
import {
  mapIngredients,
  mapPublicationPage,
  mapTimes,
  mapUrl,
  type ScrapedRecipe,
} from '../mapping';
import type { SeriousEatsPage } from './extractor';

export function mapPage(
  page: SeriousEatsPage,
  parser: IngredientParser,
  url: string,
): ScrapedRecipe {
  const parsedUrl = mapUrl(url);

  return {
    title: page.title,
    datePublished: page.datePublished,
    servings: page.servings,
    image: page.image,
    summaries: page.summaries,
    ...mapIngredients(page.ingredients, parser, { skipBlank: true }),
    procedures: page.procedures,
    notes: [],
    times: mapTimes(page),
    tags: page.tags,
    parsedUrl,
    publicationPage: mapPublicationPage(parsedUrl, page.datePublished),
  };
}
