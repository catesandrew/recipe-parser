import type { Ingredient } from '../model/ingredient';
import {
  checkNormalized,
  normalizeFlat,
  normalizeIngredient,
  normalizeQuantity,
} from '../model/quantity';
import {
  type Amount,
  convertQuantity,
  isAmount,
  kindOf,
  type Unit,
} from '../parsing/units';
import { type Aisle, aisles, findAisle } from './aisles';
import {
  addVariants,
  baseName,
  chooseKeys,
  findChoices,
  findForm,
  findProduct,
  type Form,
  formKeys,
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

/**
 * An ingredient, a list, or a section with a heading. What the parsers and scrapers return
 * fits. Nothing in it changes, so it can be read-only.
 */
export type ShoppingIngredient =
  | { readonly [Key in keyof Ingredient]?: Ingredient[Key] | undefined }
  | ShoppingSection
  | readonly ShoppingIngredient[];

/** A heading and what is under it. */
export interface ShoppingSection {
  readonly description: string;
  readonly isDivider: true;
  readonly ingredients: readonly ShoppingIngredient[];
}

/** A recipe to shop for. What the scrapers return fits. */
export interface ShoppingRecipe {
  /**
   * The default is the title, or else the position: `recipe 1` for the first in the list.
   * When another recipe has that id or title, it is `recipe 1 (2)`, and so on. An empty
   * text counts as missing.
   */
  readonly id?: string | undefined;
  readonly title?: string | undefined;
  readonly ingredients: ShoppingIngredient;
}

export interface ShoppingListOptions {
  /**
   * The names of what is usually at home. They replace the default: water, cooking
   * spray, and the common kinds of salt and black pepper.
   */
  readonly pantry?: readonly string[] | undefined;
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

/** Amounts to which more are added. */
export interface Sums {
  amounts: Quantity[];
  /** The same amounts, by the size of what they count. */
  bySize: Map<string, Quantity[]>;
  notes: Set<string>;
}

// An item to which lines are still added. The sets keep the order, without duplicates.
interface Draft extends Sums {
  name: string;
  product: string;
  sources: Set<string>;
  pantry: boolean;
}

/** One ingredient of a recipe. */
export interface Line {
  name: string;
  /** What to buy, by which lines are merged. See `findProduct`. */
  product: string;
  /** Lines of two forms are two items. Without an amount, there is none. */
  form?: Form;
  quantity?: Quantity;
  notes: string[];
  /** Whether the recipe says that it is optional or a garnish. */
  isOptional: boolean;
  /**
   * The names in `butter or margarine`. The lines of one choice share one array, so
   * that they can be found.
   */
  choice?: readonly string[];
}

export const defaultPantry: readonly string[] = [
  'salt',
  'kosher salt',
  'sea salt',
  'table salt',
  'pepper',
  'black pepper',
  'ground black pepper',
  'ground pepper',
  'water',
  'hot water',
  'ice water',
  'cooking spray',
  'nonstick cooking spray',
  'non-stick cooking spray',
];

// Compare code units. The order of `localeCompare` depends on the machine.
export function compare(a: string, b: string): number {
  return a < b ? -1 : Number(a > b);
}

// Two names that are longer than the limit are only the same when all of it is.
export function keyOf(name: string): string {
  const short = shorten(name);
  return nameWords(short).join(' ') + name.slice(short.length).toLowerCase();
}

// Nobody counts these.
const uncountable = /\b(?:oil|pepper|salt|water)$/i;

/** Whether a line is the staple with the same key. */
export function isStaple(
  { quantity }: Line,
  staple: string | undefined,
): boolean {
  if (staple === undefined) return false;
  const isCounted = quantity?.unit === 'each' || quantity?.unit === 'dozen';
  return !isCounted || !uncountable.test(staple);
}

// Drop the noise of floating point numbers, such as in 0.1 + 0.2.
export function round(value: number): number {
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
  const added = removeStart(
    normalized.text,
    `${quantity}${fraction}${measurement}`,
  );
  // The '½ 14 ounce can' of '2 limes and ½ 14-ounce can beans' has the fraction already.
  const taken =
    added === undefined &&
    /^[\u00bc-\u00be\u2150-\u215e] \d/.test(normalized.text)
      ? normalized.text
      : fraction + (added ?? normalized.text);

  const name = removeStart(whole, taken);
  if (name)
    return { name: name.replace(/^(?:of the mill )?(?:of )?/i, ''), alt };
  const rest = alt && removeStart(`${whole} ${alt}`, taken);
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

// What the parsers leave at the end of a name: 'salt to taste', 'chives plus more for serving'.
const tail =
  /,? (?:plus (?:additional|extra|more)(?:,? (?:as needed|for serving|to taste))?|as needed|for serving|to taste)$/i;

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

// The parsers make the quantity '2' and the description '% milk' of '2% milk'. The number is
// a part of the name.
function joinPercentage(ingredient: Ingredient): Ingredient {
  const { quantity = '', description = '', ...others } = ingredient;
  if (!/^\d+(?:\.\d+)?$/.test(quantity) || !description.startsWith('%')) {
    return ingredient;
  }
  delete others.normalized;
  return { ...others, description: quantity + description };
}

// Units that the normalization takes for the name: '3 turns of the mill pepper'.
const unknownUnit = /^(turn|smidg[ei]n)s?(?: of the mill)? (?:of )?(?=\S)/i;

// A heading that is only this: 'Garnish', 'For the topping:', 'Optional garnishes'. What is
// under 'Soup and Garnish' is needed.
const optionalHeading =
  /^(?:for (?:an? |the )?)?(?:optional|(?:optional )?(?:garnish(?:es)?|toppings?)(?: \(?optional\)?)?):?$/i;

// 'optional', 'for garnish', 'cut into wedges for garnish', 'parsley for garnish'
const optionalText =
  /^optional\b|\boptional$|^garnish(?:es)?$|\b(?:for|as|to) (?:an? |the )?garnish(?:es|ing)?$/i;

// Only a part of the amount is for the garnish: 'plus more for garnish'.
const partly =
  /\b(?:plus|more|additional|divided|reserved?|remaining|rest|some|half)\b|\bextra(?= for\b|$)/i;

function isOptional(
  texts: readonly string[],
  labels: readonly string[],
): boolean {
  if (labels.some((label) => optionalHeading.test(label.trim()))) return true;
  return (
    texts.some((text) =>
      text.split(/[,;]/).some((part) => optionalText.test(part.trim())),
    ) && !texts.some((text) => partly.test(text))
  );
}

function toLine(parsed: Ingredient, labels: readonly string[]): Line {
  const original = joinPercentage(parsed);
  // The check also copies a range, so that the list shares nothing with the argument.
  const ingredient = original.normalized
    ? { ...original, normalized: checkNormalized(original.normalized) }
    : normalizeIngredient(original);
  const { amount, unit, kind, note, text, uncertain } =
    ingredient.normalized ?? {};
  const { name: nameWithUnit, alt } = splitName(ingredient);
  const [start = '', unitName = ''] =
    (unit === 'each' && unknownUnit.exec(nameWithUnit)) || [];
  const fullName = nameWithUnit.slice(start.length);
  const withoutRemarks = fullName.replace(/\([^()]*\)/g, ' ').trim();
  const nameWithTail = withoutRemarks.replace(/\s+/g, ' ') || fullName;
  const ending = tail.exec(nameWithTail)?.[0] ?? '';
  const { name, rest } = addVariants(
    nameWithTail.slice(0, nameWithTail.length - ending.length),
    [
      ...findRemarks(fullName, ingredient.direction ?? '', alt),
      ...findRemarks('', ending),
    ],
  );

  let quantity: Quantity | undefined;
  // Without a unit a number says too little, so keep all of the text.
  let remark = uncertain ? note : text;
  if (unitName && !/^turn$/i.test(unitName)) {
    remark = `${text} ${unitName.toLowerCase()}`; // of no agreed size
  } else if (unitName && amount !== undefined) {
    quantity = { amount, unit: 'grind' };
    remark = note;
  } else if (!uncertain && amount !== undefined && unit) {
    const size = kind === 'count' && note ? parseSize(note) : undefined;
    quantity = { amount, unit, ...(size && { size }) };
    remark = size ? undefined : note;
  }

  const notes = [remark, ...rest, ...labels].filter((item): item is string =>
    Boolean(item),
  );
  const form = unitName ? 'spoon' : findForm(quantity?.unit, text ?? '', rest);
  // The normalization drops the 'large' of 'large pepper', which has no number.
  const product = findProduct({
    name,
    quantity,
    form,
    notes: [...notes, ingredient.measurement ?? ''],
  });
  return {
    name,
    product,
    form,
    quantity,
    notes,
    isOptional: isOptional(
      [name, ...(remark ? [remark] : []), ...rest],
      labels,
    ),
  };
}

// `Array.isArray` alone does not know a read-only array.
function isList(
  value: ShoppingIngredient | ShoppingRecipe,
): value is readonly ShoppingIngredient[] {
  return Array.isArray(value);
}

function isPlain(node: ShoppingIngredient): node is Ingredient {
  return !isList(node) && !node.isDivider && !node.normalized;
}

// '2 lb beef and pork' is a list of two. Only together do they show that the '2' of the
// pork is not a count.
function normalizeLine(
  nodes: readonly ShoppingIngredient[],
): readonly ShoppingIngredient[] {
  return nodes.every(isPlain) ? normalizeIngredient([...nodes]) : nodes;
}

// A caller can flatten what the parsers return. The '1' and '1/2 cups milk' of one line are
// then next to each other in the list of the recipe, and so are the '2 lb beef' and '2 pork' of
// '2 lb beef and pork'.
function normalizeRecipe(
  nodes: readonly ShoppingIngredient[],
): ShoppingIngredient[] {
  const all: ShoppingIngredient[] = [];
  let run: Ingredient[] = [];
  const finishRun = () => {
    for (const ingredient of normalizeFlat(run)) all.push(ingredient);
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

// Without a limit, the notes of a very long group would take quadratic time and space.
const maxAlternatives = 20;

// 'or margarine' for each of the other alternatives.
function listOthers(line: Line, named: readonly Line[]): string[] {
  const others = named
    .slice(0, maxAlternatives + 1)
    .filter((other) => other !== line)
    .slice(0, maxAlternatives);
  const more = named.length - others.length - (line.name ? 1 : 0);
  return [
    ...others.map((other) => `or ${other.name}`),
    ...(more > 0 ? [`or ${more} more`] : []),
  ];
}

export function toLines(
  node: ShoppingIngredient,
  labels: readonly string[] = [],
): Line[] {
  if (isList(node)) {
    return normalizeRecipe(node).flatMap((item) =>
      toLines(isList(item) ? normalizeLine(item) : item, labels),
    );
  }
  if (!node.isDivider) return [toLine(node, labels)];
  if (node.description !== 'Or') {
    return toLines(node.ingredients, [...labels, node.description]);
  }

  // Alternatives. List each of them, and say so.
  const { description, isDivider, ingredients } = node;
  const alternatives = ingredients.every(isPlain)
    ? normalizeIngredient({
        description,
        isDivider,
        ingredients: [...ingredients],
      }).ingredients
    : ingredients;
  const lines = toLines(alternatives, labels);
  const named = lines.filter((line) => line.name);
  const choice = lines.map((line) => line.name);
  const isOptional = lines.some((line) => line.isOptional);
  return lines.map((line) => ({
    ...line,
    choice,
    isOptional,
    notes: [...line.notes, ...listOthers(line, named)],
  }));
}

// The size in one unit of its kind, because 1 lb and 16 oz are the same size.
export function sizeKey(size: Quantity['size']): string {
  if (!size) return '';
  const base = kindOf(size.unit) === 'mass' ? 'g' : 'ml';
  const amount = convertQuantity(size.amount, size.unit, base) ?? size.amount;
  const { min, max } =
    typeof amount === 'number' ? { min: amount, max: amount } : amount;
  return `${round(min)}-${round(max)} ${base}`;
}

// Add to the first amount that converts, in place. A sum that is too large for a number
// stays apart, with a note.
export function addQuantity(item: Sums, added: Quantity, name: string): void {
  const key = sizeKey(added.size);
  const sameSize = item.bySize.get(key) ?? [];
  item.bySize.set(key, sameSize);

  for (const current of sameSize) {
    const converted = convertQuantity(
      added.amount,
      added.unit,
      current.unit,
      name,
    );
    if (converted === undefined) continue;
    const sum = add(current.amount, converted);
    if (isAmount(sum)) {
      current.amount = sum;
      return;
    }
    item.notes.add('too large to add up');
    break;
  }
  item.amounts.push(added);
  sameSize.push(added);
}

function isCanned({ amounts }: Draft): boolean {
  return (
    amounts.length > 0 &&
    amounts.every(({ unit }) => unit === 'can' || unit === 'tin')
  );
}

// `recipe 2`, or `recipe 2 (2)` when a recipe has that as its own id.
function positionalId(
  position: number,
  usedIds: ReadonlySet<string | undefined>,
): string {
  const id = `recipe ${position}`;
  let unique = id;
  for (let count = 2; usedIds.has(unique); count++) unique = `${id} (${count})`;
  return unique;
}

/** Get the id of each recipe, or else its title or its position. */
export function identify(
  recipes: readonly (ShoppingRecipe | readonly ShoppingIngredient[])[],
): { source: string; ingredients: ShoppingIngredient }[] {
  const given = recipes.map((recipe) =>
    isList(recipe) ? { ingredients: recipe } : recipe,
  );
  const ids = given.map(({ id, title }: ShoppingRecipe) => id || title);
  const usedIds = new Set(ids);
  return given.map(({ ingredients }, index) => ({
    source: ids[index] || positionalId(index + 1, usedIds),
    ingredients,
  }));
}

/**
 * Make one shopping list for some recipes, by aisle of the store.
 *
 * Ingredients with the same name are one item. The case, plurals and words such as
 * `fresh` or `chopped` do not matter. But what is measured in spoons or pinches, or `to
 * taste`, is not merged with what is counted, weighed or in cups: `1 teaspoon coriander` and
 * `1 bunch coriander` are two items. Only a few names, such as butter and flour, are the
 * same in both. Amounts are added up when their units convert into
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
  recipes: readonly (ShoppingRecipe | readonly ShoppingIngredient[])[],
  options: ShoppingListOptions = {},
): ShoppingList {
  const pantry = new Map(
    (options.pantry ?? defaultPantry).map((name) => [
      keyOf(findProduct({ name, notes: [] })),
      name,
    ]),
  );
  const items = new Map<string, Draft>();

  const sorted = identify(recipes).sort(
    (a, b) =>
      compare(a.source, b.source) ||
      compare(JSON.stringify(a.ingredients), JSON.stringify(b.ingredients)),
  );

  const lines = sorted
    .flatMap(({ source, ingredients }) =>
      toLines(ingredients).map((line) => ({
        source,
        line,
        nameKey: keyOf(line.product),
      })),
    )
    .filter(({ nameKey }) => nameKey); // or else there is nothing to buy
  const keys = chooseKeys(
    lines.map(({ line, nameKey }) => formKeys(nameKey, line.form)),
  );

  for (const [index, { source, line, nameKey }] of lines.entries()) {
    const { name, product, quantity, notes } = line;
    const key = keys[index];
    let item = items.get(key);
    if (!item) {
      item = {
        name,
        product,
        amounts: [],
        bySize: new Map(),
        notes: new Set(),
        sources: new Set(),
        pantry: true,
      };
      items.set(key, item);
    }
    item.pantry &&= isStaple(line, pantry.get(nameKey));

    const shown = item.name.toLowerCase();
    for (const word of findChoices(name)) {
      if (!shown.includes(word)) item.notes.add(word);
    }
    for (const note of notes) item.notes.add(note);
    item.sources.add(source);
    if (quantity) addQuantity(item, quantity, baseName(name));
  }

  // Two items of one aisle differ in more than the case of their names.
  const byAisle = Map.groupBy(
    [...items.values()].sort((a, b) =>
      compare(a.name.toLowerCase(), b.name.toLowerCase()),
    ),
    (item) => findAisle(item.product, isCanned(item)),
  );
  return {
    aisles: aisles.flatMap((aisle) => {
      const found = byAisle.get(aisle);
      if (!found) return [];
      const finished = found.map(
        ({ name, amounts, notes, sources, pantry }) => ({
          name,
          amounts,
          notes: [...notes],
          sources: [...sources],
          pantry,
        }),
      );
      return [{ aisle, items: finished }];
    }),
  };
}
