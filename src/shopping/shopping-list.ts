import type { Ingredient } from '../model/ingredient';
import {
  normalizeIngredient,
  normalizeParts,
  normalizeQuantity,
} from '../model/quantity';
import type { IngredientNode } from '../model/recipe';
import { type Amount, convertQuantity, type Unit } from '../parsing/units';
import { type Aisle, aisles, findAisle } from './aisles';
import {
  addVariants,
  baseName,
  findChoices,
  nameWords,
  shorten,
} from './names';

/** An amount to buy. */
export interface Quantity {
  amount: Amount;
  unit: Unit;
  /** The size of each counted thing: 14 oz for `2 (14-ounce) cans`. */
  size?: { amount: Amount; unit: Unit };
}

/** A recipe to shop for. What the scrapers return fits. */
export interface ShoppingRecipe {
  /** The default is the title, or else `recipe 1` for the first in the list. */
  id?: string;
  title?: string;
  ingredients: IngredientNode;
}

export interface ShoppingListOptions {
  /**
   * The names of what is usually at home. They replace the default: water, cooking
   * spray, and the common kinds of salt and black pepper.
   */
  pantry?: readonly string[];
}

export interface ShoppingItem {
  /** The name as the first recipe has it. */
  name: string;
  /** One for each group of units that convert into each other. */
  amounts: Quantity[];
  /**
   * What `amounts` does not say: remarks such as `large`, amounts that are not
   * understood, headings in the recipe, and alternatives such as `or margarine`.
   */
  notes: string[];
  /** The ids of the recipes. */
  sources: string[];
  /** Whether it is usually at home. */
  pantry: boolean;
}

export interface ShoppingAisle {
  aisle: Aisle;
  items: ShoppingItem[];
}

export interface ShoppingList {
  aisles: ShoppingAisle[];
}

// An item to which lines are still added. The sets keep the order, without duplicates.
interface Draft {
  name: string;
  amounts: Quantity[];
  notes: Set<string>;
  sources: Set<string>;
  pantry: boolean;
}

interface Line {
  name: string;
  quantity?: Quantity;
  notes: string[];
}

const defaultPantry: readonly string[] = [
  'salt',
  'kosher salt',
  'sea salt',
  'table salt',
  'pepper',
  'black pepper',
  'ground black pepper',
  'water',
  'hot water',
  'ice water',
  'cooking spray',
  'nonstick cooking spray',
  'non-stick cooking spray',
];

// Compare code units. The order of `localeCompare` depends on the machine.
function compare(a: string, b: string): number {
  return a < b ? -1 : Number(a > b);
}

// Two names that are longer than the limit are only the same when all of it is.
function keyOf(name: string): string {
  const short = shorten(name);
  return nameWords(short).join(' ') + name.slice(short.length).toLowerCase();
}

// Drop the noise of floating point numbers, such as in 0.1 + 0.2.
function round(value: number): number {
  return Number(value.toPrecision(12));
}

function add(a: Amount, b: Amount): Amount {
  if (typeof a === 'number' && typeof b === 'number') return round(a + b);
  const [first, second] = [a, b].map((amount) =>
    typeof amount === 'number' ? { min: amount, max: amount } : amount,
  );
  return {
    min: round(first.min + second.min),
    max: round(first.max + second.max),
  };
}

// Remove `start` from the start of a text. Spaces and hyphens do not matter, because the
// normalization changes them. Without a match the result is `undefined`.
function removeStart(text: string, start: string): string | undefined {
  let end = 0;
  for (const char of start.replace(/[\s-]/g, '')) {
    while (/[\s-]/.test(text.charAt(end))) end++;
    if (!text.startsWith(char, end)) return undefined;
    end += char.length;
  }
  return text.slice(end).trim();
}

