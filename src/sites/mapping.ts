import { format, parse } from 'node:url';
import CategoryClassifier from '../category-classifier';
import log from '../log';
import { constants } from '../mac-gourmet-constants';
import type { Ingredient, ParsedIngredient } from '../model/ingredient';
import type {
  Category,
  IngredientNode,
  IngredientSection,
  Recipe,
} from '../model/recipe';
import type BaseRecipeParser from '../parsing/base-recipe-parser';
import type { IngredientLine } from './page';

export type IngredientParser = Pick<BaseRecipeParser, 'parseIngredient'>;

// A recipe, plus what only the CLI and the report use.
export interface ScrapedRecipe extends Recipe {
  datePublished?: string;
  totalTime?: string; // 'PT1H20M'
  // Each ingredient line and its result, in the format of the files in test/data/.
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
  // before it. The Food Network parser throws on every line.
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
