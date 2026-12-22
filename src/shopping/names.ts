import { plural } from '../parsing/inflect';
import type { Unit } from '../parsing/units';

const adverbs: ReadonlySet<string> = new Set([
  'coarsely',
  'finely',
  'firmly',
  'freshly',
  'lightly',
  'roughly',
  'thickly',
  'thinly',
]);

// What the cook does.
const preparations: ReadonlySet<string> = new Set([
  'beaten',
  'boiling',
  'chilled',
  'chopped',
  'cold',
  'crushed',
  'cubed',
  'diced',
  'grated',
  'lukewarm',
  'melted',
  'minced',
  'packed',
  'peeled',
  'shredded',
  'sifted',
  'sliced',
  'softened',
  'squeezed',
  'toasted',
  'warm',
]);

// Apart from the name, these are always work for the cook: `2 tomatoes, diced` are not the
// canned `diced tomatoes`.
const work: ReadonlySet<string> = new Set([
  'chopped',
  'crushed',
  'cubed',
  'diced',
  'peeled',
]);

// These say something about what to buy, but do not make it another product.
const choices: ReadonlySet<string> = new Set([
  'extra-large',
  'fresh',
  'large',
  'medium',
  'ripe',
  'small',
]);

// The parsers write `chopped liver` as `liver, chopped`. That can be the product or work for
// the cook, so it is not merged with `liver`.
const choppedMeat = /^chopped (?:beef|liver|steak)/;

/**
 * Products whose name starts with a preparation or a choice. They differ from the food
 * without that word: `crushed pineapple` is canned, and `toasted sesame oil` is a
 * seasoning. Each entry is the start of a name in lower case, of at most four words. A
 * hyphen counts as a space.
 */
const products = [
  'beaten rice',
  'boiling bacon',
  'boiling chicken',
  'boiling fowl',
  'boiling onion',
  'boiling potato',
  'boiling sausage',
  'chopped beef',
  'chopped clam',
  'chopped green chil',
  'chopped liver',
  'chopped steak',
  'chopped tomato',
  'cold brew',
  'cold cut',
  'cold pressed',
  'cold smoked',
  'crushed chil',
  'crushed corn',
  'crushed hot red',
  'crushed ice',
  'crushed pepper',
  'crushed pineapple',
  'crushed red chil',
  'crushed red pepper',
  'crushed tomato',
  'crushed wheat',
  'cubed steak',
  'diced green chil',
  'diced tomato',
  'fresh anchov',
  'fresh angel hair',
  'fresh bread crumb',
  'fresh breadcrumb',
  'fresh bucatini',
  'fresh cannelloni',
  'fresh capellini',
  'fresh cavatelli',
  'fresh cheese',
  'fresh chorizo',
  'fresh clam',
  'fresh coconut',
  'fresh crab',
  'fresh egg noodle',
  'fresh egg pasta',
  'fresh fettuccine',
  'fresh fettucine',
  'fresh fusilli',
  'fresh gnocchi',
  'fresh goat cheese',
  'fresh ham',
  'fresh horseradish',
  'fresh lasagn',
  'fresh linguine',
  'fresh linguini',
  'fresh macaroni',
  'fresh manicotti',
  'fresh mozzarella',
  'fresh noodle',
  'fresh orecchiette',
  'fresh pappardelle',
  'fresh pasta',
  'fresh penne',
  'fresh ramen',
  'fresh ravioli',
  'fresh rice noodle',
  'fresh rigatoni',
  'fresh salmon',
  'fresh sardine',
  'fresh sausage',
  'fresh soba',
  'fresh spaghetti',
  'fresh tagliatelle',
  'fresh tagliolini',
  'fresh tortellini',
  'fresh tortelloni',
  'fresh tuna',
  'fresh turmeric',
  'fresh udon',
  'fresh vermicelli',
  'fresh yeast',
  'fresh ziti',
  'grated horseradish',
  'large curd',
  'large flake',
  'large lima',
  'large pearl',
  'large shell',
  'medium cheddar',
  'medium dry',
  'medium firm',
  'medium grain',
  'medium hot',
  'medium roast',
  'medium salsa',
  'medium shell',
  'medium sherry',
  'minced beef',
  'minced chicken',
  'minced clam',
  'minced lamb',
  'minced meat',
  'minced pork',
  'minced turkey',
  'minced veal',
  'peeled tomato',
  'ripe olive',
  'ripe plantain',
  'shredded chicken',
  'shredded coconut',
  'shredded wheat',
  'sliced almond',
  'sliced bread',
  'sliced ham',
  'sliced turkey',
  'small curd',
  'small pasta',
  'small pearl',
  'small red bean',
  'small shell',
  'small white bean',
  'toasted bread crumb',
  'toasted breadcrumb',
  'toasted coconut',
  'toasted sesame oil',
  'toasted wheat',
];
const productPattern = new RegExp(`^(?:${products.join('|')})`);
const maxProductWords = 4;

