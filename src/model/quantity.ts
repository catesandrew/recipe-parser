import {
  type Amount,
  findUnit,
  kindOf,
  type Unit,
  type UnitKind,
} from '../parsing/units';
import type {
  Ingredient,
  IngredientGroup,
  ParsedIngredient,
} from './ingredient';

/** An amount that a program can calculate with. */
export interface NormalizedQuantity {
  /** Missing when the text has no number, or one that is ambiguous. */
  amount?: Amount;
  /** Missing when the text has no unit, or an unknown one. */
  unit?: Unit;
  /** What `unit` measures. */
  kind?: UnitKind;
  /** The rest of the text: `14 oz` for `2 (14 oz) cans`, or `to taste`. */
  note?: string;
  /** The text that was normalized. */
  text: string;
}

const words: ReadonlyMap<string, number> = new Map([
  ['a', 1],
  ['an', 1],
  ['one', 1],
  ['two', 2],
  ['three', 3],
  ['four', 4],
  ['five', 5],
  ['six', 6],
  ['seven', 7],
  ['eight', 8],
  ['nine', 9],
  ['ten', 10],
  ['eleven', 11],
  ['twelve', 12],
  ['half', 0.5],
  ['half a', 0.5],
  ['half an', 0.5],
  ['a half', 0.5],
  ['one half', 0.5],
  ['one-half', 0.5],
]);

// The longest first, because a regular expression takes the first that matches.
const wordPattern = [...words.keys()]
  .sort((a, b) => b.length - a.length)
  .join('|');

// '1 1/2', '1-1/2', '1 and 1/2', '1/2', '1,000', '1.5', '.5' or 'two'. A number does
// not count when it is cut from a longer one, or when it is a size or percentage:
// '14-ounce', '2 inch', '2%'.
const number =
  '(?:' +
  '(?:\\d+(?: and | |-))?\\d+/0*[1-9]\\d*|\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?|\\.\\d+' +
  ')(?![.,/]?\\d)(?! ?- ?[a-z"]| ?(?:inch|["%°]))' +
  `|(?:${wordPattern})(?![\\w-])(?! (?:few|little|couple)\\b)`;

const rangePattern = new RegExp(
  `^(${number})(?: ?[-\u2013\u2014] ?| to | or )(${number})`,
  'i',
);
const numberPattern = new RegExp(`^(${number})`, 'i');

