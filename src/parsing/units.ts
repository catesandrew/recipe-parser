import { plural } from './inflect';

// 160 degrees F -> 160°F. A match from every digit of a very long number would take
// quadratic time, so the digits have a limit. The digits before it stay as they are.
export function substituteDegree(str?: string | null): string {
  if (!str) return '';

  return str.replace(
    /(\d{1,4}\s)degrees?(?:\sf(?:ahrenheit)?\b)?/gi,
    // '350 degree F for 30 minutes' --> ["350 degree F", "350 "]
    (_match, degrees: string) => degrees.trim() + '°F',
  );
}

const containers = ['bag', 'can'];

export const altMeasurementTerms: readonly string[] = [
  ...containers,
  ...containers.map(plural),
].sort();

/** What a unit measures. Amounts convert only within one kind. */
export type UnitKind = 'volume' | 'mass' | 'count';

interface MeasuredUnit {
  kind: 'volume' | 'mass';
  system: 'us' | 'metric';
  /** The size in millilitres or grams. */
  size: number;
  aliases: readonly string[];
}

// The US units have their exact legal sizes. A cup is the US customary cup of 16
// tablespoons, not the metric cup of 250 ml or the 240 ml of nutrition labels. An
// `oz` is always a mass, although recipes also write `8 ounces milk` for a volume.
const measuredUnits = {
  tsp: {
    kind: 'volume',
    system: 'us',
    size: 4.92892159375,
    aliases: ['teaspoon'],
  },
  tbsp: {
    kind: 'volume',
    system: 'us',
    size: 14.78676478125,
    aliases: ['tablespoon', 'tbs', 'tbl', 'tb'],
  },
  'fl oz': {
    kind: 'volume',
    system: 'us',
    size: 29.5735295625,
    aliases: ['fluid ounce', 'fluid oz', 'floz'],
  },
  cup: { kind: 'volume', system: 'us', size: 236.5882365, aliases: ['c'] },
  pint: { kind: 'volume', system: 'us', size: 473.176473, aliases: ['pt'] },
  quart: { kind: 'volume', system: 'us', size: 946.352946, aliases: ['qt'] },
  gallon: { kind: 'volume', system: 'us', size: 3785.411784, aliases: ['gal'] },
  ml: {
    kind: 'volume',
    system: 'metric',
    size: 1,
    aliases: ['milliliter', 'millilitre', 'cc'],
  },
  cl: {
    kind: 'volume',
    system: 'metric',
    size: 10,
    aliases: ['centiliter', 'centilitre'],
  },
  dl: {
    kind: 'volume',
    system: 'metric',
    size: 100,
    aliases: ['deciliter', 'decilitre'],
  },
  l: {
    kind: 'volume',
    system: 'metric',
    size: 1000,
    aliases: ['liter', 'litre', 'ltr'],
  },
  oz: { kind: 'mass', system: 'us', size: 28.349523125, aliases: ['ounce'] },
  lb: { kind: 'mass', system: 'us', size: 453.59237, aliases: ['pound'] },
  mg: {
    kind: 'mass',
    system: 'metric',
    size: 0.001,
    aliases: ['milligram', 'milligramme'],
  },
  g: {
    kind: 'mass',
    system: 'metric',
    size: 1,
    aliases: ['gram', 'gramme', 'gm', 'gr'],
  },
  kg: {
    kind: 'mass',
    system: 'metric',
    size: 1000,
    aliases: ['kilogram', 'kilogramme', 'kilo'],
  },
} as const satisfies Record<string, MeasuredUnit>;

// Things to count. Their size varies, so none converts to another unit, except a
// dozen. That includes a `stick`, which is not always a stick of butter, and a
// `pinch`, which has no agreed size.
const countUnits = [
  'each',
  'dozen',
  'bag',
  'batch',
  'block',
  'bottle',
  'box',
  'bulb',
  'bunch',
  'can',
  'clove',
  'container',
  'crown',
  'cube',
  'dash',
  'drizzle',
  'drop',
  'ear',
  'envelope',
  'fillet',
  'grind',
  'handful',
  'head',
  'heart',
  'jar',
  'leaf',
  'loaf',
  'package',
  'packet',
  'part',
  'pat',
  'piece',
  'pinch',
  'pouch',
  'recipe',
  'scoop',
  'sheet',
  'shot',
  'slab',
  'slice',
  'splash',
  'sprig',
  'sprinkle',
  'stalk',
  'stem',
  'stick',
  'strip',
  'tin',
  'vial',
] as const;

