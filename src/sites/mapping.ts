import { format, parse } from 'node:url';
import CategoryClassifier from '../category-classifier';
import log from '../log';
import { constants } from '../mac-gourmet-constants';
import type {
  Ingredient,
  IngredientParser,
  ParsedIngredient,
} from '../model/ingredient';
import type {
  Category,
  IngredientNode,
  IngredientSection,
  Recipe,
  RecipeTime,
} from '../model/recipe';
import {
  hasJoinedUnclearAmount,
  isUnclearAmount,
  rewriteAmounts,
} from '../parsing/amounts';
import type { Nutrition, Rating } from './jsonld/extractor';
import type { Duration } from './jsonld/values';
import type { IngredientLine } from './page';

/** A recipe, plus what only the CLI and the report use. */
export interface ScrapedRecipe extends Recipe {
  datePublished?: string;
  /** `PT1H20M` */
  totalTime?: string;
  /** Each ingredient line and its result. */
  saveIngredients: Record<string, ParsedIngredient>[];

  // Only the `generic` scraper sets these.
  authors?: string[];
  /** `PT45M` */
  cookTime?: string;
  videoUrl?: string;
  nutrition?: Nutrition;
  rating?: Rating;
}

const classifier = new CategoryClassifier();
const categoryIds: Readonly<Record<string, number>> = constants.CATEGORIES;

export function toCategory(name: string): Category {
  return { id: categoryIds[name], name };
}

// The plain ingredients in a tree of sections and lists.
function flatten(node: IngredientNode): Ingredient[] {
  if (Array.isArray(node)) return node.flatMap(flatten);
  return node.isDivider ? flatten(node.ingredients) : [node];
}

function isBlank(ingredient?: Ingredient): boolean {
  return !Object.values(ingredient || {}).some(Boolean);
}

export function mapIngredients(
  lines: readonly IngredientLine[],
  parser: IngredientParser,
  { skipBlank = false } = {},
): Pick<ScrapedRecipe, 'ingredients' | 'saveIngredients'> & {
  categories: Category[];
} {
  const ingredients: IngredientNode[] = [];
  const saveIngredients: ScrapedRecipe['saveIngredients'] = [];
  const descriptions: string[] = [];
  let list = ingredients;

  // A line that the parser throws on ends the list. The recipe keeps the lines
  // before it.
  try {
    for (const line of lines) {
      if ('heading' in line) {
        const section: IngredientSection = {
          description: line.heading,
          isDivider: true,
          ingredients: [],
        };
        ingredients.push(section);
        list = section.ingredients;
        continue;
      }

      const parsed = parser.parseIngredient(line.text);
      saveIngredients.push({ [line.text]: parsed });

      const flat = flatten(parsed);
      for (const { description } of flat) {
        if (description) descriptions.push(description);
      }
      if (!skipBlank || !isBlank(flat.at(-1))) {
        list.push(parsed);
      }
    }
  } catch (err) {
    log.errorlns(err);
  }

  return {
    ingredients,
    saveIngredients,
    categories: classifier
      .guessCategories(descriptions)
      .map(({ id }) => toCategory(id)),
  };
}

// Each matches an optional whole number and an optional fraction. A whole number, a
// numerator and a denominator have at most 15 digits, which a JavaScript number holds
// exactly. Without a limit, the time to match grows with the cube of the digits. Of a
// longer number before the unit, only the last 15 digits count. No match starts
// with more than 15 digits, so `(?!\d{16})` skips the rest of a long number quickly.
const hoursRe =
  /(?!\d{16})(\d{1,15}(?:\.\d+)?(?!\d| ?\/))? ?(\d{1,15} ?\/ ?\d{1,15})? ?hours?/;
const minutesRe =
  /(?!\d{16})(\d{1,15}(?:\.\d+)?(?!\d| ?\/))? ?(\d{1,15} ?\/ ?\d{1,15})? ?minutes?/;
const lineBreakRe = /[\n\r\u2028\u2029]/;

// '1 1/2 hours 5 minutes' --> 95
function parseMinutes(text: string): number {
  const units: [RegExp, number][] = [
    [hoursRe, 60],
    [minutesRe, 1],
  ];
  // Only the last line counts. Single spaces keep the patterns fast.
  const line = (text.split(lineBreakRe).pop() ?? '').replace(/ +/g, ' ');
  let minutes = 0;

  for (const [re, multiplier] of units) {
    const [, whole, part] = line.match(re) || [];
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

// What makes a text more than one time, in any case: a second unit, or a number in words.
const timeUnitRe =
  /hour|minute|(?<!\p{L})(?:h|hrs?|m|mins?|s|secs?|seconds?|days?|nights?|overnight|weeks?|months?)(?!\p{L})/giu;
const numberWordRe =
  /(?<!\p{L})(?:one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty|thirty|forty|fifty|sixty|ninety|half|quarters?|couple|few|several|dozen)(?!\p{L})/iu;
// The amount and the unit of a text without any other number: 'Prep: 1½ hours, chilled'
const onlyTimeRe =
  /^[^\d¼-¾⅐-⅞]*(?<![\p{L}.,/⁄])([\d¼-¾⅐-⅞](?:[\d¼-¾⅐-⅞ .,/⁄-]|and )*) (hours?|minutes?)(?!\p{L})[^\d¼-¾⅐-⅞\n\r\u2028\u2029]*$/u;
const oneAmountRe = /^(?:(?:\d+ )?\d+ ?\/ ?\d+|\d+(?:\.\d+)?) [hm]/;

// '1½ hours' --> 90, and NaN for '1.5/2 hours', which is not clear. The amounts are read like
// those of ingredients, but only in a text that is one time. With more, as in `90 minutes (1½
// hours)` or `45 minutes to 1½ hours`, a newly read amount would be added to the others. So
// `parseMinutes` reads those as if this function did not exist. Do not add shapes to it.
function parseOnlyTime(text: string): number | undefined {
  const [, amount, unit] = onlyTimeRe.exec(text.replace(/ +/g, ' ')) ?? [];
  if (
    !amount ||
    text.match(timeUnitRe)?.length !== 1 ||
    numberWordRe.test(text)
  ) {
    return undefined;
  }
  const time = `${amount} ${unit}`;
  if (isUnclearAmount(time) || hasJoinedUnclearAmount(time)) return NaN;
  const rewritten = rewriteAmounts(time).replaceAll('⁄', '/');
  return oneAmountRe.test(rewritten) ? parseMinutes(rewritten) : undefined;
}

function mapTime(
  time: string | Duration | undefined,
  kind: number,
): RecipeTime[] {
  if (time === undefined) return [];
  const minutes =
    typeof time === 'string'
      ? (parseOnlyTime(time) ?? parseMinutes(time))
      : time.minutes;
  // '1/0 hours', '1.5/2 hours'
  if (!Number.isFinite(minutes)) return [];
  return [{ kind, hours: Math.floor(minutes / 60), minutes: minutes % 60 }];
}

export function mapTimes(page: {
  prepTime?: string | Duration;
  totalTime?: string | Duration;
}): RecipeTime[] {
  // MacGourmet's kinds: 9 is prep, 30 is total.
  return [...mapTime(page.prepTime, 9), ...mapTime(page.totalTime, 30)];
}

// The page address. `format` leaves out the query string.
export function mapUrl(url: string): Recipe['parsedUrl'] {
  return { ...parse(url), query: undefined, search: undefined };
}

export function mapPublicationPage(
  parsedUrl: Recipe['parsedUrl'],
  datePublished = '',
): string {
  return `<ul><li><a href='${format(parsedUrl)}'>${datePublished}</a></li></ul>`;
}
