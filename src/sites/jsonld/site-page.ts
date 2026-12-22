import { substituteFraction } from '../../parsing/fractions';
import { type ExtractedImage, type IngredientLine, prettify } from '../page';
import type { JsonLdPage } from './extractor';
import type { Duration } from './values';

/** What the scraper of a single site takes from the JSON-LD of a page. */
export interface SitePage {
  title?: string;
  servings?: string;
  image: ExtractedImage;
  summaries: string[];
  ingredients: IngredientLine[];
  procedures: { header?: string; text: string; image: ExtractedImage }[];
  prepTime?: Duration;
  totalTime?: Duration;
  tags: string[];
}

const toImage = (src?: string): ExtractedImage => (src ? { src } : {});

export function toSitePage(page: JsonLdPage): SitePage {
  return {
    title: page.title,
    servings: page.servings && substituteFraction(page.servings),
    image: toImage(page.image),
    summaries: page.summaries.map(prettify),
    ingredients: page.ingredients,
    procedures: page.procedures.map(({ header, text, image }) => ({
      header,
      text: prettify(text),
      image: toImage(image),
    })),
    prepTime: page.prepTime,
    totalTime: page.totalTime,
    tags: page.keywords,
  };
}