// The parsers leave a part of some amounts in the description: 'lb 4 oz beef', '½ milk'.
// `normalized.text` has all of the amount, so remove from the name what it took. When the
// parsers cut the line at a comma, as in '1 lb, 4 oz beef', the name is in `alt`.
function splitName(ingredient: Ingredient): { name: string; alt?: string } {
  const {
    quantity = '',
    measurement = '',
    description = '',
    alt,
    normalized,
  } = ingredient;
  const whole = description.trim();
  if (!whole && alt) return { name: alt };
  // An unclear text can hold words of the name.
  if (!normalized || normalized.uncertain) return { name: whole, alt };

  const fraction = /^[\u00bc-\u00be\u2150-\u215e]/.exec(whole)?.[0] ?? '';
  // 'a pinch of salt' has a copy of the quantity before it, which is not in the text.
  const taken =
    removeStart(normalized.text, `${quantity}${fraction}${measurement}`) ??
    normalized.text;

  const name = removeStart(whole, fraction + taken);
  if (name) return { name: taken ? name.replace(/^of /i, '') : name, alt };
  const rest = alt && removeStart(`${whole} ${alt}`, fraction + taken);
  // In '2 cloves' the unit is also the name.
  return rest && rest !== alt ? { name: rest } : { name: whole, alt };
}

// The remarks about an ingredient: 'warmed' and 'skim' for 'milk (skim), warmed'.
function findRemarks(name: string, direction: string, alt = ''): string[] {
  const inParentheses = Array.from(
    name.matchAll(/\(([^()]*)\)/g),
    ([, inner = '']) => inner,
  );
  return [...inParentheses, ...direction.split(','), alt]
    .map((remark) => remark.trim())
    .filter(Boolean);
}

// '14-ounce', '14 oz'
function parseSize(note: string): Quantity['size'] {
  const {
    amount,
    unit,
    kind,
    note: rest,
  } = normalizeQuantity(note.replace(/(\d)-(?=[a-z])/gi, '$1 '));
  if (amount === undefined || !unit || kind === 'count' || rest) {
    return undefined;
  }
  return { amount, unit };
}

function toLine(original: Ingredient, labels: readonly string[]): Line {
  const ingredient = original.normalized
    ? original
    : normalizeIngredient(original);
  const { amount, unit, kind, note, text, uncertain } =
    ingredient.normalized ?? {};
  const { name: fullName, alt } = splitName(ingredient);
  const withoutRemarks = fullName.replace(/\([^()]*\)/g, ' ').trim();
  const { name, rest } = addVariants(
    withoutRemarks.replace(/\s+/g, ' ') || fullName,
    findRemarks(fullName, ingredient.direction ?? '', alt),
  );

  let quantity: Quantity | undefined;
  // Without a unit a number says too little, so keep all of the text.
  let remark = uncertain ? note : text;
  if (!uncertain && amount !== undefined && unit) {
    const size = kind === 'count' && note ? parseSize(note) : undefined;
    quantity = { amount, unit, ...(size && { size }) };
    remark = size ? undefined : note;
  }

  const notes = [remark, ...rest, ...labels].filter((item): item is string =>
    Boolean(item),
  );
  return { name, quantity, notes };
}

function isPlain(node: IngredientNode): node is Ingredient {
  return !Array.isArray(node) && !node.isDivider && !node.normalized;
}

// '2 lb beef and pork' is a list of two. Only together do they show that the '2' of the
// pork is not a count.
function normalizeLine(nodes: IngredientNode[]): IngredientNode[] {
  return nodes.every(isPlain) ? normalizeIngredient(nodes) : nodes;
}

// A caller can flatten what the parsers return. The '1' and '1/2 cups milk' of one line are
// then next to each other in the list of the recipe.
function normalizeRecipe(nodes: IngredientNode[]): IngredientNode[] {
  const all: IngredientNode[] = [];
  let run: Ingredient[] = [];
  const finishRun = () => {
    for (const ingredient of normalizeParts(run, 'and')) all.push(ingredient);
    run = [];
  };
  for (const node of nodes) {
    if (isPlain(node)) {
      run.push(node);
    } else {
      finishRun();
      all.push(node);
    }
  }
  finishRun();
  return all;
}

