import CooksIllustratedParser from '../cooks-illustrated-parser';
import type { IngredientParser } from '../model/ingredient';
import { type Amount, convertQuantity } from '../parsing/units';
import { baseName } from '../shopping/names';
import {
  addQuantity,
  compare,
  defaultPantry,
  identify,
  type Line,
  type Quantity,
  round,
  type ShoppingIngredient,
  type ShoppingRecipe,
  sizeKey,
  type Sums,
  toLines,
} from '../shopping/shopping-list';
import { productKey } from './aliases';

export interface RecommendOptions {
  /** Leave out recipes with a lower coverage. The default is 0. */
  minCoverage?: number | undefined;
  /** Leave out recipes with more missing ingredients. */
  maxMissing?: number | undefined;
  /** The number of recipes to return. */
  limit?: number | undefined;
  /**
   * The names of staples, which do not count. They replace the default, which is that of
   * `buildShoppingList`.
   */
  pantry?: readonly string[] | undefined;
}

export interface MissingIngredient {
  /** The name as the recipe has it. */
  name: string;
  /** What to get. If there is some of it, only the rest. */
  amounts: Quantity[];
  /** What `amounts` does not say, as in a shopping list. */
  notes: string[];
}

export interface Recommendation {
  /** The id of the recipe, or else its title or `recipe 1` for the first in the list. */
  recipeId: string;
  /**
   * The number of ingredients that are there. One of which there is too little counts for
   * the part that is there: 2 of 4 eggs are 0.5.
   */
  score: number;
  /** The names of the ingredients that are there. */
  have: string[];
  missing: MissingIngredient[];
  missingCount: number;
  /** `score` divided by the number of ingredients, without staples and optional ones. */
  coverage: number;
  /** What to check by hand, such as `garlic: amount not compared`. */
  notes: string[];
}

const maxHave = 10_000;
const maxRecipes = 100_000;
const maxIngredients = 300;
// Longer text is not the name of an ingredient.
const maxHaveLength = 200;

/** All that there is of one product. */
interface Stock extends Sums {
  /** Whether `amounts` says all: no entry is without an amount, or with an unclear one. */
  isClear: boolean;
  hasAmount: boolean;
}

/** An ingredient that a recipe needs. */
interface Need {
  key: string;
  name: string;
  amounts: Quantity[];
  notes: string[];
  /** Whether each of its lines has an amount that can be compared. */
  isClear: boolean;
}

interface Match {
  need: Need;
  /** The part that is there, from 0 to 1. */
  part: number;
  missing: Quantity[];
  isCompared: boolean;
}

/** The key and the base name of an ingredient. */
interface NameFinder {
  findKey: (name: string) => string;
  findBase: (name: string) => string;
}

// Recipes share most of their names, and working on a name is slow.
function remember(find: (name: string) => string): (name: string) => string {
  const results = new Map<string, string>();
  return (name) => {
    const known = results.get(name);
    if (known !== undefined) return known;
    const result = find(name);
    results.set(name, result);
    return result;
  };
}

function minOf(amount: Amount): number {
  return typeof amount === 'number' ? amount : amount.min;
}

// Text without a number is a name. The parser would change some names: it makes
// `kosher salt` of `salt`.
function parseHave(text: string, parser: IngredientParser): Line[] {
  const entry = text.slice(0, maxHaveLength).trim();
  if (/^[\d.\u00bc-\u00be\u2150-\u215e]/.test(entry)) {
    try {
      return toLines([parser.parseIngredient(entry)]);
    } catch {
      // No line is known to throw, but any text can be here. It is then a name.
    }
  }
  return toLines({ description: entry });
}

