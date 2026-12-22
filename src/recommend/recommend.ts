import CooksIllustratedParser from '../cooks-illustrated-parser';
import type { IngredientParser } from '../model/ingredient';
import { type Amount, convertQuantity } from '../parsing/units';
import { baseName, chooseKeys, findProduct, formKeys } from '../shopping/names';
import {
  addQuantity,
  compare,
  defaultPantry,
  identify,
  isStaple,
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
  /** The keys of the stock that can be it. See `formKeys`. */
  keys: readonly string[];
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
  /** What it takes from the stock, in the unit of the stock. */
  taken: [Quantity, number][];
}

/** How much of the stock the other needs of the recipe take. */
type Used = ReadonlyMap<Quantity, number>;

/** What is left of one amount in the stock. */
interface Source {
  quantity: Quantity;
  left: number;
  /** The same in the unit of the recipe. */
  available: number;
}

/** The key of the name and the base name of an ingredient. */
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

// 'juice of 1 lemon' needs a lemon. The parsers take all of it for the name. The juice and the
// zest can come from the same lemon, so the zest gets no amount, only a note.
function toWhole(line: Line, parser: IngredientParser): Line {
  const [, part = '', whole = ''] =
    /^(juice|zest) of (.+)$/i.exec(line.name.slice(0, maxHaveLength + 1)) ?? [];
  if (!whole || line.quantity || line.name.length > maxHaveLength) return line;

  const [fruit, ...others] = parseHave(whole.replace(/^an? /i, '1 '), parser);
  if (others.length > 0 || fruit?.quantity?.unit !== 'each') return line;
  const { name, product, form, quantity, notes } = fruit;
  return part.toLowerCase() === 'juice'
    ? {
        ...line,
        name,
        product,
        form,
        quantity,
        notes: ['juice only', ...notes, ...line.notes],
      }
    : { ...line, name, product, form, notes: [line.name, ...line.notes] };
}

function takeStock(
  have: readonly string[],
  { findKey, findBase }: NameFinder,
  parser: IngredientParser,
): Map<string, Stock> {
  const stocks = new Map<string, Stock>();
  // Sorted, because the first amount decides the unit of the sum.
  const lines = [...have]
    .sort(compare)
    .flatMap((text) => parseHave(text, parser));

  for (const { name, product, form, quantity, notes } of lines) {
    const nameKey = findKey(product);
    if (!nameKey || quantity?.amount === 0) continue;

    // Only a name is enough for both forms.
    for (const key of formKeys(nameKey, form)) {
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
        hasAmount:
          stock.hasAmount || quantity !== undefined || notes.length > 0,
      });
    }
  }
  return stocks;
}

function toNeed(
  keys: readonly string[],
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
    keys,
    name,
    amounts: sums.amounts,
    notes: [...sums.notes],
    isClear: lines.every((line) => line.quantity !== undefined),
  };
}

// The needs of a recipe. Each is a list of alternatives, mostly of only one.
function findNeeds(lines: readonly Line[], names: NameFinder): Need[][] {
  const keysOfLines = lines.map((line) =>
    formKeys(names.findKey(line.product), line.form),
  );
  const chosen = chooseKeys(keysOfLines);
  const groups = Map.groupBy(
    lines.map((line, index) => ({
      line,
      keys: keysOfLines[index],
      key: chosen[index],
    })),
    ({ line, key }) => line.choice ?? key,
  );
  return [...groups].map(([group, members]) => {
    if (typeof group !== 'string') {
      return members.map(({ line, keys }) => toNeed(keys, [line], names));
    }
    // One line with a form is enough to know the form of all.
    const { keys } =
      members.find((member) => member.keys.length === 1) ?? members[0];
    return [
      toNeed(
        keys,
        members.map(({ line }) => line),
        names,
      ),
    ];
  });
}

// Conversions and sums have rounding errors: 16 teaspoons are a little less than 1/3 cup.
const tolerance = 1e-9;

// What there is of what a recipe needs.
function findSources(
  { unit, size }: Quantity,
  stock: Stock,
  used: Used,
  base: string,
): Source[] {
  return (stock.bySize.get(sizeKey(size)) ?? []).flatMap((quantity) => {
    const left = minOf(quantity.amount) - (used.get(quantity) ?? 0);
    const available = convertQuantity(left, quantity.unit, unit, base);
    return available === undefined ? [] : [{ quantity, left, available }];
  });
}