/**
 * Words that name another product when they stand apart from the name, as in `milk
 * (skim)` or `butter, unsalted`. They go back to the front of the name. Other remarks,
 * such as `cut into wedges`, are notes.
 */
const variants: ReadonlySet<string> = new Set([
  '1%',
  '2%',
  'bone-in',
  'boneless',
  'brown',
  'canned',
  'cooked',
  'dark',
  'decaf',
  'dried',
  'dry',
  'fat-free',
  'frozen',
  'full-fat',
  'gluten-free',
  'green',
  'ground',
  'instant',
  'light',
  'low-fat',
  'low-sodium',
  'lowfat',
  'no-salt-added',
  'nonfat',
  'non-fat',
  'pickled',
  'raw',
  'red',
  'reduced-fat',
  'reduced-sodium',
  'salted',
  'skim',
  'skin-on',
  'skinless',
  'smoked',
  'sweetened',
  'unsalted',
  'unsweetened',
  'white',
  'whole',
  'yellow',
]);

// Longer text is not the name of an ingredient.
const maxNameLength = 200;

/** Cut a long name before the word that crosses the limit: `corn` is not `cornstarch`. */
export function shorten(name: string): string {
  if (name.length <= maxNameLength) return name;
  const start = name.slice(0, maxNameLength);
  return start.replace(/\S+$/, '') || start;
}

function isProduct(words: readonly string[], start = 0): boolean {
  const text = words.slice(start, start + maxProductWords).join(' ');
  return productPattern.test(text.replaceAll('-', ' '));
}

// Whether the word at `index` does not change what to buy. An adverb belongs to the word
// after it: `finely ground cornmeal` is a product, `finely chopped onions` is not.
function isModifier(words: readonly string[], index: number): boolean {
  const word = words[index] ?? '';
  const next = words[index + 1] ?? '';
  if (adverbs.has(word)) return word === 'freshly' || preparations.has(next);
  return (
    (preparations.has(word) || choices.has(word)) && !isProduct(words, index)
  );
}

function splitModifiers(description: string): {
  modifiers: string[];
  name: string;
} {
  const words = description
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replaceAll('\u2019', "'")
    .replace(/\([^()]*\)/g, ' ')
    .replaceAll(',', ' ')
    .split(/\s+/)
    .filter(Boolean);

  // Keep the last word: something has to be bought.
  let start = 0;
  while (start < words.length - 1 && isModifier(words, start)) start++;
  return {
    modifiers: words.slice(0, start),
    name: words.slice(start).join(' '),
  };
}

/**
 * Remove what does not change what to buy: the case, accents, text in parentheses and
 * modifiers at the start. `Finely chopped onions` becomes `onions`.
 */
export function baseName(description: string): string {
  return splitModifiers(description).name;
}

/** The words that `baseName` removes, but that help to choose: `large`, `ripe`. */
export function findChoices(name: string): string[] {
  return splitModifiers(shorten(name)).modifiers.filter((word) =>
    choices.has(word),
  );
}