// After one of these, the number is only a part of the amount.
const continues = /^ ?(?:[-\u2013\u2014+/*×]|(?:and|or|to|by|x|plus)\b)/i;

// The same after the unit: '1 cup plus 2 tablespoons', '1 cup to 2 cups'.
const continuesAfterUnit = new RegExp(
  `^(?:[-\u2013\u2014+]|(?:and|to|plus)\\b) ?(?:${number})`,
  'i',
);

const approximately = /^(?:about|approximately|approx\.?|around|roughly|~) ?/i;
const sizes = /^(?:extra[- ]large|large|medium|small|mini|whole)(?![\w-])/i;

// '1½' and '1 ½' -> '1 1/2'
function cleanText(text: string): string {
  return text
    .replace(
      /[\u00bc-\u00be\u2150-\u215e]/g,
      (char) => ` ${char.normalize('NFKC')}`,
    )
    .replaceAll('\u2044', '/')
    .replace(/\s+/g, ' ')
    .trim();
}

function parseNumber(text: string): number {
  const word = words.get(text.toLowerCase());
  if (word !== undefined) return word;

  const fraction = /^(?:(\d+)\D+)?(\d+)\/(\d+)$/.exec(text);
  if (!fraction) return Number(text.replaceAll(',', ''));
  const [, whole = '0', numerator, denominator] = fraction;
  return Number(whole) + Number(numerator) / Number(denominator);
}

function parseAmount(
  text: string,
): { amount: Amount; rest: string } | undefined {
  const range = rangePattern.exec(text);
  // '1-1/2' is one and a half, not a range.
  const isMixed = range && /^\d+-\d+\/\d+$/.test(range[0]);
  const match = range && !isMixed ? range : numberPattern.exec(text);
  if (!match) return undefined;

  const rest = text.slice(match[0].length);
  const numbers = match.slice(1).map(parseNumber);
  if (continues.test(rest) || !numbers.every(Number.isFinite)) return undefined;

  const min = Math.min(...numbers);
  const max = Math.max(...numbers);
  return { amount: min === max ? min : { min, max }, rest: rest.trim() };
}

// A loop, because the regular expression /[,;:]+$/ takes quadratic time.
function trimPunctuation(text: string): string {
  let end = text.length;
  while (end > 0 && ',;:'.includes(text.charAt(end - 1))) end--;
  return text.slice(0, end);
}

// Find the unit at the start, as in 'ounces each', or at the end, as in '14-ounce can'.
function parseUnit(text: string): { unit?: Unit; rest: string } {
  const tokens = text.split(' ');
  for (const [start, end] of [
    [0, 2],
    [0, 1],
    [-2, undefined],
    [-1, undefined],
  ] as const) {
    const name = tokens.slice(start, end).join(' ');
    const unit = findUnit(trimPunctuation(name));
    if (unit) {
      const others = start === 0 ? tokens.slice(end) : tokens.slice(0, start);
      return { unit, rest: others.join(' ') };
    }
  }
  return { rest: text };
}

/**
 * Parse an amount and its unit. The text is a quantity, optionally with a
 * measurement, but without the name of the ingredient.
 *
 * It never guesses: what it does not understand has no `amount` or no `unit`.
 *
 * @example
 * ```ts
 * normalizeQuantity('1 1/2 cups');
 * // { amount: 1.5, unit: 'cup', kind: 'volume', text: '1 1/2 cups' }
 * normalizeQuantity('2 (14 oz) cans');
 * // { amount: 2, unit: 'can', kind: 'count', note: '14 oz', text: '2 (14 oz) cans' }
 * normalizeQuantity('1-2').amount;
 * // { min: 1, max: 2 }
 * ```
 */
export function normalizeQuantity(text: string): NormalizedQuantity {
  const notes: string[] = [];
  let rest = cleanText(text);

  const qualifier = approximately.exec(rest)?.[0];
  if (qualifier) {
    notes.push(qualifier.trim());
    rest = rest.slice(qualifier.length);
  }

  const parsed = parseAmount(rest);
  if (!parsed) {
    // 'pinch', or text such as 'to taste'
    const unit = findUnit(rest);
    if (!unit) notes.push(rest);
    return build(text, undefined, unit, notes);
  }

  rest = parsed.rest
    .replace(/\(([^()]*)\)/g, (_match, inner: string) => {
      notes.push(inner.trim());
      return ' ';
    })
    .replace(/\s+/g, ' ')
    .trim();

  const size = sizes.exec(rest)?.[0];
  if (size) {
    notes.push(size);
    rest = rest.slice(size.length).trim();
  }

  const { unit, rest: others } = parseUnit(rest);
  if (continuesAfterUnit.test(others)) {
    return build(text, undefined, undefined, [cleanText(text)]);
  }
  notes.push(others.replace(/^[\s,;:]+/, ''));
  // '2 large' counts things.
  return build(text, parsed.amount, unit ?? (size ? 'each' : undefined), notes);
}

function build(
  text: string,
  amount: Amount | undefined,
  unit: Unit | undefined,
  notes: readonly string[],
): NormalizedQuantity {
  const note = notes.filter(Boolean).join(', ');
  return {
    ...(amount !== undefined && { amount }),
    ...(unit && { unit, kind: kindOf(unit) }),
    ...(note && { note }),
    text,
  };
}

function normalizeOne(ingredient: Ingredient): Ingredient {
  const {
    quantity,
    measurement = '',
    description = '',
    direction = '',
  } = ingredient;

  // The parsers leave a unicode fraction in the description: '1½ cups milk' is 1 cup
  // of '½ milk'. Put it back.
  const fraction = /^[\u00bc-\u00be\u2150-\u215e]/.exec(description)?.[0];
  const quantityText = [quantity, fraction].filter(Boolean).join(' ');

  if (quantityText) {
    const { text, ...rest } = normalizeQuantity(
      `${quantityText} ${measurement}`.trim(),
    );
    const isCount = rest.amount !== undefined && !rest.unit && !measurement;
    return {
      ...ingredient,
      normalized: {
        ...rest,
        // '2' limes
        ...(isCount && { unit: 'each', kind: 'count' }),
        text,
      },
    };
  }

  // A 'pinch' without a number. Other measurements, such as the 'half' of
  // 'half-and-half', are not an amount.
  const unit = findUnit(measurement);
  if (unit) {
    return {
      ...ingredient,
      normalized: build(measurement, undefined, unit, []),
    };
  }

  const note = /\b(?:to taste|as needed)\b/i.exec(
    `${description} ${direction}`,
  )?.[0];
  return note
    ? { ...ingredient, normalized: { note, text: note } }
    : { ...ingredient };
}

/**
 * Add the field `normalized` to what `parseIngredient` returns. The argument does
 * not change, and neither does any other field.
 *
 * An ingredient without a quantity, such as `Cooking spray`, gets no `normalized`.
 *
 * @example
 * ```ts
 * normalizeIngredient({ quantity: '2', description: 'limes' });
 * // {
 * //   quantity: '2',
 * //   description: 'limes',
 * //   normalized: { amount: 2, unit: 'each', kind: 'count', text: '2' }
 * // }
 * ```
 */
export function normalizeIngredient(parsed: Ingredient): Ingredient;
export function normalizeIngredient(parsed: IngredientGroup): IngredientGroup;
export function normalizeIngredient(parsed: Ingredient[]): Ingredient[];
export function normalizeIngredient(parsed: ParsedIngredient): ParsedIngredient;
export function normalizeIngredient(
  parsed: ParsedIngredient,
): ParsedIngredient {
  if (Array.isArray(parsed)) return parsed.map(normalizeOne);
  if (!parsed.isDivider) return normalizeOne(parsed);
  return { ...parsed, ingredients: parsed.ingredients.map(normalizeOne) };
}
