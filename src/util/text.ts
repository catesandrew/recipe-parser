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

// http://stackoverflow.com/questions/6970221/parsing-css-background-image
export function splitCSS(str: string): string[] {
  // The recursion shares one lastIndex, so each call needs its own regex.
  const token = /((?:[^"']|".*?"|'.*?')*?)([(,)]|$)/g;

  // The pattern can match an empty string at the end, so exec finds a match
  // until it has reached the end once.
  const next = () => token.exec(str) as RegExpExecArray;

  const recurse = (): string[] => {
    const array: string[] = [];
    for (;;) {
      let result = next();
      if (result[2] === '(') {
        array.push(result[1].trim() + '(' + recurse().join(',') + ')');
        result = next();
      } else {
        array.push(result[1].trim());
      }
      if (result[2] !== ',') {
        return array;
      }
    }
  };

  return recurse();
}

export function trimMultipleWhiteSpace(text: string): string {
  return text.replace(/\s{2,}/g, ' '); // replace extra spaces with one
}

// http://stackoverflow.com/questions/273789
export function regexIndexOf(str: string, regex: RegExp, startpos = 0): number {
  const index = str.substring(startpos).search(regex);
  return index >= 0 ? index + startpos : index;
}
