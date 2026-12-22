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
import type { IngredientLine } from './page';

/** A recipe, plus what only the CLI and the report use. */
export interface ScrapedRecipe extends Recipe {
  datePublished?: string;
  /** `PT1H20M` */
  totalTime?: string;
  /** Each ingredient line and its result. */
  saveIngredients: Record<string, ParsedIngredient>[];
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

export function mapTimes(page: {
  prepTime?: string;
  totalTime?: string;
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