function takeStock(
  have: readonly string[],
  { findKey, findBase }: NameFinder,
): Map<string, Stock> {
  const parser = new CooksIllustratedParser();
  const stocks = new Map<string, Stock>();
  // Sorted, because the first amount decides the unit of the sum.
  const lines = [...have]
    .sort(compare)
    .flatMap((text) => parseHave(text, parser));

  for (const { name, quantity, notes } of lines) {
    const key = findKey(name);
    if (!key || quantity?.amount === 0) continue;

    const stock = stocks.get(key) ?? {
      amounts: [],
      bySize: new Map(),
      notes: new Set(),
      isClear: true,
      hasAmount: false,
    };
    if (quantity) addQuantity(stock, quantity, findBase(name));
    stocks.set(key, {
      ...stock,
      isClear: stock.isClear && quantity !== undefined,
      hasAmount: stock.hasAmount || quantity !== undefined || notes.length > 0,
    });
  }
  return stocks;
}

function toNeed(
  key: string,
  lines: readonly Line[],
  { findBase }: NameFinder,
): Need {
  const [{ name }] = lines;
  const sums: Sums = {
    amounts: [],
    bySize: new Map(),
    notes: new Set(lines.flatMap((line) => line.notes)),
  };
  for (const { quantity } of lines) {
    if (quantity) addQuantity(sums, { ...quantity }, findBase(name));
  }
  return {
    key,
    name,
    amounts: sums.amounts,
    notes: [...sums.notes],
    isClear: lines.every((line) => line.quantity !== undefined),
  };
}

// The needs of a recipe. Each is a list of alternatives, mostly of only one.
function findNeeds(lines: readonly Line[], names: NameFinder): Need[][] {
  const { findKey } = names;
  const groups = Map.groupBy(
    lines,
    (line) => line.choice ?? findKey(line.name),
  );
  return [...groups].map(([group, members]) =>
    typeof group === 'string'
      ? [toNeed(group, members, names)]
      : members.map((line) => toNeed(findKey(line.name), [line], names)),
  );
}

// Conversions and sums have rounding errors: 16 teaspoons are a little less than 1/3 cup.
const tolerance = 1e-9;

// How much there is of what a recipe needs, in its unit.
function findAvailable(
  { unit, size }: Quantity,
  stock: Stock,
  base: string,
): number | undefined {
  const found = (stock.bySize.get(sizeKey(size)) ?? [])
    .map((quantity) =>
      convertQuantity(minOf(quantity.amount), quantity.unit, unit, base),
    )
    .filter((amount) => amount !== undefined);
  return found.length > 0
    ? found.reduce((sum, amount) => sum + amount, 0)
    : undefined;
}

function subtract(amount: Amount, available: number): Amount {
  return typeof amount === 'number'
    ? round(amount - available)
    : {
        min: round(amount.min - available),
        max: round(amount.max - available),
      };
}

function match(
  need: Need,
  stock: Stock | undefined,
  { findBase }: NameFinder,
): Match {
  if (!stock) {
    return { need, part: 0, missing: need.amounts, isCompared: true };
  }
  if (!stock.isClear) {
    return { need, part: 1, missing: [], isCompared: !stock.hasAmount };
  }

  let isCompared = need.isClear;
  let sum = 0;
  const missing: Quantity[] = [];
  for (const quantity of need.amounts) {
    const available = findAvailable(quantity, stock, findBase(need.name));
    const needed = minOf(quantity.amount);
    if (available === undefined) isCompared = false;
    if (available === undefined || available >= needed * (1 - tolerance)) {
      sum += 1;
    } else {
      sum += available / needed;
      const amount = subtract(quantity.amount, available);
      missing.push({ ...quantity, amount });
    }
  }
  const part = missing.length > 0 ? sum / need.amounts.length : 1;
  return { need, part, missing, isCompared };
}

