import type { CheerioAPI } from 'cheerio';
import { decode } from '../parsing/entities';
import { compact, trim } from '../util/collections';
import type { ExtractedImage } from './page';

/** The fields of a schema.org `Recipe` that the extractors use. */
export interface JsonLdRecipe {
  title?: string;
  datePublished?: string; // '2026-12-16'
  description?: string;
  servings?: string;
  image: ExtractedImage;
  ingredients: string[];
  steps: string[];
  prepTime?: string; // '1 hour 5 minutes'
  totalTime?: string;
  tags: string[];
}

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null;
}

function toText(value: unknown): string | undefined {
  return typeof value === 'string' ? trim(decode(value)) : undefined;
}

function toList(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [value];
}

function parseBlock(json: string): unknown[] {
  try {
    return toList(JSON.parse(json));
  } catch {
    return [];
  }
}

// Some sites write zero years and months: P0Y0M0DT1H5M0.000S
const durationRe =
  /^P(?:0+Y)?(?:0+M)?(?:(\d{1,6})W)?(?:(\d{1,6}(?:\.\d+)?)D)?(?:T(?:(\d{1,6}(?:\.\d+)?)H)?(?:(\d{1,6}(?:\.\d+)?)M)?(?:(\d{1,6}(?:\.\d+)?)S)?)?$/;

// 'PT1H5M', 'PT65M' or 'PT3900S' --> '1 hour 5 minutes'. A week is 7 days.
function formatDuration(value: unknown): string | undefined {
  const [weeks, days, hours, minutes, seconds] = (
    toText(value)?.match(durationRe) ?? []
  )
    .slice(1)
    .map((part: string | undefined) => Number(part ?? 0));
  const total = Math.round(
    ((weeks * 7 + days) * 24 + hours) * 60 + minutes + seconds / 60,
  );
  const units: [number, string][] = [
    [Math.floor(total / 60), 'hour'],
    [total % 60, 'minute'],
  ];
  const parts = units
    .filter(([amount]) => amount > 0)
    .map(([amount, unit]) => `${amount} ${unit}${amount === 1 ? '' : 's'}`);
  return parts.length ? parts.join(' ') : undefined;
}

// Reads the shapes listed in docs/scraper-status.md: a `Recipe` at the top level,
// with images that are `ImageObject`s and instructions that are `HowToStep`s.
export function readJsonLdRecipe($: CheerioAPI): JsonLdRecipe | undefined {
  const recipes = $('script[type="application/ld+json"]')
    .toArray()
    .flatMap((script) => parseBlock($(script).html() ?? ''))
    .filter(isObject)
    .filter((item) => toList(item['@type']).includes('Recipe'))
    .map(readRecipe);
  // A card that links to another recipe can come first, without its contents.
  return (
    recipes.find(({ ingredients, steps }) => ingredients[0] ?? steps[0]) ??
    recipes[0]
  );
}

function readRecipe(recipe: JsonObject): JsonLdRecipe {
  const image = toList(recipe.image).find(isObject);
  const steps = toList(recipe.recipeInstructions).filter(isObject);

  return {
    title: toText(recipe.name),
    datePublished: toText(recipe.datePublished)?.split('T')[0],
    description: toText(recipe.description),
    servings: toText(recipe.recipeYield),
    image: image ? { src: toText(image.url) } : {},
    ingredients: compact(toList(recipe.recipeIngredient).map(toText)),
    steps: compact(steps.map((step) => toText(step.text))),
    prepTime: formatDuration(recipe.prepTime),
    totalTime: formatDuration(recipe.totalTime),
    tags: compact((toText(recipe.keywords) ?? '').split(',').map(trim)),
  };
}
