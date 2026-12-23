// The amount at the start of a line, in the one form that the quantity patterns read.

const lineBreaks = ['\n', '\r', '\u2028', '\u2029'];

// `1,000` or `1,250.5`. Not `0,500`, which is a decimal in Europe, and not the start of a
// longer list such as `1,000,5` or `1,000 2`.
const thousandsRe =
  /^[1-9]\d{0,2}(?:,\d{3}){1,3}(?:\.\d+)?(?!,?\d|\.\d| *\/| +\d)/;
const plainRe = /^(?:\d+ *\/ *\d+|\d+(?:\.\d+)?(?: +\d+ *\/ *\d+)?)/;
const separatorRe = /^ *(?:-|–|to(?= *\d)) */i;

// A comma that does not belong to a number such as `1,000`.
export const commaPattern =
  ',(?!(?<=(?<![\\d.,])[1-9]\\d{0,2}(?:,\\d{3}){0,2},)\\d{3}(?:,\\d{3}){0,2}(?!,?\\d))';

// Cleans the amount at the start of the text. `rest` is the text after it.
function cleanAmount(text: string): { amount: string; rest: string } {
  const thousands = thousandsRe.exec(text)?.[0];
  const amount = thousands ?? plainRe.exec(text)?.[0] ?? '';
  return {
    amount: thousands ? thousands.replaceAll(',', '') : amount,
    rest: text.slice(amount.length),
  };
}

// '1,000 to 1,500 g flour' --> '1000 to 1500 g flour'
// Like the quantity patterns, it reads only the start of the last line.
export function cleanAmounts(text: string): string {
  text = text.replaceAll('⁄', '/');
  const lineStart =
    1 + Math.max(...lineBreaks.map((char) => text.lastIndexOf(char)));
  const line = text.slice(lineStart);
  const start = /^\s*(?:about\s+)?/i.exec(line)?.[0] ?? '';
  const first = cleanAmount(line.slice(start.length));
  const separator = separatorRe.exec(first.rest)?.[0] ?? '';
  const second = separator
    ? cleanAmount(first.rest.slice(separator.length))
    : { amount: '', rest: first.rest };

  return (
    text.slice(0, lineStart) +
    start +
    first.amount +
    separator +
    second.amount +
    second.rest
  );
}
