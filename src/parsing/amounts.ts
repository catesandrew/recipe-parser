// The one place that reads amounts which the quantity patterns cannot: `1½`, `1-1/2`,
// `1 and 1/2` and `1,000`. It runs before the parser, and writes them as `1 1/2` or `1000`.
//
// It changes only what has one meaning: whitespace and a word must follow the amount, and
// that word must not make a size of it. So `1½ cups milk` changes, but not `1½-inch pieces`,
// `1½" pieces` or `1½ inches ginger`. The parser then reads those as if this file did not
// exist. Do not add rules for single shapes elsewhere.

const vulgar = '[¼-¾⅐-⅞]';
const fraction = String.raw`\d+ *[\/⁄] *\d+`;
const plain = String.raw`(?:${fraction}|\d+(?:\.\d+)?(?: +${fraction})?)`;
const thousands = String.raw`[1-9]\d{0,2}(?:,\d{3}){1,3}(?:\.\d+)?`;
// The groups are the whole number and the fraction.
const mixed = String.raw`([1-9]\d*)(?:-|\s+and\s+)(${fraction}|${vulgar})`;
const glued = String.raw`(?:(\d+) *)?(${vulgar})`;
const separator = ' *(?:-|–|to) *';

// Words that make a size of the number before them, or that join it to another amount.
const unsafeWord =
  '(?:in|inch|inches|foot|feet|ft|cm|mm|centimet(?:er|re)s?|millimet(?:er|re)s?|met(?:er|re)s?|' +
  'pieces?|cubes?|slices?|strips?|chunks?|and|or|to|by|x|plus|minus|less|islands?)';
const measure =
  '(?:pounds?|lbs?|ounces?|oz|quarts?|qts?|pints?|pts?|gallons?|gals?|lit(?:er|re)s?|l|ml|' +
  'grams?|g|kilograms?|kg|cups?|tablespoons?|tbsps?|teaspoons?|tsps?)';
const container =
  '(?:bag|bottle|box|can|carton|container|envelope|jar|package|packet|pkg|pouch|tin|tub|' +
  'piece|cube|slice|strip|chunk)(?:e?s)?';
// `1½ pounds beef` is an amount, but `1½ pound-size` and `1½ ounce package` are not clear.
const unsafe = String.raw`(?:${unsafeWord}(?!\p{L})|${measure}(?:-|\.?\s+${container}(?!\p{L})))`;
const beforeFood = String.raw`(?=\s+(?!${unsafe})\p{L})`;

const anyAmount = `(?:${thousands}|${mixed}|${glued}|${plain})`.replace(
  /\((?!\?)/g,
  '(?:',
);
// An amount can be at the start of a line, of a part of it, or of a text in parentheses. After
// a line break, only the spaces of that line count, or many line breaks take quadratic time.
const amountsRe = new RegExp(
  String.raw`((?:(?:^|(?<!\d),|,(?=\s)|\(|\b(?:and|or)\s)\s*|[\n\r\u2028\u2029][^\S\n\r\u2028\u2029]*)(?:about\s+)?)` +
    `(${anyAmount})(?:(${separator})(${anyAmount}))?${beforeFood}`,
  'giu',
);
const thousandsRe = new RegExp(`^${thousands}$`);
const mixedRe = new RegExp(`^${mixed}$`, 'i');
const gluedRe = new RegExp(`^${glued}$`);

// `1.5/2` can mean 0.75, or 1.5 or 2.
const unclear =
  String.raw`\s*(?:about\s+)?(?:${plain}${separator})?(?:\d+ +)?` +
  String.raw`(?:\d+\.\d+ *[\/⁄] *\d+(?:\.\d+)?|\d+ *[\/⁄] *\d+\.\d+)${beforeFood}`;
const unclearRe = new RegExp(`^${unclear}`, 'iu');
const joinedUnclearRe = new RegExp(
  String.raw`[\d¼-¾⅐-⅞][^\d¼-¾⅐-⅞\p{L}(]*(?:\([^()]*\)\s*)?(?:and|or)\s${unclear}`,
  'iu',
);

// '½' --> '1/2'. A table, because `normalize` is slow.
const vulgarFractions: ReadonlyMap<string, string> = new Map(
  Array.from('¼½¾⅐⅑⅒⅓⅔⅕⅖⅗⅘⅙⅚⅛⅜⅝⅞', (char) => [
    char,
    char.normalize('NFKC').replace('⁄', '/'),
  ]),
);

// '1½', '1-1/2' --> '1 1/2', and '1,000' --> '1000'
function rewriteAmount(amount: string): string {
  if (thousandsRe.test(amount)) return amount.replaceAll(',', '');

  const [, whole, part = ''] =
    mixedRe.exec(amount) ?? gluedRe.exec(amount) ?? [];
  if (!part) return amount;
  const value = vulgarFractions.get(part) ?? part.replace('⁄', '/');
  const [numerator = 0, denominator = 0] = value.split('/').map(Number);
  // '1-3/2' can only be a range.
  if (numerator === 0 || numerator >= denominator) return amount;
  return whole ? `${whole} ${value}` : value;
}

// A name, as in `1,000 Island dressing`. The `i` of `amountsRe` ignores the case.
const capitalRe = /\s+\p{Lu}/uy;

export function rewriteAmounts(text: string): string {
  return text.replace(
    amountsRe,
    (
      match: string,
      before: string,
      first: string,
      joiner = '',
      second = '',
      offset: number,
    ) => {
      capitalRe.lastIndex = offset + match.length;
      if (
        (thousandsRe.test(first) || thousandsRe.test(second)) &&
        capitalRe.test(text)
      ) {
        return match;
      }
      return before + rewriteAmount(first) + joiner + rewriteAmount(second);
    },
  );
}

// Whether the text starts with an amount that nobody can read, such as `1.5/2 cups`.
export function isUnclearAmount(text: string): boolean {
  return unclearRe.test(text);
}

// Whether such an amount comes after another number, as in `1 and 1.5/2 cups`. Then all of
// it is unclear, and not only the second part.
export function hasJoinedUnclearAmount(text: string): boolean {
  return joinedUnclearRe.test(text);
}