/**
 * Put the remarks that name another product in front of the name. The parsers move words
 * such as `whole`, `ground` and `fresh` away from it. The other remarks stay apart.
 */
export function addVariants(
  name: string,
  remarks: readonly string[],
): { name: string; rest: string[] } {
  const words = shorten(name).toLowerCase().split(/\s+/);
  const namesVariant = (word: string) =>
    variants.has(word) ||
    ((choices.has(word) || preparations.has(word)) &&
      (!work.has(word) || choppedMeat.test(`${word} ${words[0]}`)) &&
      isProduct([word, ...words]));
  // 'skim', or 'shredded fresh' before 'mozzarella'.
  const isVariant = (remark: string) => {
    const parts = remark.toLowerCase().split(' ', maxProductWords + 1);
    return (
      parts.some(namesVariant) &&
      parts.every(
        (word) =>
          variants.has(word) || choices.has(word) || preparations.has(word),
      )
    );
  };
  // The parser can leave the word in the name too.
  const added = new Set(
    remarks.filter(
      (remark) => isVariant(remark) && !words.includes(remark.toLowerCase()),
    ),
  );
  return {
    name: [...added, name].join(' '),
    rest: remarks.filter((remark) => !isVariant(remark)),
  };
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

// Of a food with two meanings, only the spice comes in these units.
const spiceUnits: ReadonlySet<Unit> = new Set<Unit>([
  'tsp',
  'tbsp',
  'dash',
  'grind',
  'pinch',
  'sprinkle',
]);
// Work that is only done to a vegetable, and types of peppers.
const vegetableText =
  /\b(?:bell|chopped|cored|cubed|diced|halved|julienned|minced|quartered|seeded|sliced|stemmed|strips|sweet)\b/i;
const sizedVegetable = /^(?:extra-)?(?:large|medium|small)(?: peppers?)?$/i;

/** What tells the meaning of a name. */
interface Described {
  name: string;
  quantity?: { unit: Unit } | undefined;
  notes: readonly string[];
}

function isVegetable({ name, quantity, notes }: Described): boolean {
  if ([name, ...notes].some((text) => vegetableText.test(text))) return true;
  if (quantity) return !spiceUnits.has(quantity.unit);
  // A note that starts with a number is an amount that is not clear.
  return (
    /peppers$/i.test(name) ||
    [name, ...notes].some((text) => sizedVegetable.test(text)) ||
    notes.some((note) => /^\d/.test(note))
  );
}

// '1 teaspoon chile', but not '1 teaspoon chiles' or '1 teaspoon fresh chile'
function isGroundChili(line: Described): boolean {
  return (
    line.quantity !== undefined &&
    !isVegetable(line) &&
    !/s$/i.test(line.name) &&
    ![line.name, ...line.notes].some((text) => /\bfresh\b/i.test(text))
  );
}

/**
 * The name of what to buy. It differs from the name in the recipe when that has two
 * meanings: `pepper` is a spice in `1 teaspoon pepper`, and a vegetable in `2 peppers`.
 */
export function findProduct(line: Described): string {
  switch (baseName(shorten(line.name)).replace(/s$/, '')) {
    case 'pepper':
      return isVegetable(line) ? 'vegetable pepper' : 'pepper';
    case 'red pepper':
      return line.quantity && !isVegetable(line)
        ? 'ground red pepper'
        : line.name;
    case 'chile':
    case 'chili':
      if (isGroundChili(line)) return 'ground chili';
      // The dish. Chile peppers in cans are `chiles`.
      return /chili$/i.test(line.name) &&
        (line.quantity?.unit === 'can' || line.quantity?.unit === 'tin')
        ? 'canned chili'
        : line.name;
    case 'cinnamon':
      return line.quantity?.unit === 'stick' ? 'cinnamon stick' : line.name;
    case 'ground chile':
      return 'ground chili';
    // The parsers write this for `salt`, so nobody knows which one the recipe has.
    case 'kosher salt':
      return 'salt';
    default:
      return line.name;
  }
}
