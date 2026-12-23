// The amount at the start of a line, in the one form that the quantity patterns read.

// `1,000` or `1,250.5`. Not `0,500`, which is a decimal in Europe, and not the start of a
// longer list such as `1,000,5` or `1,000 2`.
const thousandsRe =
  /^[1-9]\d{0,2}(?:,\d{3}){1,3}(?:\.\d+)?(?!,?\d|\.\d| *\/| +\d)/;
const plainRe = /^(?:\d+ *\/ *\d+|\d+(?:\.\d+)?(?: +\d+ *\/ *\d+)?)/;
const separatorRe = /^ *(?:-|–|to(?= *[\d¼-¾⅐-⅞])) */i;

// `1½`, `1 ½` or `½`, but not `1½2` or `½/3`.
const vulgarRe = /^(?:(\d+)( *))?([¼-¾⅐-⅞])(?!\.?\d| *\/|[¼-¾⅐-⅞])/;
// `1-1/2` or `1 and 1/2`, which are `1 1/2`. The groups are the whole number and the
// fraction.
const mixedRe =
  /^([1-9]\d*)(?:-|\s+and\s+)(\d+ *\/ *\d+|[¼-¾⅐-⅞])(?!\.?\d| *\/|[¼-¾⅐-⅞])/i;
// `1.5/2` can mean 0.75, or 1.5 or 2.
const decimalFractionRe = /^(?:\d+ +)?(?:\d+\.\d+ *\/ *\d|\d+ *\/ *\d+\.\d)/;
// The size of a thing and not an amount: `½-inch-thick steaks`, `½-pound burgers` or
// `½-to-1-pound lobsters`. A `½-inch piece` is an amount to the parsers. A name can have a
// hyphen too, as in `½ hard-boiled egg`, so only these words are sizes.
const sizeUnit =
  '(?:foot|feet|pounds?|lbs?|ounces?|oz|centimeters?|cm|millimeters?|mm|quarts?|' +
  'gallons?|liters?|grams?|g|kilograms?|kg)';
const sizeRe = new RegExp(
  '^ *(?:(?:- *)?inch(?! pieces?\\b)|' +
    `- *(?:${sizeUnit}|thick|long|wide|(?:to|or)[- ]*\\d[^ ]*(?: \\d+/\\d+)?-(?:inch|${sizeUnit}))\\b|` +
    `${sizeUnit}-(?:thick|long|wide)\\b)`,
  'i',
);

// A comma that does not belong to a number such as `1,000`.
export const commaPattern =
  ',(?!(?<=(?<![\\d.,])[1-9]\\d{0,2}(?:,\\d{3}){0,2},)\\d{3}(?:,\\d{3}){0,2}(?!,?\\d))';

// `rest` is the text after the amount.
interface CleanAmount {
  amount: string;
  rest: string;
}

// '½' --> '1/2'. A table, because `normalize` is slow.
const vulgarFractions: ReadonlyMap<string, string> = new Map(
  Array.from('¼½¾⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞', (char) => [
    char,
    char.normalize('NFKC').replace('⁄', '/'),
  ]),
);
function decodeFraction(text: string): string {
  return vulgarFractions.get(text) ?? text;
}

// '1-1/2 cups' --> '1 1/2', ' cups'
function readMixed(text: string): CleanAmount | undefined {
  const mixed = mixedRe.exec(text);
  if (!mixed) return undefined;

  const [match, whole, part = ''] = mixed;
  const fraction = decodeFraction(part);
  const [numerator = 0, denominator = 0] = fraction.split('/').map(Number);
  // '1-3/2' can only be a range.
  return numerator > 0 && numerator < denominator
    ? { amount: `${whole} ${fraction}`, rest: text.slice(match.length) }
    : undefined;
}

// Whether the `and` between two texts is a part of a number: 'milk or 1' and '1/2 cups'.
export function isInMixedNumber(before: string, after: string): boolean {
  const whole = /(?:^|\s(?:or|to)\s+)([1-9]\d*)$/i.exec(before)?.[1];
  return !!whole && readMixed(`${whole} and ${after}`) !== undefined;
}

// Cleans the amount at the start of the text. Without an amount that is clear, the result
// is `undefined`.
function cleanAmount(text: string): CleanAmount | undefined {
  if (decimalFractionRe.test(text)) return undefined;

  const vulgar = vulgarRe.exec(text);
  if (vulgar) {
    const [match, whole, space, char = ''] = vulgar;
    const rest = text.slice(match.length);
    // '2 ½-inch pieces' are 2 things.
    const isSize = space
      ? /^ *(?:- *)?inch|^-[a-z]/i.test(rest)
      : sizeRe.test(rest);
    if (!isSize) {
      const fraction = decodeFraction(char);
      return { amount: whole ? `${whole} ${fraction}` : fraction, rest };
    }
    if (whole && !space) return undefined;
  }

  const mixed = readMixed(text);
  if (mixed) return sizeRe.test(mixed.rest) ? undefined : mixed;

  const thousands = thousandsRe.exec(text)?.[0];
  const amount = thousands ?? plainRe.exec(text)?.[0] ?? '';
  return {
    amount: thousands ? thousands.replaceAll(',', '') : amount,
    rest: text.slice(amount.length),
  };
}

// '1,000 to 1,500 g flour' --> '1000 to 1500 g flour', '1½ cups milk' --> '1 1/2 cups milk'
// Like the quantity patterns, it reads only the start of the last line. The result is
// `undefined` when the line starts with an amount that is not clear, so that nobody reads
// a part of it.
export function cleanAmounts(text: string): string | undefined {
  text = text.replaceAll('⁄', '/');
  const lineStart =
    1 +
    Math.max(
      text.lastIndexOf('\n'),
      text.lastIndexOf('\r'),
      text.lastIndexOf('\u2028'),
      text.lastIndexOf('\u2029'),
    );
  const line = text.slice(lineStart);
  const start = /^\s*(?:about\s+)?/i.exec(line)?.[0] ?? '';
  const first = cleanAmount(line.slice(start.length));
  if (!first) return undefined;

  const cleaned = text.slice(0, lineStart) + start + first.amount;
  const separator = separatorRe.exec(first.rest)?.[0];
  if (!separator) return cleaned + first.rest;

  const second = cleanAmount(first.rest.slice(separator.length));
  return second && cleaned + separator + second.amount + second.rest;
}