function take(sources: readonly Source[], needed: number): Match['taken'] {
  let rest = needed;
  return sources.map(({ quantity, left, available }) => {
    const part = available > rest ? rest / available : 1;
    rest -= available * part;
    return [quantity, left * part];
  });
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
  used: Used,
  { findBase }: NameFinder,
): Match {
  const taken: Match['taken'] = [];
  if (!stock) {
    return { need, part: 0, missing: need.amounts, isCompared: true, taken };
  }
  if (!stock.isClear) {
    const isCompared = !stock.hasAmount;
    return { need, part: 1, missing: [], isCompared, taken };
  }

  let isCompared = need.isClear;
  let score = 0;
  const missing: Quantity[] = [];
  for (const quantity of need.amounts) {
    const sources = findSources(quantity, stock, used, findBase(need.name));
    const needed = minOf(quantity.amount);
    taken.push(...take(sources, needed));
    const sum = sources.reduce((total, source) => total + source.available, 0);
    if (sources.length === 0) {
      isCompared = false;
      score += 1;
    } else if (sum >= needed * (1 - tolerance)) {
      score += 1;
    } else {
      // What is left after the other needs can be a rounding error.
      const available = sum > needed * tolerance ? sum : 0;
      score += available / needed;
      // '1 head garlic' can be what is missing of '4 garlic cloves', but nobody knows.
      if (sources.length < stock.amounts.length) isCompared = false;
      const amount = subtract(quantity.amount, available);
      missing.push({ ...quantity, amount });
    }
  }
  const part = missing.length > 0 ? score / need.amounts.length : 1;
  return { need, part, missing, isCompared, taken };
}

// Match the needs of a recipe one after the other, so that nothing in the stock counts
// twice. Those with alternatives come last, because they can take something else.
function matchAll(
  needs: readonly Need[][],
  stocks: ReadonlyMap<string, Stock>,
  names: NameFinder,
): Match[] {
  const used = new Map<Quantity, number>();
  const found = new Map<Need[], Match>();
  const isSingle = (alternatives: Need[]) => alternatives.length === 1;
  for (const alternatives of [
    ...needs.filter(isSingle),
    ...needs.filter((need) => !isSingle(need)),
  ]) {
    const best = alternatives
      .map((need) => {
        const key = need.keys.find((candidate) => stocks.has(candidate));
        return match(need, key ? stocks.get(key) : undefined, used, names);
      })
      .reduce((first, other) => (other.part > first.part ? other : first));
    for (const [quantity, amount] of best.taken) {
      used.set(quantity, (used.get(quantity) ?? 0) + amount);
    }
    found.set(alternatives, best);
  }
  return needs.flatMap((alternatives) => found.get(alternatives) ?? []);
}

function rate(
  { source, ingredients }: { source: string; ingredients: ShoppingIngredient },
  stocks: ReadonlyMap<string, Stock>,
  pantry: ReadonlyMap<string, string>,
  names: NameFinder,
  parser: IngredientParser,
): Recommendation {
  const { findKey } = names;
  const all = toLines(ingredients);
  const lines = all
    .slice(0, maxIngredients)
    .map((line) => toWhole(line, parser))
    .filter((line) => findKey(line.product));
  const required = lines.filter((line) => !line.isOptional);
  // One staple is enough for a choice.
  const staples = new Set(
    required
      .filter((line) => isStaple(line, pantry.get(findKey(line.product))))
      .map((line) => line.choice ?? line),
  );
  const needs = findNeeds(
    required.filter((line) => !staples.has(line.choice ?? line)),
    names,
  );
  const matches = matchAll(needs, stocks, names);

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
 * as in `buildShoppingList`: `1 bunch coriander` is not `1 teaspoon coriander`. A name
 * without an amount is both. A table adds synonyms,
 * such as `scallion` and `green onion`.
 *
 * Each ingredient has the weight 1. Staples and ingredients that are optional or a garnish
 * have the weight 0. Recipes with the highest `coverage` come first, then those with the
 * fewest missing ingredients, and then those with the lowest id. So the order of the
 * arguments does not matter, if each recipe has an id or a title.
 *
 * `juice of 1 lemon` in a recipe needs 1 lemon. So does `zest of 1 lemon`, but its amount is
 * not compared, because the juice can come from the same lemon.
 *
 * Amounts are compared if `have` has one and its unit converts to that of the recipe.
 * Otherwise the ingredient counts as there. If `have` has an amount, `notes` then says
 * that it was not compared. What one ingredient of a recipe takes is not there for the
 * others: `1 cup butter` is not enough for `1 cup butter` and `1 cup butter or margarine`.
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
  const pantry = new Map(
    (options.pantry ?? defaultPantry).map((name) => [
      names.findKey(findProduct({ name, notes: [] })),
      name,
    ]),
  );
  const parser = new CooksIllustratedParser();
  const stocks = takeStock(have, names, parser);
  return identify(recipes)
    .map((recipe) => rate(recipe, stocks, pantry, names, parser))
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
