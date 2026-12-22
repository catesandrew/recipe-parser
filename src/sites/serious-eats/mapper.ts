import type { IngredientParser } from '../../model/ingredient';
import type { RecipeTime } from '../../model/recipe';
import {
  mapIngredients,
  mapPublicationPage,
  mapUrl,
  type ScrapedRecipe,
} from '../mapping';
import type { SeriousEatsPage } from './extractor';

// Each matches an optional whole number and an optional fraction.
const hoursRe = /(\d+(?:\.\d{1,2})?(?! *\/))? *(\d+ *\/ *\d+)? *hours?.*$/;
const minutesRe = /(\d+(?:\.\d{1,2})?(?! *\/))? *(\d+ *\/ *\d+)? *minutes?.*$/;

// '1 1/2 hours 5 minutes' --> 95
function parseMinutes(text: string): number {
  const units: [RegExp, number][] = [
    [hoursRe, 60],
    [minutesRe, 1],
  ];
  let minutes = 0;

  for (const [re, multiplier] of units) {
    const [, whole, part] = text.match(re) || [];
    if (whole) {
      minutes += Math.trunc(Number(whole) * multiplier);
    }
    if (part) {
      const [numerator, denominator] = part.split('/').map(Number);
      minutes += Math.trunc((numerator / denominator) * multiplier);
    }
  }
  return minutes;
}

function mapTime(text: string | undefined, kind: number): RecipeTime[] {
  if (text === undefined) return [];
  const minutes = parseMinutes(text);
  return [{ kind, hours: Math.floor(minutes / 60), minutes: minutes % 60 }];
}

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
    // MacGourmet's kinds: 9 is prep, 30 is total.
    times: [...mapTime(page.prepTime, 9), ...mapTime(page.totalTime, 30)],
    tags: page.tags,
    parsedUrl,
    publicationPage: mapPublicationPage(parsedUrl, page.datePublished),
  };
}
