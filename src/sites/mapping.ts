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
// The space before a new amount: that before `1½` in `1 hour 1½ minutes`, but not in `1 to
// 1½ hours`.
const nextAmountRe =
  /(?<=[^\d¼-¾⅐-⅞/–-]|\p{L} [–-])(?<![\d¼-¾⅐-⅞] (?:and|or|to)) (?=[\d¼-¾⅐-⅞])/iu;
// What is before the first amount. `rewriteAmounts` reads an amount only at the start.
const beforeAmountRe = /^(?:(?!hour|minute)[^\d¼-¾⅐-⅞])+/;

// What joins the ends of a range, or alternatives, in different units: the ` to ` of `45
// minutes to 1½ hours`. The ends of `30 to 45 minutes` have one unit, and `1 hour and 30
// minutes` is a sum. The groups are the first unit, and `or`.
const joinedTimeRe =
  /(?<=(hour|minute)s?)(?:,? \(?(?:(?:up )?to|(or)) | ?[-–—] ?)(?:(?:about|approximately|around|nearly|roughly|up to) |~ ?)?(?=[\d¼-¾⅐-⅞](?:[\d¼-¾⅐-⅞ .,/–-]|and |or |to )*(?!\1)(?:hour|minute))/g;

// One time and nothing else, after `rewriteAmounts`: '1 1/2 hours', '30 to 45 minutes' or
// '1 hour 30 minutes'. It is not clear what '1–1/2 hours' or '1 hour 15' means.
const part = String.raw`\d+ ?\/ ?\d+`;
const mixedOrWhole = String.raw`(?:\d+ ${part}|\d+(?:\.\d+)?)`;
const joiner = ' ?(?:-|–|to|or) ?';
const timeAmount = `(?:(?:${part}${joiner})?${part}|(?:(?:${mixedOrWhole}|${part})${joiner})?${mixedOrWhole})`;
const singleTimeRe = new RegExp(
  `^${timeAmount} ?(?:hours?(?:,? (?:and )?${timeAmount} ?minutes?)?|minutes?)(?![a-z]|,? (?:and )?\\d)(?!.*(?:hour|minute))`,
);

// '1½ hours 5 minutes' --> ['1½ hours', '5 minutes']
function splitAmounts(line: string): string[] {
  return line
    .split(nextAmountRe)
    .map((amount) => amount.replace(beforeAmountRe, ''));
}

// '1 1/2 hours 5 minutes' --> 95, and NaN when it is not clear, as in '1.5/2 hours'
function addMinutes(line: string): number {
  const units: [RegExp, RegExp, number][] = [
    [/hour/, hoursRe, 60],
    [/minute/, minutesRe, 1],
  ];
  const amounts = splitAmounts(line);
  let minutes = 0;

  for (const [unitRe, re, multiplier] of units) {
    const amount = amounts.find((item) => unitRe.test(item)) ?? '';
    if (isUnclearAmount(amount) || hasJoinedUnclearAmount(amount)) return NaN;
    const [, whole, part] = rewriteAmounts(amount).match(re) || [];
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

// '45 minutes to 1½ hours' --> 90, the longest time. The result is NaN when it is not clear.
function parseMinutes(text: string): number {
  // Only the last line counts. Single spaces keep the patterns fast.
  const line = (text.split(lineBreakRe).pop() ?? '')
    .replace(/ +/g, ' ')
    .replaceAll('⁄', '/');
  const joiners = [...line.matchAll(joinedTimeRe)];
  let longest = 0;
  let start = 0;

  if (!joiners.length) return addMinutes(line);
  for (const [index, joined] of [undefined, ...joiners].entries()) {
    const time = line.slice(start, joiners[index]?.index);
    const minutes = addMinutes(time);
    const isSingle = singleTimeRe.test(
      splitAmounts(time).map(rewriteAmounts).join(' ').trimStart(),
    );
    // `1 hour - 30 minutes` can be a sum, or a range the wrong way around.
    const isRange = joined && !joined[2];
    if (!isSingle || (isRange && !(minutes > longest))) return NaN;
    longest = Math.max(longest, minutes);
    const next = joiners[index];
    if (next) start = next.index + next[0].length;
  }
  return longest;
}

function mapTime(
  time: string | Duration | undefined,
  kind: number,
): RecipeTime[] {
  if (time === undefined) return [];
  const minutes = typeof time === 'string' ? parseMinutes(time) : time.minutes;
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
