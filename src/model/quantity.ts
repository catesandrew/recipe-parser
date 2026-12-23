import { isUnclearAmount } from '../parsing/amounts';
import { plural } from '../parsing/inflect';
import {
  addPart,
  type Amount,
  findLeadingUnit,
  findUnit,
  isAmount,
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

const ones = [
  'one',
  'two',
  'three',
  'four',
  'five',
  'six',
  'seven',
  'eight',
  'nine',
];
const tens = [
  'twenty',
  'thirty',
  'forty',
  'fifty',
  'sixty',
  'seventy',
  'eighty',
  'ninety',
];
const words: ReadonlyMap<string, number> = new Map([
  ...[
    'zero',
    ...ones,
    'ten',
    'eleven',
    'twelve',
    'thirteen',
    'fourteen',
    'fifteen',
    'sixteen',
    'seventeen',
    'eighteen',
    'nineteen',
  ].map((word, value) => [word, value] as const),
  ...tens.map((word, index) => [word, 10 * (index + 2)] as const),
]);
// 'twenty five' is 25, and never the 20 of something.
const onesPattern = `(?:${ones.join('|')})`;
const tensPattern = `(?:${tens.join('|')})`;
const wordPattern =
  `${tensPattern}(?:[ -]${onesPattern}|(?![ -]${onesPattern}\\b))|` +
  [...words.keys()].filter((word) => !tens.includes(word)).join('|');

// 'half', 'a half', 'two thirds', 'three-quarters of a'. No others, because 'two quarters'
// or 'four thirds' can also count things.
const fractionPattern =
  '(?:(?:(?:an?|one)[ -])?(?:half|quarter)|(?:an?|one)[ -]third|two[ -]thirds|three[ -]quarters)' +
  '(?: (?:of )?an?)?';

// '1 1/2', '1-1/2', '1 and 1/2', '1/2', '1,000', '1.5', '.5', 'two', 'one and a half' or
// 'half a'. A number does
// not count when it is cut from a longer one, such as '1e3', or when it is a size or percentage:
// '14-ounce', '2 inch', '2%'.
const number =
  '(?:' +
  `(?:(?:\\d+|${wordPattern}) and )?${fractionPattern}(?![\\w-]| inch)|` +
  `(?:${wordPattern}) and \\d+/0*[1-9]\\d*(?![/\\d])|(?:` +
  '(?:\\d+(?: and | |-))?\\d+/0*[1-9]\\d*|\\d{1,3}(?:,\\d{3})+|\\d+(?:\\.\\d+)?|\\.\\d+' +
  ')(?![.,/]?\\d|e\\d)(?! ?- ?[a-z"]| ?(?:inch|["%°]))' +
  `|(?:${wordPattern}|an?)(?![\\w-])(?! (?:few|little|couple|hundred|thousand)\\b))`;

const rangePattern = new RegExp(
  `^(${number})(?: ?[-\u2013\u2014] ?| to | or )(${number})`,
  'i',
);
const numberPattern = new RegExp(`^(${number})`, 'i');

// After one of these, the number is only a part of the amount.
const continues = /^ ?(?:[-\u2013\u2014+&/*×]|(?:and|or|to|by|x|plus)\b)/i;

// What can join the second part of an amount: '1 cup plus 2 tablespoons'. The others
// do not add up: '1 cup minus 1 tablespoon', '1 cup to 2 cups', '1 cup/240 ml'.
const joiner = /^(?:[,+&]|(?:and|plus)\b) ?/i;
const otherJoiner = new RegExp(
  `^(?:[-\u2013\u2014+/*×]|(?:and|minus|less|or|plus|to)\\b) ?(?:${number})`,
  'i',
);

// '2 x 400g'
const times = /^ ?[x×] ?(?=[\d.])/i;

// A number that is left over, except in a size: '2-inch', '14-ounce', '2%'.
const sizeWord = /^[\d./]+(?:-[a-z]|["%°])/i;
const numberWord = new RegExp(
  `\\b(?:(?:${[...words.keys()].slice(2).join('|')}|hundred|thousand|half|` +
    `(?:third|quarter|fourth|fifth|sixth|eighth)s?)(?![\\w-])|${tensPattern}\\b)`,
  'i',
);

const approximately =
  /^(?:about|approximately|approx\.?|around|roughly|~|(?:heaping|heaped|rounded|level|scant|generous)(?= )) ?/i;
// The words before a unit that do not change what it measures. They become a note. Another
// word can change it, as in `1 metric cup`, so then the amount is uncertain.
const qualifiers =
  /^(?:heaping|heaped|rounded|level|scant|generous|good|healthy|hefty|full|(?:extra[- ])?large|medium|small|big|tiny|(?:(?:lightly|loosely|firmly|tightly) )?packed|us|u\.s\.)(?![\w-]) ?/i;
const packages: ReadonlySet<Unit> = new Set<Unit>([
  'bag',
  'bottle',
  'box',
  'can',
  'container',
  'envelope',
  'jar',
  'package',
  'packet',
  'pouch',
  'tin',
]);
const sizes = /^(?:extra[- ]large|large|medium|small|mini|whole)(?![\w-])/i;

// The '1/2-inch pieces' of '1 1/2-inch pieces', and the '1/2-inch piece' of one piece.
const inchFraction = /^\d+\/\d+ ?-? ?(?:inch|")/i;
const inchPiece = /^\d+\/\d+ ?-? ?inch piece(?!\w)/i;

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
  // '1 and 1/2', 'one and a half'
  const parts = text.split(/ and /i);
  if (parts.length > 1) {
    return parts.map(parseNumber).reduce((sum, part) => sum + part);
  }
  if (/^[a-z]/i.test(text)) return parseWords(text);

  const fraction = /^(?:(\d+)\D+)?(\d+)\/(\d+)$/.exec(text);
  if (!fraction) return Number(text.replaceAll(',', ''));
  const [, whole = '0', numerator, denominator] = fraction;
  return Number(whole) + Number(numerator) / Number(denominator);
}

// 'two', 'twenty five', 'a', 'half an', 'three quarters of a'
function parseWords(text: string): number {
  const [first = '', last = first] = text
    .toLowerCase()
    .replace(/(?<=\w) (?:of )?an?$/, '')
    .split(/[ -]/);
  const numerator = words.get(first) ?? 1;
  if (last === 'half') return numerator / 2;
  if (last.startsWith('third')) return numerator / 3;
  if (last.startsWith('quarter')) return numerator / 4;
  return last === first ? numerator : numerator + (words.get(last) ?? 0);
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

// The qualifiers in front of a unit: 'heaping' in 'heaping cup flour', 'large' in 'large pinch'.
function findQualifier(text: string): string {
  let rest = text;
  for (let match; (match = qualifiers.exec(rest)?.[0]);) {
    rest = rest.slice(match.length);
  }
  return findLeadingUnit(rest)
    ? text.slice(0, text.length - rest.length).trim()
    : '';
}

// An unknown word before a unit, and a food after it: 'metric cup milk', but not 'bay
// leaves', which are things to count, or 'peanut butter cups'.
function hasUnknownQualifier(text: string): boolean {
  const tokens = text.split(' ', 4);
  return [1, 2].some((index) => {
    const name = tokens[index] ?? '';
    const unit = name.length > 1 ? findUnit(name) : undefined;
    return (
      unit !== undefined &&
      (kindOf(unit) !== 'count' || packages.has(unit)) &&
      tokens.length > index + 1 &&
      tokens
        .slice(0, index)
        .every((token) => /^[a-z][a-z'\u2019-]*$/i.test(token))
    );
  });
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
    // 'pinch', 'large pinch', or text such as 'to taste'
    const size = findQualifier(rest);
    const unit = findUnit(rest.slice(size.length));
    // 'half-and-half' is a food.
    const hasAmount =
      numberPattern.test(rest) ||
      /\d/.test(rest) ||
      numberWord.test(rest.replace(/\bhalf(?:-| )and(?:-| )half\b/i, ''));
    if (!unit && hasAmount) return unclear(text);
    notes.push(unit ? size : rest);
    return build(text, undefined, unit, notes);
  }

  // 'a 2 1/2-inch piece' and 2 pieces of 1/2 inch look the same. Only one piece is clear.
  // With '\u00bd', the fraction is still in the description, and an uncertain amount would
  // leave it in the name of the shopping item.
  if (
    inchFraction.test(parsed.rest) &&
    !/[\u00bc-\u00be\u2150-\u215e]/.test(text) &&
    !(parsed.amount === 1 && inchPiece.test(parsed.rest))
  ) {
    return unclear(text);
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

  const heaping = findQualifier(rest);
  if (heaping) {
    notes.push(heaping);
    rest = rest.slice(heaping.length).trim();
  }

  const { unit, rest: afterUnit } = parseUnit(rest);
  // '1 metric cup'
  if (unit && kindOf(unit) !== 'count' && !findLeadingUnit(rest)) {
    return unclear(text);
  }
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
  if (isTooWide(amount, unit)) {
    return { ...unclear(text), note: `wide range: ${cleanText(text)}` };
  }
  notes.push(others.replace(/^[\s,;:]+/, ''));
  // '2 large' counts things.
  return build(text, amount, unit ?? (size ? 'each' : undefined), notes);
}

// The parsers write ' to ' between two numbers without a word: '2 12 oz steaks' becomes
// '2 to 12 oz'. Hardly a cook asks for a range that wide, least of all of a measure.
function isTooWide(amount: Amount, unit: Unit | undefined): boolean {
  const limit = unit && kindOf(unit) !== 'count' ? 4 : 10;
  return typeof amount === 'object' && amount.max >= limit * amount.min;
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

/**
 * Check a `normalized` that a caller passes, who can write anything in JavaScript. What
 * is not a valid amount and unit becomes `uncertain`.
 */
export function checkNormalized(value: unknown): NormalizedQuantity {
  const given = (value ?? {}) as Record<keyof NormalizedQuantity, unknown>;
  const { amount, unit, note } = given;
  const text = typeof given.text === 'string' ? given.text : '';
  const known = typeof unit === 'string' ? findUnit(unit) : undefined;
  if (
    given.uncertain ||
    (amount !== undefined && !isAmount(amount)) ||
    (unit !== undefined && known !== unit)
  ) {
    return typeof note === 'string' && note
      ? { note, uncertain: true, text }
      : { ...(text && { note: cleanText(text) }), uncertain: true, text };
  }
  return build(
    text,
    typeof amount === 'object' ? { min: amount.min, max: amount.max } : amount,
    known,
    typeof note === 'string' ? [note] : [],
  );
}

// What cannot follow a number that stands alone: a size, a cut number or a joiner, as in
// '-inch pieces', '000 g', 'quarter cup' and '-2 cups'.
const continuesNumber =
  /^(?:[-\u2013\u2014+&/*×%°\d]|\.\d|"(?![a-z])|e\d|(?:x|to|or|and|plus|minus|less|inch|inches|half|third|quarter|fourth|fifth|sixth|eighth)(?![\w'\u2019-]))/i;

// These letters are units only before the name of a food: 'T butter', but not 'T bone'.
const isLetterUnit = /^[tc]\.?$/i;
const isFood = /^(?!bone\b)[a-z]{2}/i;

// Enough to show what is not clear.
function start(text: string): string {
  return text.split(' ', 3).join(' ');
}

// The unit with its size: 'pinch', or 'large pinch'. The parsers know only some of the words,
// and leave 'big pinch thyme', or the 'drizzle' of 'large drizzle', in the description.
function findUnitText(measurement: string, description: string): string {
  if (findUnit(measurement)) return measurement;
  const text = cleanText(`${measurement} ${description}`);
  const size = findQualifier(text);
  const found = size && findLeadingUnit(text.slice(size.length).trim());
  // 'large cloves' and 'good T bone steaks' are foods.
  if (
    !found ||
    (description && !found.rest) ||
    (isLetterUnit.test(found.name) && !isFood.test(found.rest))
  ) {
    return '';
  }
  return `${size} ${found.name}`;
}

// The '14-ounce cans' after the '1½' of '1½ 14-ounce cans tomatoes', with a food after it.
function findPackageSize(text: string): string | undefined {
  const [, size = '', unitName = '', container = ''] =
    /^(\d+(?:\.\d+)?(?: ?[\u00bc-\u00be\u2150-\u215e]| \d+\/\d+)?)[- ]?([a-z]+\.?) ([a-z]+) (?=[a-z])/i.exec(
      text,
    ) ?? [];
  const unit = findUnit(unitName);
  const packageUnit = findUnit(container);
  return unit &&
    kindOf(unit) !== 'count' &&
    packageUnit &&
    packages.has(packageUnit)
    ? `${size} ${unitName} ${container}`
    : undefined;
}

/**
 * Find the text of the amount. The parsers know only units that are written out, and one
 * number. The rest of the amount is still at the start of the description: '1 lb 4 oz
 * beef' has the quantity '1' and the description 'lb 4 oz beef'.
 */
function findAmountText(ingredient: Ingredient): {
  text: string;
  isClear: boolean;
} {
  const {
    quantity = '',
    measurement = '',
    description = '',
    alt = '',
  } = ingredient;
  const join = (...parts: string[]) => parts.filter(Boolean).join(' ');
  let rest = description;
  // '1½ cups milk' is 1 cup of '½ milk'. Put the fraction back.
  const fraction = /^[\u00bc-\u00be\u2150-\u215e]/.exec(rest)?.[0] ?? '';
  if (fraction) {
    rest = rest.slice(1).trimStart();
    const size =
      !measurement && /^\d*$/.test(quantity) && findPackageSize(rest);
    if (size) return { text: join(quantity, fraction, size), isClear: true };
    // '½-inch-thick steaks', '½-2 cups milk'
    if (continuesNumber.test(rest)) {
      const text = join(quantity, measurement, start(description));
      return { text, isClear: false };
    }
  }

  let text = join(quantity, fraction, measurement);
  if (!measurement) {
    const multiple = times.exec(rest)?.[0];
    const size = multiple && parsePackage(rest.slice(multiple.length));
    if (size) {
      const container = findLeadingUnit(size.rest)?.name ?? '';
      return {
        text: join(text, multiple.trim(), size.text, container),
        isClear: true,
      };
    }

    const heaping = findQualifier(rest);
    if (heaping) {
      text = join(text, heaping);
      rest = rest.slice(heaping.length).trim();
    }

    // The parsers cut '1,000 g flour' and '1 lb, 4 oz beef' at the comma.
    const leading = findLeadingUnit(rest);
    if (alt && (leading ? !leading.rest : !rest)) rest = join(rest, alt);
    if (continuesNumber.test(rest)) {
      return { text: join(text, start(rest)), isClear: false };
    }

    const found = findLeadingUnit(rest);
    if (!found) {
      return hasUnknownQualifier(rest)
        ? { text: join(text, start(rest)), isClear: false }
        : { text, isClear: true };
    }
    text = join(text, found.name);
    rest = found.rest;
    if (isLetterUnit.test(found.name) && !isFood.test(rest)) {
      return { text, isClear: false };
    }
  } else {
    const unitText = findUnitText(measurement, rest);
    if (unitText && unitText !== measurement) {
      text = join(quantity, fraction, unitText);
      rest = cleanText(`${measurement} ${rest}`).slice(unitText.length).trim();
    }
    rest ||= alt;
  }

  // '4 oz beef', 'plus 3 tbsp milk'
  const part = parseMeasure(rest.replace(joiner, ''));
  if (part) {
    const end = rest.length - part.rest.length;
    // A third part, as in '1 cup 2 tbsp 1 tsp milk', would get lost.
    const third = parseMeasure(part.rest.replace(joiner, ''));
    return { text: join(text, rest.slice(0, end).trim()), isClear: !third };
  }
  if (otherJoiner.test(rest)) {
    return { text: join(text, start(rest)), isClear: false };
  }
  // The parsers make '2 to 14' of '2 14 oz cans', so look at the word after the unit.
  const container = / to /.test(quantity) && findLeadingUnit(rest)?.name;
  return { text: join(text, container || ''), isClear: true };
}

// 'grain bread' after 'seven' and 'pot meal' after 'one': the number is a part of the name.
const isNamePart =
  /^(?:bean|cheese|course|grain|layer|minute|pan|pepper|pot|spice|star|way)\b/i;

/**
 * The parsers know only numbers in digits. They leave 'two thirds cup milk' in the
 * description, and make the measurement 'half' of 'half a cup milk'. Move the number to
 * the quantity.
 */
function findWordNumber(ingredient: Ingredient): Ingredient | undefined {
  const { measurement = '', description = '', ...others } = ingredient;
  // The measurement 'half' of 'half and half' is not an amount.
  const isHalf =
    /^half [a-z]/i.test(measurement) ||
    (/^half$/i.test(measurement) && /^(?:of )?an? /i.test(description));
  if (measurement && !isHalf) return undefined;

  const text = cleanText(`${measurement} ${description}`);
  const prefix = approximately.exec(text)?.[0] ?? '';
  const rest = text.slice(prefix.length);
  const number = (rangePattern.exec(rest) ?? numberPattern.exec(rest))?.[0];
  if (!number || (!prefix && /^\d/.test(number))) return undefined;
  return {
    ...others,
    quantity: prefix + number,
    description: rest.slice(number.length).trim(),
  };
}

// The start of 'three limes' in 'two three limes', and of 'twenty five-ounce steaks', which
// can also be steaks of 25 ounces.
const startsWithNumber = new RegExp(
  `^(?:(?:${wordPattern})(?![\\w-])|${tensPattern}[ -]${onesPattern}\\b)`,
  'i',
);

// 'two limes' and 'half an onion' count things. 'five spice powder' and 'a good oil' do
// not, or it is not clear.
function countsThings(quantity: string, description: string): boolean {
  if (!description || isNamePart.test(description)) return false;
  if (sizes.test(description)) return true;
  if (/^an?$/i.test(quantity)) return false;
  const last = description.slice(description.lastIndexOf(' ') + 1);
  return /^one$|half|third|quarter/i.test(quantity) || plural(last) === last;
}

const extraAmount = new RegExp(`(?<!\\S)(?:plus |\\+ ?)(?=${number})`, 'gi');

// Whether the amount at the start of `text` is of the same food as `name`: '2 tablespoons',
// '2 tablespoons more', '2 tablespoons melted' or '2 tablespoons butter', after 'butter'.
function isSameFood(text: string, name: string): boolean {
  const parsed = parseAmount(text);
  if (!parsed) return true;
  const rest = findLeadingUnit(parsed.rest)?.rest ?? parsed.rest;
  const [other = ''] = rest.split(
    /[,;(+]|(?<!\S)(?:as|for|if|plus|to)(?!\S)/i,
    1,
  );
  const lastWord = (words: string) =>
    trimPunctuation(words.trim()).split(' ').at(-1)?.toLowerCase() ?? '';
  const last = lastWord(other);
  return (
    /^$|^(?:additional|extra|more)$|[^e]ed$/.test(last) ||
    plural(last) === plural(lastWord(name))
  );
}

// '1 cup milk plus 2 tablespoons' and '1 cup sugar, plus 2 tablespoons for dusting' need more
// than the 1 cup. The amount of another food, as in '2 eggs plus 1 yolk', changes nothing. The
// 'plus' of '1 cup plus 2 tablespoons milk' is already in the amount.
function checkExtra(
  normalized: NormalizedQuantity,
  { description = '', direction = '' }: Ingredient,
): NormalizedQuantity {
  if (normalized.amount === undefined) return normalized;
  const name = cleanText(description);
  const line = cleanText(`${name} ${direction}`);
  const known = cleanText(normalized.text).match(extraAmount)?.length ?? 0;
  const extras = [...line.matchAll(extraAmount)].slice(known);
  const food = name.slice(0, extras[0]?.index);
  const extra = extras.find(({ index, 0: plus }) =>
    isSameFood(line.slice(index + plus.length), food),
  );
  return extra
    ? unclear(`${normalized.text} ${start(line.slice(extra.index))}`)
    : normalized;
}

function normalizeOne(ingredient: Ingredient): Ingredient {
  const {
    quantity,
    measurement = '',
    description = '',
    direction = '',
  } = ingredient;

  if (quantity || /^[\u00bc-\u00be\u2150-\u215e]/.test(description)) {
    const { text, isClear } = findAmountText(ingredient);
    const normalized = checkExtra(
      isClear ? normalizeQuantity(text) : unclear(text),
      ingredient,
    );
    const isCount =
      normalized.amount !== undefined && !normalized.unit && !measurement;
    return {
      ...ingredient,
      normalized: {
        ...normalized,
        // '2' limes
        ...(isCount && { unit: 'each', kind: 'count' }),
      },
    };
  }

  const worded = findWordNumber(ingredient);
  if (worded) {
    const { text, isClear } = findAmountText(worded);
    const normalized = checkExtra(
      isClear ? normalizeQuantity(text) : unclear(text),
      worded,
    );
    const { quantity: number = '', description: name = '' } = worded;
    if (normalized.unit || normalized.uncertain) {
      return { ...ingredient, normalized };
    }
    return {
      ...ingredient,
      normalized:
        countsThings(number, name) && !startsWithNumber.test(name)
          ? { ...normalized, unit: 'each', kind: 'count' }
          : unclear(start(`${number} ${name}`)),
    };
  }
  // The parsers leave an amount that is not clear, such as '1.5/2 cups', in the description.
  if (
    !measurement &&
    (startsWithNumber.test(description) || isUnclearAmount(description))
  ) {
    return { ...ingredient, normalized: unclear(start(description)) };
  }

  // A 'pinch' without a number. Other measurements, such as the 'half' of
  // 'half-and-half', are not an amount.
  const unitText = findUnitText(measurement, description);
  if (unitText) {
    return { ...ingredient, normalized: normalizeQuantity(unitText) };
  }

  const note = /\b(?:to taste|as needed)\b/i.exec(
    `${description} ${direction}`,
  )?.[0];
  if (note) return { ...ingredient, normalized: { note, text: note } };
  // The caller can have an amount from elsewhere.
  return ingredient.normalized === undefined
    ? { ...ingredient }
    : { ...ingredient, normalized: checkNormalized(ingredient.normalized) };
}

const wholeNumber = new RegExp(`^${number}$`, 'i');

// The number of a part that is nothing else: the '1' of '1 and a half cups milk'.
function findBareNumber(ingredient: Ingredient): string | undefined {
  const { quantity, measurement, description, alt } = ingredient;
  if (measurement || alt) return undefined;
  if (quantity) return description ? undefined : quantity;
  return description && wholeNumber.test(description) ? description : undefined;
}

// The parser copies the quantity of the first part to a part without one in digits. The
// '1 and a half cups milk' ends in 1 of 'a half cups milk'. Find the number of the part.
function findOwnNumber(
  ingredient: Ingredient,
  previous: Ingredient,
): Ingredient | undefined {
  const { quantity, description = '', ...others } = ingredient;
  if (quantity && quantity !== previous.quantity) return ingredient;
  if (/^[\u00bc-\u00be\u2150-\u215e]/.test(description)) {
    return {
      ...others,
      quantity: description.charAt(0),
      description: description.slice(1).trimStart(),
    };
  }
  return (
    findWordNumber({ ...others, description }) ??
    (quantity ? ingredient : undefined)
  );
}

// The parsers split '1 and a half cups milk' into '1' and 'a half cups milk'. A list from
// elsewhere can have '1' and '1/2 cups milk'. Join the parts to
// one ingredient. When that is not one clear amount, both parts are uncertain.
function joinNumber(
  first: Ingredient,
  second: Ingredient,
  joiner: string,
): Ingredient[] | undefined {
  const head = findBareNumber(first);
  const end = head && findOwnNumber(second, first);
  if (!end) return undefined;

  const quantity = `${head} ${joiner} ${end.quantity}`;
  const { direction = first.direction } = end;
  const joined = normalizeOne({
    ...end,
    quantity,
    ...(direction !== undefined && { direction }),
  });
  if (joined.normalized?.amount !== undefined) return [joined];
  const normalized = unclear(quantity);
  return [
    { ...first, normalized },
    { ...second, normalized },
  ];
}

// '1 cup sugar and a pinch of salt' gives the salt '1 cup' too, but it has its own amount. So
// does 'big pinch of salt', which has only a unit.
// The salt of '2 lb beef or 1 and 1/2 lb salt' has lost the '1' to the beef.
function normalizeNext(ingredient: Ingredient, previous: Ingredient) {
  const { quantity, measurement, ...others } = ingredient;
  if (
    / \d+$/.test(previous.description ?? '') &&
    /^\d+\/\d+$/.test(quantity ?? '')
  ) {
    return { ...ingredient, normalized: unclear(`${quantity}`) };
  }

  const isCopy =
    quantity &&
    quantity === previous.quantity &&
    measurement === previous.measurement;
  const own = isCopy ? normalizeOne(others).normalized : undefined;
  return own?.uncertain || own?.amount !== undefined || own?.unit
    ? { ...ingredient, normalized: own }
    : normalizeOne(ingredient);
}

// An amount and nothing else: the '1 cup' of '1 cup and 2 tablespoons milk'. But '2 cloves'
// are also a food.
function isOnlyAmount(ingredient: Ingredient): boolean {
  const { quantity, measurement, description, alt, normalized } = ingredient;
  if (alt || normalized?.amount === undefined) return false;
  if (!measurement && normalized.kind === 'count') return false;
  // Most have a name. This is the quick way to find it.
  if (description && description.length > normalized.text.length) return false;
  const letters = (...texts: (string | undefined)[]) =>
    cleanText(texts.filter(Boolean).join(' ')).replaceAll(' ', '').length;
  return (
    letters(quantity, measurement, description) === letters(normalized.text)
  );
}

// Whether two amounts can be one: '1 stick' and '2 tablespoons', but not '2 fillets' and
// '2 lemons'. A second part without an amount of its own has a copy of the first one.
function isNextPart(
  first: NormalizedQuantity | undefined,
  second: NormalizedQuantity | undefined,
): boolean {
  if (second?.amount === undefined || second.text === first?.text) return false;
  return (
    first?.unit === 'dozen' ||
    first?.kind !== 'count' ||
    second.kind !== 'count'
  );
}

// The parsers split '1 cup and 2 tablespoons milk' into '1 cup' and '2 tablespoons milk'.
// Join the parts to one ingredient like that of '1 cup 2 tablespoons milk'. When that is
// not one clear amount, all of the parts are uncertain.
function joinMeasures(
  first: Ingredient,
  ingredients: readonly Ingredient[],
  index: number,
): { joined: Ingredient[]; count: number } | undefined {
  const parts = [first];
  const texts = [first.normalized?.text];
  let joined = first;
  for (let last = first; isOnlyAmount(last);) {
    const next = ingredients[index + parts.length];
    const previous = ingredients[index + parts.length - 1];
    if (!next || !previous) break;
    const part = normalizeNext(next, previous);
    if (!isNextPart(last.normalized, part.normalized)) break;

    const { quantity, measurement, ...others } = next;
    const isCopy =
      quantity === previous.quantity && measurement === previous.measurement;
    const { direction = joined.direction } = next;
    joined = {
      ...(joined.quantity && { quantity: joined.quantity }),
      ...(joined.measurement && { measurement: joined.measurement }),
      ...others,
      description: [
        joined.description,
        'and',
        ...(isCopy ? [] : [quantity, measurement]),
        next.description,
      ]
        .filter(Boolean)
        .join(' '),
      ...(direction !== undefined && { direction }),
    };
    parts.push(part);
    texts.push(part.normalized?.text);
    last = part;
  }
  if (parts.length === 1) return undefined;

  const whole = normalizeOne(joined);
  const normalized = unclear(texts.join(' and '));
  return {
    joined:
      whole.normalized?.amount === undefined
        ? parts.map((part) => ({ ...part, normalized }))
        : [whole],
    count: parts.length,
  };
}

function normalizeParts(
  ingredients: readonly Ingredient[],
  joiner: string,
): Ingredient[] {
  const all: Ingredient[] = [];
  for (let index = 0; index < ingredients.length; index++) {
    const ingredient = ingredients[index] ?? {};
    const next = ingredients[index + 1];
    const previous = ingredients[index - 1];
    const joined = next && joinNumber(ingredient, next, joiner);
    if (joined) {
      all.push(...joined);
      index++;
      continue;
    }
    const normalized = previous
      ? normalizeNext(ingredient, previous)
      : normalizeOne(ingredient);
    const measures =
      joiner === 'and'
        ? joinMeasures(normalized, ingredients, index)
        : undefined;
    all.push(...(measures?.joined ?? [normalized]));
    index += (measures?.count ?? 1) - 1;
  }
  return all;
}

// '2 lb beef and pork' becomes '2' of 'lb beef' and '2' of 'pork'. The second one lost
// its unit, so it is not a count.
function normalizeAll(
  ingredients: readonly Ingredient[],
  joiner: string,
): Ingredient[] {
  const all = normalizeParts(ingredients, joiner);
  const [first] = all;
  const lostUnit =
    first?.normalized?.unit !== 'each' &&
    !first?.measurement &&
    first?.quantity;
  return all.map((ingredient) => {
    const { normalized, quantity } = ingredient;
    return lostUnit && quantity === lostUnit && normalized?.unit === 'each'
      ? { ...ingredient, normalized: unclear(normalized.text) }
      : ingredient;
  });
}

// '2 onions' and '1 onion' are counts, but '2 pork' is not.
function isCountable({ description = '', normalized }: Ingredient): boolean {
  const last = description.slice(description.lastIndexOf(' ') + 1);
  const { amount } = normalized ?? {};
  return (typeof amount === 'number' && amount <= 1) || plural(last) === last;
}

/**
 * Normalize a list that can hold the lines of a recipe, but also the parts of one line that
 * a caller has flattened. When all of them have one quantity, they can be the parts of one
 * line. In other lists, `2 lb beef` and `2 onions` are two lines, but the `2` of `pork`
 * lost its unit.
 */
export function normalizeFlat(
  ingredients: readonly Ingredient[],
): Ingredient[] {
  if (new Set(ingredients.map(({ quantity }) => quantity)).size === 1) {
    return normalizeAll(ingredients, 'and');
  }
  let lost: string | undefined;
  return normalizeParts(ingredients, 'and').map((ingredient) => {
    const { quantity, measurement, normalized } = ingredient;
    if (normalized?.unit !== 'each') {
      lost = measurement ? undefined : quantity;
      return ingredient;
    }
    if (!lost || quantity !== lost || isCountable(ingredient)) {
      lost = undefined;
      return ingredient;
    }
    return { ...ingredient, normalized: unclear(normalized.text) };
  });
}

/**
 * Add the field `normalized` to what `parseIngredient` returns. The argument does
 * not change, and neither does any other field, with one exception. The parsers split
 * `1 and a half cups milk` into two ingredients, `1` and `a half cups milk`. They are joined
 * to one with the quantity `1 and a half`, or both are `uncertain`. The `1 cup` and
 * `2 tablespoons milk` of `1 cup and 2 tablespoons milk` are joined too. The quantity is
 * then `1`, and the description `and 2 tablespoons milk`.
 *
 * An ingredient without a quantity, such as `Cooking spray`, gets no `normalized`. If it
 * already has one, that stays, but an amount that is not a finite number, or a unit that
 * does not exist, becomes `uncertain`.
 *
 * The parsers do not know numbers in words either: `two cups milk` is all description.
 * Such a number counts things only before a plural, as in `two limes`.
 *
 * The parsers do not know abbreviated units: `2 lb beef` has the description `lb beef`.
 * The unit is taken from there. The single letters `T`, `t` and `c` count as a unit only
 * before the name of a food. Without one, as in `2 c`, the result is `uncertain`.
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
  if (Array.isArray(parsed)) return normalizeAll(parsed, 'and');
  if (!parsed.isDivider) return normalizeOne(parsed);
  // The parsers call the alternatives of a line 'Or'.
  const joiner = /^or$/i.test(parsed.description) ? 'or' : 'and';
  return { ...parsed, ingredients: normalizeAll(parsed.ingredients, joiner) };
}
