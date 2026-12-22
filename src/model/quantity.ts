import {
  addPart,
  type Amount,
  findLeadingUnit,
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
  /**
   * The rest of the text: `14 oz` for `2 (14 oz) cans`, or `to taste`. When
   * `uncertain` is set, the text that is not clear.
   */
  note?: string;
  /**
   * Set when there is a number, but the amount or its unit is not clear, as in
   * `1 cup minus 1 tbsp`. The missing field is then left out, not guessed.
   */
  uncertain?: true;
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
// not count when it is cut from a longer one, such as '1e3', or when it is a size or percentage:
// '14-ounce', '2 inch', '2%'.
const number =
  '(?:' +
  '(?:\\d+(?: and | |-))?\\d+/0*[1-9]\\d*|\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?|\\.\\d+' +
  ')(?![.,/]?\\d|e\\d)(?! ?- ?[a-z"]| ?(?:inch|["%°]))' +
  `|(?:${wordPattern})(?![\\w-])(?! (?:few|little|couple)\\b)`;

const rangePattern = new RegExp(
  `^(${number})(?: ?[-\u2013\u2014] ?| to | or )(${number})`,
  'i',
);
const numberPattern = new RegExp(`^(${number})`, 'i');

// After one of these, the number is only a part of the amount.
const continues = /^ ?(?:[-\u2013\u2014+/*×]|(?:and|or|to|by|x|plus)\b)/i;

// What can join the second part of an amount: '1 cup plus 2 tablespoons'. The others
// do not add up: '1 cup minus 1 tablespoon', '1 cup to 2 cups', '1 cup/240 ml'.
const joiner = /^(?:[,+]|(?:and|plus)\b) ?/i;
const otherJoiner = new RegExp(
  `^(?:[-\u2013\u2014+/*×]|(?:and|minus|less|or|plus|to)\\b) ?(?:${number})`,
  'i',
);

// '2 x 400g'
const times = /^ ?[x×] ?(?=[\d.])/i;

// A number that is left over, except in a size: '2-inch', '14-ounce', '2%'.
const sizeWord = /^[\d./]+(?:-[a-z]|["%°])/i;
const numberWord =
  /\b(?:two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|half|(?:third|quarter|fourth|fifth|sixth|eighth)s?)(?![\w-])/i;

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

  const [min = 0, max = min] = numbers;
  // '1 1/2 to 1/2' is what the parsers make of '1 1/2 1/2'.
  if (min > max) return undefined;
  return { amount: min === max ? min : { min, max }, rest: rest.trim() };
}

function hasNumber(text: string): boolean {
  if (numberWord.test(text)) return true;
  const tokens = text.split(' ');
  return tokens.some(
    (token, index) =>
      /\d/.test(token) &&
      !sizeWord.test(token) &&
      !/^inch/i.test(tokens[index + 1] ?? ''),
  );
}

// An amount of mass or volume at the start: '4 oz' in '4 oz beef'.
function parseMeasure(
  text: string,
): { text: string; amount: Amount; unit: Unit; rest: string } | undefined {
  const parsed = parseAmount(text);
  const found = parsed && findLeadingUnit(parsed.rest);
  if (!found || kindOf(found.unit) === 'count') return undefined;
  return {
    text: text.slice(0, text.length - found.rest.length).trim(),
    amount: parsed.amount,
    unit: found.unit,
    rest: found.rest,
  };
}

// The size after '2 x', which can have a hyphen: '400g tins', '14-ounce cans'.
function parsePackage(text: string): ReturnType<typeof parseMeasure> {
  return parseMeasure(text.replace(/^([\d.,/]+)-(?=[a-z])/i, '$1 '));
}

// A loop, because the regular expression /[,;:]+$/ takes quadratic time.
function trimPunctuation(text: string): string {
  let end = text.length;
  while (end > 0 && ',;:'.includes(text.charAt(end - 1))) end--;
  return text.slice(0, end);
}

// Find the unit at the start, as in 'ounces each', or at the end, as in '14-ounce can'.
function parseUnit(text: string): { unit?: Unit; rest: string } {
  const leading = findLeadingUnit(text);
  if (leading) return leading;

  const tokens = text.split(' ');
  for (const start of [-2, -1]) {
    const unit = findUnit(trimPunctuation(tokens.slice(start).join(' ')));
    if (unit) return { unit, rest: tokens.slice(0, start).join(' ') };
  }
  return { rest: text };
}

/**
 * Parse an amount and its unit. The text is a quantity, optionally with a
 * measurement, but without the name of the ingredient.
 *
 * It never guesses: what it does not understand has no `amount` or no `unit`. Two parts
 * add up only if they have one system and the second is smaller than one unit of the
 * first: `1 lb 4 oz` is 1.25 lb, but `1 cup 240 ml` is `uncertain`.
 *
 * @example
 * ```ts
 * normalizeQuantity('1 1/2 cups');
 * // { amount: 1.5, unit: 'cup', kind: 'volume', text: '1 1/2 cups' }
 * normalizeQuantity('2 (14 oz) cans');
 * // { amount: 2, unit: 'can', kind: 'count', note: '14 oz', text: '2 (14 oz) cans' }
 * normalizeQuantity('1-2').amount;
 * // { min: 1, max: 2 }
 * normalizeQuantity('2 x 400g tins');
 * // { amount: 2, unit: 'tin', kind: 'count', note: '400g', text: '2 x 400g tins' }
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

  const multiple = parseMultiple(rest);
  if (multiple) {
    notes.push(multiple.note, multiple.rest);
    return hasNumber(multiple.rest)
      ? unclear(text)
      : build(text, multiple.amount, multiple.unit, notes);
  }

  const parsed = parseAmount(rest);
  if (!parsed) {
    // 'pinch', or text such as 'to taste'
    const unit = findUnit(rest);
    if (!unit && (/\d/.test(rest) || numberPattern.test(rest))) {
      return unclear(text);
    }
    if (!unit) notes.push(rest);
    return build(text, undefined, unit, notes);
  }

  let { amount } = parsed;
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

  const { unit, rest: afterUnit } = parseUnit(rest);
  let others = afterUnit;
  const part = unit && parseMeasure(others.replace(joiner, ''));
  if (part && kindOf(unit) !== 'count') {
    // '1 lb 4 oz'
    const sum =
      typeof amount === 'number' && typeof part.amount === 'number'
        ? addPart(amount, unit, part.amount, part.unit)
        : undefined;
    if (sum === undefined) return unclear(text);
    amount = sum;
    others = part.rest;
  } else if (part && !part.rest && /^[\d.]/.test(others)) {
    // '2 14 oz cans', '1 package 10 ounces'
    notes.push(others);
    others = '';
  }

  // '2 to 14 oz cans' is what the parsers make of '2 14 oz cans'.
  const container = findLeadingUnit(others)?.unit;
  const isPackageSize =
    typeof amount !== 'number' &&
    unit !== undefined &&
    kindOf(unit) !== 'count' &&
    container !== undefined &&
    container !== 'each';
  if (isPackageSize || hasNumber(others) || otherJoiner.test(others)) {
    return unclear(text);
  }
  notes.push(others.replace(/^[\s,;:]+/, ''));
  // '2 large' counts things.
  return build(text, amount, unit ?? (size ? 'each' : undefined), notes);
}

// '2 x 400g tins' is 2 tins with the note '400g'.
function parseMultiple(
  text: string,
): { amount: Amount; unit: Unit; note: string; rest: string } | undefined {
  const count = numberPattern.exec(text)?.[0];
  const sign = count && times.exec(text.slice(count.length))?.[0];
  if (!sign) return undefined;

  const amount = parseNumber(count);
  const size = parsePackage(text.slice(count.length + sign.length));
  if (!size || !Number.isFinite(amount)) return undefined;
  const container = findLeadingUnit(size.rest);
  return {
    amount,
    unit: container?.unit ?? 'each',
    note: size.text,
    rest: container ? container.rest : size.rest,
  };
}

function unclear(text: string): NormalizedQuantity {
  return { note: cleanText(text), uncertain: true, text };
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
