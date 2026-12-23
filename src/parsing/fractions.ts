const fractions: Readonly<Record<string, string>> = {
  '1/4': '¼',
  '1/2': '½',
  '3/4': '¾',
  '1/3': '⅓',
  '2/3': '⅔',
  '1/5': '⅕',
  '2/5': '⅖',
  '3/5': '⅗',
  '4/5': '⅘',
  '1/6': '⅙',
  '5/6': '⅚',
  '1/8': '⅛',
  '3/8': '⅜',
  '5/8': '⅝',
  '7/8': '⅞',
};

export function substituteFraction(str?: string | null): string {
  if (!str) return '';

  return str.replace(
    // Without a limit on the digits, a very long number takes quadratic time.
    /((?:\d{1,4}) )?((?:\d)\/(?:\d))/g,
    (_match, whole: string | undefined, part: string) => {
      // '15 1/2, 6 3/4 1/2 andrew' -->
      // ["15 1/2", "15 ", "1/2"]
      // ["6 3/4", "6 ", "3/4"]
      // ["1/2", undefined, "1/2"]
      const fraction = fractions[part] || part;
      return whole ? whole.trim() + fraction : fraction;
    },
  );
}

export function decodeFractions(str: string): string {
  // '1½' is '1 1/2', and not '11/2'
  str = str.replace(/(\d)(?=[¼-¾⅐-⅞])/g, '$1 ');
  // Decode literal fractions
  for (const [text, char] of Object.entries(fractions)) {
    str = str.replaceAll(char, text);
  }
  return str;
}