/** The canonical name of a unit. `each` counts whole things, such as limes. */
export type Unit = keyof typeof measuredUnits | (typeof countUnits)[number];

function isMeasured(unit: Unit): unit is keyof typeof measuredUnits {
  return Object.hasOwn(measuredUnits, unit);
}

const measuredNames = Object.keys(measuredUnits) as Unit[];

const unitsByAlias = new Map<string, Unit>([
  ...[...measuredNames, ...countUnits].flatMap((unit) => {
    const names = [
      unit,
      ...(isMeasured(unit) ? measuredUnits[unit].aliases : []),
    ];
    return names.flatMap((name): [string, Unit][] => [
      [name, unit],
      [plural(name), unit],
    ]);
  }),
  ['doz', 'dozen'],
  ['dozens', 'dozen'], // `plural` leaves it out: measurements.ts makes it uncountable
  ['pkg', 'package'],
  ['pkgs', 'package'],
  ['pc', 'piece'],
  ['pcs', 'piece'],
]);

// `fl. oz.` or one word. `T-bone` and `ounce-weight` do not start with a unit.
const firstWords =
  /^(?:fl(?:uid)?\.? ?(?:oz|ounces?)|[a-z]+)(?![\w'\u2019-])\.?/i;

/** Find the unit that a text starts with, such as `lb` in `lb. beef`. */
export function findLeadingUnit(
  text: string,
): { name: string; unit: Unit; rest: string } | undefined {
  const name = firstWords.exec(text)?.[0];
  const unit = name && findUnit(name);
  if (!unit) return undefined;
  return { name, unit, rest: text.slice(name.length).trimStart() };
}

/** Find a unit by its name or an alias, such as `Tbsp.` or `cups`. */
export function findUnit(name: string): Unit | undefined {
  const trimmed = name.trim();
  // Only the case tells these two apart.
  if (/^T\.?$/.test(trimmed)) return 'tbsp';
  if (/^t\.?$/.test(trimmed)) return 'tsp';

  return unitsByAlias.get(
    trimmed.toLowerCase().replaceAll('.', '').replace(/\s+/g, ' '),
  );
}

export function kindOf(unit: Unit): UnitKind {
  return isMeasured(unit) ? measuredUnits[unit].kind : 'count';
}

// Approximate grams per US cup. Cornstarch, vegetable oil and rolled oats follow the
// Ingredient Weight Chart of King Arthur Baking
// (https://www.kingarthurbaking.com/learn/ingredient-weight-chart). The others are
// common approximations, chosen to stay within 10% of that chart. A real cup depends
// on the brand and on how it is filled, by 10% or more for a powder. Only names that
// mean one food are listed: kosher salt is missing because a cup of it weighs twice as
// much in some brands, and plain `oats` because they can also be steel-cut.
const gramsPerCup: readonly (readonly [number, readonly string[]])[] = [
  [237, ['water']],
  [244, ['milk', 'whole milk']],
  [238, ['heavy cream', 'heavy whipping cream']],
  [227, ['butter', 'unsalted butter', 'salted butter']],
  [198, ['oil', 'vegetable oil', 'canola oil']],
  [216, ['olive oil', 'extra-virgin olive oil', 'extra virgin olive oil']],
  [339, ['honey']],
  [125, ['flour', 'all-purpose flour', 'all purpose flour']],
  [200, ['sugar', 'granulated sugar', 'white sugar']],
  // Packed.
  [220, ['brown sugar', 'light brown sugar', 'dark brown sugar']],
  // Not sifted.
  [120, ['powdered sugar', "confectioners' sugar"]],
  [292, ['salt', 'table salt']],
  // Not cooked.
  [185, ['rice', 'white rice', 'long-grain white rice']],
  [89, ['old-fashioned rolled oats', 'old-fashioned oats', 'rolled oats']],
  [112, ['cornstarch']],
  [86, ['cocoa powder', 'unsweetened cocoa powder']],
];

// Grams per millilitre.
const densities = new Map(
  gramsPerCup.flatMap(([grams, names]) =>
    names.map((name) => [name, grams / measuredUnits.cup.size] as const),
  ),
);

/** A number, or a range such as `1 to 2`. */
export type Amount = number | { min: number; max: number };

/** Whether a value that a caller passes is an amount: finite, and not negative. */
export function isAmount(value: unknown): value is Amount {
  const isNumber = (number: unknown) =>
    typeof number === 'number' && Number.isFinite(number) && number >= 0;
  if (typeof value !== 'object' || value === null) return isNumber(value);
  const { min, max } = value as { min?: unknown; max?: unknown };
  return isNumber(min) && isNumber(max) && Number(min) <= Number(max);
}

function conversionFactor(
  from: Unit,
  to: Unit,
  ingredient: string | undefined,
): number | undefined {
  if (from === to) return 1;
  if (from === 'dozen' && to === 'each') return 12;
  if (from === 'each' && to === 'dozen') return 1 / 12;
  if (!isMeasured(from) || !isMeasured(to)) return undefined;

  const source = measuredUnits[from];
  const target = measuredUnits[to];
  const factor = source.size / target.size;
  if (source.kind === target.kind) return factor;

  const density =
    ingredient === undefined
      ? undefined
      : densities.get(ingredient.trim().toLowerCase());
  if (density === undefined) return undefined;
  return source.kind === 'volume' ? factor * density : factor / density;
}

/**
 * Add the second part of a compound amount: 1 lb and 4 oz is 1.25 lb. The part must be
 * smaller than one `unit` of the same system. Otherwise it can be the same amount in
 * another unit, as in `1 lb 450 g`, and the result is `undefined`.
 */
export function addPart(
  amount: number,
  unit: Unit,
  part: number,
  partUnit: Unit,
): number | undefined {
  if (!isMeasured(unit) || !isMeasured(partUnit)) return undefined;
  const whole = measuredUnits[unit];
  const small = measuredUnits[partUnit];
  if (whole.kind !== small.kind || whole.system !== small.system) {
    return undefined;
  }
  const added = (part * small.size) / whole.size;
  return small.size < whole.size && added < 1 ? amount + added : undefined;
}

function scale(amount: unknown, factor: number): number | undefined {
  if (typeof amount !== 'number') return undefined;
  const result = amount * factor;
  return Number.isFinite(result) ? result : undefined;
}

/**
 * Convert an amount to another unit. `from` and `to` are names or aliases of units,
 * such as `cup`, `cups` or `Tbsp.`. Cups, ounces and so on are US units.
 *
 * Volume converts to mass, and back, only for an `ingredient` with a known density:
 * about 15 pantry items such as `butter` or `all-purpose flour`. Those results are
 * approximate.
 *
 * @example
 * ```ts
 * convertQuantity(8, 'tbsp', 'cup'); // 0.5
 * convertQuantity(2, 'cups', 'g', 'sugar'); // about 400
 * convertQuantity(2, 'cups', 'g'); // undefined
 * ```
 *
 * @returns `undefined` for an unknown unit, for units that do not convert, and when
 * the amount or the result is not a finite number.
 */
export function convertQuantity(
  amount: number,
  from: string,
  to: string,
  ingredient?: string,
): number | undefined;
export function convertQuantity(
  amount: Amount,
  from: string,
  to: string,
  ingredient?: string,
): Amount | undefined;
export function convertQuantity(
  amount: Amount,
  from: string,
  to: string,
  ingredient?: string,
): Amount | undefined {
  const source = findUnit(from);
  const target = findUnit(to);
  if (source === undefined || target === undefined) return undefined;

  const factor = conversionFactor(source, target, ingredient);
  if (factor === undefined) return undefined;

  // Callers in JavaScript can pass anything.
  const input: unknown = amount;
  if (typeof input === 'number') return scale(input, factor);
  if (typeof input !== 'object' || input === null) return undefined;
  const { min, max } = input as { min?: unknown; max?: unknown };
  const scaledMin = scale(min, factor);
  const scaledMax = scale(max, factor);
  return scaledMin === undefined || scaledMax === undefined
    ? undefined
    : { min: scaledMin, max: scaledMax };
}