function toLines(node: IngredientNode, labels: readonly string[] = []): Line[] {
  if (Array.isArray(node)) {
    return normalizeRecipe(node).flatMap((item) =>
      toLines(Array.isArray(item) ? normalizeLine(item) : item, labels),
    );
  }
  if (!node.isDivider) return [toLine(node, labels)];
  if (node.description !== 'Or') {
    return toLines(node.ingredients, [...labels, node.description]);
  }

  // Alternatives. List each of them, and say so.
  const { description, isDivider, ingredients } = node;
  const alternatives = ingredients.every(isPlain)
    ? normalizeIngredient({ description, isDivider, ingredients }).ingredients
    : ingredients;
  const lines = toLines(alternatives, labels);
  return lines.map((line) => ({
    ...line,
    notes: [
      ...line.notes,
      ...lines
        .filter((other) => other !== line && other.name)
        .map((other) => `or ${other.name}`),
    ],
  }));
}

function isSameSize(a: Quantity['size'], b: Quantity['size']): boolean {
  return JSON.stringify(a) === JSON.stringify(b);
}

// Add to the first amount that converts, in place.
function addQuantity(amounts: Quantity[], added: Quantity, name: string): void {
  for (const current of amounts) {
    const converted = isSameSize(current.size, added.size)
      ? convertQuantity(added.amount, added.unit, current.unit, name)
      : undefined;
    if (converted !== undefined) {
      current.amount = add(current.amount, converted);
      return;
    }
  }
  amounts.push(added);
}

function isCanned({ amounts }: Draft): boolean {
  return (
    amounts.length > 0 &&
    amounts.every(({ unit }) => unit === 'can' || unit === 'tin')
  );
}

/**
 * Make one shopping list for some recipes, by aisle of the store.
 *
 * Ingredients with the same name are one item. The case, plurals and words such as
 * `fresh` or `chopped` do not matter. Amounts are added up when their units convert into
 * each other, in the unit of the first one. Other amounts stay apart.
 *
 * The recipes are read in the order of their ids. So the order of the argument does not
 * matter, if each recipe has an id or a title. The aisles have a fixed order, and the
 * items are sorted by name.
 *
 * @example
 * ```ts
 * const list = buildShoppingList([
 *   { id: 'bread', ingredients: parseIngredient('ci', '1 cup flour') },
 *   { id: 'roux', ingredients: parseIngredient('ci', '8 tablespoons flour') },
 * ]);
 * list.aisles[0].items[0].amounts; // [{ amount: 1.5, unit: 'cup' }]
 * ```
 */
export function buildShoppingList(
  recipes: readonly (ShoppingRecipe | IngredientNode[])[],
  options: ShoppingListOptions = {},
): ShoppingList {
  const pantry = new Set((options.pantry ?? defaultPantry).map(keyOf));
  const items = new Map<string, Draft>();

  const sorted = recipes
    .map((recipe, index) => {
      const { id, title, ingredients }: ShoppingRecipe = Array.isArray(recipe)
        ? { ingredients: recipe }
        : recipe;
      return { source: id ?? title ?? `recipe ${index + 1}`, ingredients };
    })
    .sort(
      (a, b) =>
        compare(a.source, b.source) ||
        compare(JSON.stringify(a.ingredients), JSON.stringify(b.ingredients)),
    );

  for (const { source, ingredients } of sorted) {
    for (const { name, quantity, notes } of toLines(ingredients)) {
      const key = keyOf(name);
      if (!key) continue; // nothing to buy

      let item = items.get(key);
      if (!item) {
        item = {
          name,
          amounts: [],
          notes: new Set(),
          sources: new Set(),
          pantry: pantry.has(key),
        };
        items.set(key, item);
      }

      const shown = item.name.toLowerCase();
      for (const word of findChoices(name)) {
        if (!shown.includes(word)) item.notes.add(word);
      }
      for (const note of notes) item.notes.add(note);
      item.sources.add(source);
      if (quantity) addQuantity(item.amounts, quantity, baseName(name));
    }
  }

  // The names differ in more than their case, because their keys do.
  const byAisle = Map.groupBy(
    [...items.values()].sort((a, b) =>
      compare(a.name.toLowerCase(), b.name.toLowerCase()),
    ),
    (item) => findAisle(item.name, isCanned(item)),
  );
  return {
    aisles: aisles.flatMap((aisle) => {
      const found = byAisle.get(aisle);
      if (!found) return [];
      const finished = found.map((item) => ({
        ...item,
        notes: [...item.notes],
        sources: [...item.sources],
      }));
      return [{ aisle, items: finished }];
    }),
  };
}
