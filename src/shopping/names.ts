import { plural } from '../parsing/inflect';

// Words that do not change what to buy. Words that name another product are left out:
// `ground` (beef), `dried` (basil), `whole` (milk), `boneless`, `unsalted`.
const modifiers = new Set([
  'boiling',
  'chilled',
  'chopped',
  'coarsely',
  'cold',
  'crushed',
  'cubed',
  'diced',
  'extra-large',
  'finely',
  'firmly',
  'fresh',
  'freshly',
  'grated',
  'large',
  'lightly',
  'lukewarm',
  'medium',
  'melted',
  'minced',
  'packed',
  'peeled',
  'ripe',
  'roughly',
  'shredded',
  'sifted',
  'sliced',
  'small',
  'softened',
  'squeezed',
  'thickly',
  'thinly',
  'toasted',
  'warm',
]);

// Products whose name starts with one of the modifiers.
const products =
  /^(?:(?:diced|crushed|chopped) tomato|crushed (?:hot )?red (?:pepper|chil))/;

/**
 * Remove what does not change what to buy: the case, accents, text in parentheses and
 * modifiers at the start. `Finely chopped onions` becomes `onions`.
 */
export function baseName(description: string): string {
  let words = description
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('\u2019', "'")
    .replace(/\([^()]*\)/g, ' ')
    .replaceAll(',', ' ')
    .split(/\s+/)
    .filter(Boolean);

  // Keep the last word: something has to be bought.
  while (
    words.length > 1 &&
    modifiers.has(words[0]) &&
    !products.test(words.join(' '))
  ) {
    words = words.slice(1);
  }
  return words.join(' ');
}

/**
 * The words of a name in the plural, which `plural` leaves alone when they already are.
 * So `Onion` and `onions` give the same words.
 */
export function nameWords(name: string): string[] {
  return baseName(name)
    .split(/[\s-]+/)
    .filter(Boolean)
    .map(plural);
}
