// The amount at the start of a line, in the one form that the quantity patterns read.

const lineBreaks = ['\n', '\r', '\u2028', '\u2029'];

// `1,000` or `1,250.5`. Not `0,500`, which is a decimal in Europe, and not the start of a
// longer list such as `1,000,5` or `1,000 2`.
const thousandsRe =
  /^[1-9]\d{0,2}(?:,\d{3}){1,3}(?:\.\d+)?(?!,?\d|\.\d| *\/| +\d)/;
const plainRe = /^(?:\d+ *\/ *\d+|\d+(?:\.\d+)?(?: +\d+ *\/ *\d+)?)/;
const separatorRe = /^ *(?:-|–|to(?= *[\d¼-¾⅐-⅞])) */i;

// `1½`, `1 ½` or `½`, but not `1½2` or `½/3`.
const vulgarRe = /^(?:(\d+)( *))?([¼-¾⅐-⅞])(?!\.?\d| *\/|[¼-¾⅐-⅞])/;
// The size of a thing and not an amount: `½-inch-thick steaks`. A `½-inch piece` is an
// amount to the parsers.
const sizeRe = /^ *-? *(?:inch(?! pieces?\b)|[a-z]+-[a-z])/i;

// A comma that does not belong to a number such as `1,000`.
export const commaPattern =
  ',(?!(?<=(?<![\\d.,])[1-9]\\d{0,2}(?:,\\d{3}){0,2},)\\d{3}(?:,\\d{3}){0,2}(?!,?\\d))';

// `rest` is the text after the amount.
interface CleanAmount {
  amount: string;
  rest: string;
}

// Cleans the amount at the start of the text. Without an amount that is clear, the result
// is `undefined`.
function cleanAmount(text: string): CleanAmount | undefined {
  const vulgar = vulgarRe.exec(text);
  if (vulgar) {
    const [match, whole, space, char = ''] = vulgar;
    const rest = text.slice(match.length);
    // '2 ½-inch pieces' are 2 things.
    const isSize = space
      ? /^ *-? *inch|^-[a-z]/i.test(rest)
      : sizeRe.test(rest);
    if (!isSize) {
      const fraction = char.normalize('NFKC').replace('⁄', '/');
      return { amount: whole ? `${whole} ${fraction}` : fraction, rest };
    }
    if (whole && !space) return undefined;
  }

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
    1 + Math.max(...lineBreaks.map((char) => text.lastIndexOf(char)));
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
