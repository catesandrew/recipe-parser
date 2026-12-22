// The line feed char for the current system.
export const linefeed = process.platform === 'win32' ? '\r\n' : '\n';

// Normalize linefeeds in a string.
export function normalizelf(str: string): string {
  return str.replace(/\r\n|\n/g, linefeed);
}

export function strcmp(str1: string, str2: string): number {
  // http://kevin.vanzonneveld.net
  // +   original by: Waldo Malqui Silva
  // +      input by: Steve Hilder
  // +   improved by: Kevin van Zonneveld (http://kevin.vanzonneveld.net)
  // +    revised by: gorthaur
  // *     example 1: strcmp( 'waldo', 'owald' );
  // *     returns 1: 1
  // *     example 2: strcmp( 'owald', 'waldo' );
  // *     returns 2: -1
  return str1 === str2 ? 0 : str1 > str2 ? 1 : -1;
}

// The minimum length is always 2.
export function calcPadding(num: number | string): {
  len: number;
  padding: string;
} {
  const minLen = Math.max(2, String(num).length);
  return { len: -1 * minLen, padding: '0'.repeat(minLen) };
}

// Return the string `str` repeated `n` times.
export function repeat(n: number, str?: string): string {
  return (str || ' ').repeat(n);
}

const escapes: readonly (readonly [RegExp, string])[] = [
  [/&lt;/gi, '<'],
  [/&gt;/gi, '>'],
  [/&quot;/gi, '"'],
  [/&#x27;/gi, "'"],
  [/&#x60;/gi, '`'],
  [/&amp;/gi, '&'],
  [/&frasl;/gi, '/'],
  [/&mdash;/gi, '—'],
];

export function unescape(str?: string | null): string {
  // String#replace resets lastIndex, so sharing the global regexes is safe.
  return escapes.reduce(
    (text, [re, char]) => text.replace(re, char),
    str || '',
  );
}

// Splits a CSS value at its commas: "url('a,b') no-repeat, red" --> ["url('a,b')", 'red'].
// What follows a closing parenthesis is left out. A quote without an end runs to the end.
// The list is empty when parentheses are nested in more than `maxDepth` levels.
export function splitCSS(str: string, maxDepth: number): string[] {
  // The lists around the current one, each with the name before its parenthesis.
  const outer: { list: string[]; name: string }[] = [];
  let list: string[] = [];
  let start = 0;
  let isAfterGroup = false;

  for (let i = 0; ; i++) {
    const char = str.charAt(i); // '' at the end

    if (char === '"' || char === "'") {
      const end = str.indexOf(char, i + 1);
      i = end === -1 ? str.length - 1 : end;
      continue;
    }
    if (char && char !== '(' && char !== ',' && char !== ')') continue;

    const item = str.slice(start, i).trim();
    start = i + 1;

    if (char === '(' && !isAfterGroup) {
      if (outer.length === maxDepth) return [];
      outer.push({ list, name: item });
      list = [];
      continue;
    }
    if (!isAfterGroup) list.push(item);
    isAfterGroup = false;
    if (char === ',') continue;

    // The end of a group. A second group without a comma before it also ends the list.
    // At the end of the text, every open group ends.
    do {
      const group = outer.pop();
      if (!group) return list;
      group.list.push(`${group.name}(${list.join(',')})`);
      list = group.list;
    } while (!char);
    isAfterGroup = true;
  }
}

export function trimMultipleWhiteSpace(text: string): string {
  return text.replace(/\s{2,}/g, ' '); // replace extra spaces with one
}

// http://stackoverflow.com/questions/273789
export function regexIndexOf(str: string, regex: RegExp, startpos = 0): number {
  const index = str.substring(startpos).search(regex);
  return index >= 0 ? index + startpos : index;
}