function rate(
  { source, ingredients }: { source: string; ingredients: ShoppingIngredient },
  stocks: ReadonlyMap<string, Stock>,
  pantry: ReadonlySet<string>,
  names: NameFinder,
): Recommendation {
  const { findKey } = names;
  const all = toLines(ingredients);
  const lines = all
    .slice(0, maxIngredients)
    .filter((line) => findKey(line.name));
  const required = lines.filter((line) => !line.isOptional);
  const matches = findNeeds(required, names)
    .filter((needs) => !needs.some(({ key }) => pantry.has(key)))
    .map((needs) =>
      needs
        .map((need) => match(need, stocks.get(need.key), names))
        .reduce((best, other) => (other.part > best.part ? other : best)),
    );

  const score = round(matches.reduce((sum, { part }) => sum + part, 0));
  const missing = matches
    .filter(({ part }) => part < 1)
    .map(({ need: { name, notes }, missing: amounts }) => ({
      name,
      amounts,
      notes,
    }));
  // Staples are always there. But without any ingredients, nothing is known.
  const withoutNeeds = lines.length > 0 ? 1 : 0;
  return {
    recipeId: source,
    score,
    have: matches.filter(({ part }) => part === 1).map(({ need }) => need.name),
    missing,
    missingCount: missing.length,
    coverage: matches.length > 0 ? round(score / matches.length) : withoutNeeds,
    notes: [
      ...matches
        .filter(({ isCompared }) => !isCompared)
        .map(({ need }) => `${need.name}: amount not compared`),
      ...(all.length > maxIngredients
        ? [`only the first ${maxIngredients} ingredients count`]
        : []),
    ],
  };
}

/**
 * Rank recipes by how many of their ingredients are there.
 *
 * `have` holds names, such as `flour`, or amounts and names, such as `2 eggs`. Names match
 * as in `buildShoppingList`, and a table adds synonyms, such as `scallion` and
 * `green onion`.
 *
 * Each ingredient has the weight 1. Staples and ingredients that are optional or a garnish
 * have the weight 0. Recipes with the highest `coverage` come first, then those with the
 * fewest missing ingredients, and then those with the lowest id. So the order of the
 * arguments does not matter, if each recipe has an id or a title.
 *
 * Amounts are compared if `have` has one and its unit converts to that of the recipe.
 * Otherwise the ingredient counts as there. If `have` has an amount, `notes` then says
 * that it was not compared.
 *
 * Only the first 300 ingredients of a recipe count, and the first 200 characters of each
 * text in `have`.
 *
 * @example
 * ```ts
 * const [best] = recommend(['2 eggs'], [
 *   { id: 'omelet', ingredients: parseIngredient('ci', '4 eggs') },
 * ]);
 * best.coverage; // 0.5
 * best.missing; // [{ name: 'eggs', amounts: [{ amount: 2, unit: 'each' }], notes: [] }]
 * ```
 *
 * @throws RangeError for more than 10,000 texts in `have` or 100,000 recipes.
 */
export function recommend(
  have: readonly string[],
  recipes: readonly (ShoppingRecipe | readonly ShoppingIngredient[])[],
  options: RecommendOptions = {},
): Recommendation[] {
  if (have.length > maxHave) {
    throw new RangeError(`more than ${maxHave} ingredients`);
  }
  if (recipes.length > maxRecipes) {
    throw new RangeError(`more than ${maxRecipes} recipes`);
  }
  const { minCoverage = 0, maxMissing = Infinity, limit = Infinity } = options;

  const names = {
    findKey: remember(productKey),
    findBase: remember(baseName),
  };
  const pantry = new Set((options.pantry ?? defaultPantry).map(names.findKey));
  const stocks = takeStock(have, names);
  return identify(recipes)
    .map((recipe) => rate(recipe, stocks, pantry, names))
    .filter(
      ({ coverage, missingCount }) =>
        coverage >= minCoverage && missingCount <= maxMissing,
    )
    .sort(
      (a, b) =>
        b.coverage - a.coverage ||
        a.missingCount - b.missingCount ||
        compare(a.recipeId, b.recipeId) ||
        // Different recipes with one id.
        compare(JSON.stringify(a), JSON.stringify(b)),
    )
    .slice(0, Math.max(0, limit));
}
