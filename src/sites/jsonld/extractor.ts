import { compact } from '../../util/collections';
import { type IngredientLine, removeEndingColon } from '../page';
import {
  MAX_ARRAY_LENGTH,
  MAX_BLOCK_LENGTH,
  MAX_BLOCKS,
  MAX_DEPTH,
  MAX_EXPANDED_CHARS,
  MAX_INGREDIENT_LENGTH,
  MAX_INGREDIENTS,
  MAX_NODES,
  MAX_REFERENCES,
} from './limits';
import { readMicrodata } from './microdata';
import {
  cleanLines,
  type Duration,
  durationOf,
  firstText,
  firstUrl,
  hasType,
  isObject,
  type JsonObject,
  listOf,
  numberOf,
  sizeOf,
  termsOf,
  textsOf,
} from './values';

const nutritionKeys = [
  'servingSize',
  'calories',
  'carbohydrateContent',
  'cholesterolContent',
  'fatContent',
  'fiberContent',
  'proteinContent',
  'saturatedFatContent',
  'sodiumContent',
  'sugarContent',
  'transFatContent',
  'unsaturatedFatContent',
] as const;

/** The properties of a schema.org `NutritionInformation`, such as `calories`. */
export type Nutrition = Partial<Record<(typeof nutritionKeys)[number], string>>;

/** The average rating, and how many ratings or reviews it comes from. */
export interface Rating {
  value: number;
  count?: number;
}

export interface Step {
  header?: string;
  text: string;
  image?: string;
  isTip?: true; // Advice, such as how to store the food. It is not a step.
}

// The URLs can be relative to the page.
export interface JsonLdPage {
  title?: string;
  authors: string[];
  datePublished?: string;
  servings?: string;
  image?: string;
  video?: string;
  summaries: string[];
  ingredients: IngredientLine[];
  procedures: Step[];
  prepTime?: Duration;
  cookTime?: Duration;
  totalTime?: Duration;
  categories: string[];
  cuisines: string[];
  keywords: string[];
  nutrition?: Nutrition;
  rating?: Rating;
}

const imageKeys = ['url', 'contentUrl'];
const videoKeys = ['contentUrl', 'embedUrl', 'url'];

// Reads a list, and replaces references such as `{ "@id": "#jane" }` by what they
// refer to.
type Resolve = (value: unknown) => unknown[];

function parseJson(source: string): unknown {
  try {
    return JSON.parse(source);
  } catch {
    return undefined;
  }
}

// Also accepts a block in a comment or CDATA section, and one with line breaks
// inside its strings. Returns undefined for any other malformed block.
function parseBlock(source: string): unknown {
  if (source.length > MAX_BLOCK_LENGTH) return undefined;
  const parsed = parseJson(source);
  if (parsed !== undefined) return parsed;

  const json = source
    .replace(/<!\[CDATA\[|\]\]>/g, '')
    .replace(/\p{Cc}+/gu, ' ');
  const end = Math.max(json.lastIndexOf('}'), json.lastIndexOf(']'));
  return parseJson(json.slice(Math.max(json.search(/[[{]/), 0), end + 1));
}

// Find the scripts in one pass, without building a DOM: the time that the HTML parser
// takes grows with the square of the nesting. Scripts in comments do not count.
function readBlocks(html: string): unknown[] {
  const blocks: unknown[] = [];
  const startRe = /<!--|<script\b/gi;
  let position = 0;

  // Move past the next match, and return the text before it.
  const readUntil = (re: RegExp): string | undefined => {
    re.lastIndex = position;
    const match = re.exec(html);
    if (!match) return undefined;
    const text = html.slice(position, match.index);
    position = re.lastIndex;
    return text;
  };

  while (blocks.length < MAX_BLOCKS && readUntil(startRe) !== undefined) {
    const isComment = html[position - 1] === '-';
    const attributes = isComment ? '' : readUntil(/>/g);
    const content = readUntil(isComment ? /-->/g : /<\/script/gi);
    // Without an end, there is nothing after it either.
    if (attributes === undefined || content === undefined) break;

    if (/\btype\s*=\s*["']?\s*application\/ld\+json\b/i.test(attributes)) {
      blocks.push(parseBlock(content));
    }
  }
  return blocks;
}

// A page can say more about a recipe in a node with the same `@id` and no type, such as
// its rating. Each one is added to one recipe only, so the time stays linear.
function addParts(
  recipes: readonly JsonObject[],
  parts: Map<string, JsonObject>,
): JsonObject[] {
  return recipes.map((recipe) => {
    const id = recipe['@id'];
    const part = typeof id === 'string' ? parts.get(id) : undefined;
    if (typeof id !== 'string' || !part) return recipe;
    parts.delete(id);
    return { ...part, ...recipe };
  });
}

// Search level by level, so that a recipe comes before the ones inside it. The
// recipe can be anywhere: in a list, in `@graph`, under `mainEntity`, ...
function findRecipes(blocks: unknown[]): {
  recipes: JsonObject[];
  resolve: Resolve;
} {
  const recipes: JsonObject[] = [];
  const index = new Map<string, JsonObject>();
  const parts = new Map<string, JsonObject>();
  const finish = () => ({
    recipes: addParts(recipes, parts),
    resolve: createResolve(index),
  });
  let level = blocks;
  let count = 0;

  for (let depth = 0; depth < MAX_DEPTH && level.length; depth++) {
    const next: unknown[] = [];
    for (const value of level) {
      if (typeof value !== 'object' || value === null) continue;
      if (++count > MAX_NODES) return finish();

      if (isObject(value)) {
        const id = value['@id'];
        const isReference = Object.keys(value).length === 1;
        if (hasType(value, 'Recipe')) recipes.push(value);
        if (typeof id === 'string' && !isReference && !index.has(id)) {
          index.set(id, value);
        }
        if (typeof id === 'string' && !isReference && !value['@type']) {
          if (!parts.has(id)) parts.set(id, value);
        }
      }
      next.push(...Object.values(value).slice(0, MAX_ARRAY_LENGTH));
    }
    level = next;
  }
  return finish();
}

// This does not follow the references inside the result, so a cycle does no harm.
function createResolve(index: ReadonlyMap<string, JsonObject>): Resolve {
  let left = MAX_REFERENCES;
  let charsLeft = MAX_EXPANDED_CHARS;
  return (value) =>
    listOf(value).map((item) => {
      const id = isObject(item) ? item['@id'] : undefined;
      const target = typeof id === 'string' ? index.get(id) : undefined;
      if (!target || left <= 0 || charsLeft <= 0) return item;
      left--;
      charsLeft -= sizeOf(target, charsLeft);
      return charsLeft >= 0 ? target : item;
    });
}

function readIngredients(node: JsonObject): IngredientLine[] {
  // `ingredients` is the older name.
  for (const value of [node.recipeIngredient, node.ingredients]) {
    const lines =
      typeof value === 'string' ? cleanLines(value) : textsOf(value);
    if (lines.length) {
      return lines.slice(0, MAX_INGREDIENTS).map((full) => {
        const line = full.slice(0, MAX_INGREDIENT_LENGTH);
        // 'For the sauce:'. The exporter gives the heading 'Or' another meaning.
        const isHeading = /^[^\d:]+:$/.test(line) && !/^or:$/i.test(line);
        return isHeading
          ? { heading: removeEndingColon(line) }
          : { text: line };
      });
    }
  }
  return [];
}

function readSteps(value: unknown, resolve: Resolve, depth = 0): Step[] {
  if (depth >= MAX_DEPTH) return [];
  const steps: Step[] = [];

  for (const item of listOf(value)) {
    if (typeof item === 'string') {
      for (const line of cleanLines(item)) {
        // '1. Mix' or 'Step 1: Mix'
        steps.push({ text: line.replace(/^(?:step )?\d{1,3} ?[.):] /i, '') });
      }
    } else if (isObject(item)) {
      steps.push(...readStepNode(item, resolve, depth));
    }
    if (steps.length >= MAX_ARRAY_LENGTH) break;
  }
  return steps.slice(0, MAX_ARRAY_LENGTH);
}

// A HowToStep, a HowToSection, an ItemList, a ListItem, ...
function readStepNode(
  node: JsonObject,
  resolve: Resolve,
  depth: number,
): Step[] {
  if (isObject(node.item)) return readSteps(node.item, resolve, depth + 1);

  const name = firstText(node.name);
  const inner = readSteps(node.itemListElement, resolve, depth + 1);

  if (inner.length && !hasType(node, 'HowToStep')) {
    // The heading of a section goes on its first step.
    const first = inner.find((step) => !step.isTip) ?? inner[0];
    const section = hasType(node, 'ItemList') ? undefined : name;
    const header = compact([section, first.header]).join(': ');
    return header
      ? inner.map((step) => (step === first ? { ...step, header } : step))
      : inner;
  }

  // A step can hold its text in HowToDirection and HowToTip items.
  const text =
    firstText(node.text) ??
    (inner.map((step) => step.text).join(' ') ||
      (firstText(node.description) ?? name));
  if (!text) return [];

  const step: Step = { text };
  // Many sites repeat the start of the text, or a number, as the name.
  const start = name?.replace(/(?:\.{3}|…)$/, '').trim();
  if (start && !text.startsWith(start) && !/^step ?\d*$/i.test(start)) {
    step.header = name?.replace(/ ?:$/, '');
  }
  const image = firstUrl(resolve(node.image), imageKeys);
  if (image) step.image = image;
  if (hasType(node, 'HowToTip')) step.isTip = true;
  return [step];
}

function readServings(value: unknown): string | undefined {
  // Of ['4', '4 servings'], take the one with a unit.
  const texts = textsOf(value);
  return texts.find((text) => /\p{L}/u.test(text)) ?? texts[0];
}

// The date goes into HTML, so accept only what a date needs.
function readDate(value: unknown): string | undefined {
  const text = firstText(value);
  return text && /^[\p{L}\d ,:+./-]{1,40}$/u.test(text) ? text : undefined;
}

function readNutrition(value: unknown): Nutrition | undefined {
  const node = listOf(value).find(isObject);
  const nutrition: Nutrition = {};
  for (const key of nutritionKeys) {
    const text = firstText(node?.[key]);
    if (text) nutrition[key] = text;
  }
  return Object.keys(nutrition).length ? nutrition : undefined;
}

function readRating(value: unknown): Rating | undefined {
  const node = listOf(value).find(isObject);
  const rating = numberOf(node?.ratingValue);
  if (rating === undefined) return undefined;
  const count = numberOf(node?.ratingCount) ?? numberOf(node?.reviewCount);
  return count === undefined ? { value: rating } : { value: rating, count };
}

function readRecipe(node: JsonObject, resolve: Resolve): JsonLdPage {
  const { description } = node;
  return {
    title: firstText(node.name) ?? firstText(node.headline),
    // Some sites give the address of the author's page instead of a name.
    authors: textsOf(resolve(node.author)).filter(
      (name) => !/^https?:/i.test(name),
    ),
    datePublished: readDate(node.datePublished),
    servings: readServings(node.recipeYield ?? node.yield),
    image: firstUrl(resolve(node.image), imageKeys),
    video: firstUrl(resolve(node.video), videoKeys),
    summaries:
      typeof description === 'string'
        ? cleanLines(description)
        : textsOf(description),
    ingredients: readIngredients(node),
    procedures: readSteps(node.recipeInstructions, resolve),
    prepTime: durationOf(node.prepTime),
    cookTime: durationOf(node.cookTime),
    totalTime: durationOf(node.totalTime),
    categories: termsOf(node.recipeCategory),
    cuisines: termsOf(node.recipeCuisine),
    keywords: termsOf(node.keywords),
    nutrition: readNutrition(resolve(node.nutrition)),
    rating: readRating(resolve(node.aggregateRating)),
  };
}

// How much of a recipe a page has. A card that links to another recipe often has
// only a title.
function score({ title, ingredients, procedures }: JsonLdPage): number {
  return (
    (title ? 1 : 0) + (ingredients.length ? 2 : 0) + (procedures.length ? 2 : 0)
  );
}

// The first of the most complete recipes.
function pickRecipe(
  recipes: JsonObject[],
  resolve: Resolve,
): JsonLdPage | undefined {
  let best: JsonLdPage | undefined;
  for (const node of recipes) {
    const page = readRecipe(node, resolve);
    if (score(page) > (best ? score(best) : 0)) best = page;
  }
  return best;
}

// Read the schema.org Recipe in the JSON-LD of a page. Returns undefined if there is
// none.
export function extractJsonLd(html: string): JsonLdPage | undefined {
  const { recipes, resolve } = findRecipes(readBlocks(html));
  return pickRecipe(recipes, resolve);
}

// The same, but reads the microdata of a page without a recipe in JSON-LD.
export function extract(html: string): JsonLdPage | undefined {
  return (
    extractJsonLd(html) ??
    pickRecipe(readMicrodata(html), createResolve(new Map()))
  );
}
