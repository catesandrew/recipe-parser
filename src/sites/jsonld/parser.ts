import type { ParsedIngredient } from '../../model/ingredient';
import type {
  Adjustable,
  Adjusted,
  Measurement,
  SplitDescriptions,
  StrippedParentheses,
} from '../../model/pieces';
import BaseRecipeParser from '../../parsing/base-recipe-parser';
import { decodeFractions } from '../../parsing/fractions';
import { measurements } from '../../parsing/measurements';
import { replaceParentheses } from '../../parsing/parentheses';
import { MAX_INGREDIENT_LENGTH } from './limits';

// Like the pattern of the base parser, but `to` must be a word, so that the `to`
// of `1 tomato` is not read as a range.
const quantityRe =
  /(?:about\s+)?(\d+(?:\.\d+)?(?!\d| *\/))? *(\d+ *\/ *\d+)? *(?:-|–|to(?![a-z]))? *(\d+(?:\.\d+)?(?!\d| *\/))? *(\d+ *\/ *\d+)?(.*)$/i;

const abbreviations = [
  'tbsp',
  'tbsps',
  'tbs',
  'tsp',
  'tsps',
  'oz',
  'ozs',
  'lb',
  'lbs',
  'g',
  'kg',
  'mg',
  'ml',
  'cl',
  'dl',
  'l',
  'qt',
  'pt',
  'milliliter',
  'milliliters',
  'kilogram',
  'kilograms',
];

const attachedUnitRe = /(\d)(tbsps?|tsps?|oz|lbs?|kg|mg|ml|cl|dl|g|l)\b/gi;

// '2 x 400 g tins'
const multipackRe =
  /^(\d+) ?[x×] ?(\d+(?:\.\d+)?) (g|kg|ml|cl|l|oz) (?=(?:tin|can|jar|pack|packet|bag|bottle|carton|pouch)(?:e?s)?\b)/i;

// The size in '1½ 14-ounce cans', which would be read as '1½ to 14'.
const packageSizeRe =
  /^(\s*(?:\d+ ?)?[¼-¾⅐-⅞]) ?(\d+(?:\.\d+)?(?: ?[¼-¾⅐-⅞]| \d+\/\d+)?[- ](?:ounces?|oz|pounds?|lbs?|grams?|g|kg|ml|l)\.?) (?=(?:tin|can|jar|pack|packet|package|box|container|bag|bottle|carton|pouch)(?:e?s)? [a-z])/i;

// 'nuts ((such as almonds))' --> 'nuts (such as almonds)'. The patterns of the base parser
// end at the first `)`. Text without a pair for each parenthesis stays as it is.
function flattenParentheses(text: string): string {
  let depth = 0;
  let result = '';
  for (const char of text) {
    if (char === '(' && ++depth > 1) continue;
    if (char === ')' && --depth !== 0) {
      if (depth < 0) return text;
      continue;
    }
    result += char;
  }
  return depth === 0 ? result : text;
}

// 'light or dark brown sugar': words that name no food, before the food that they share.
const sharedNames = [
  ['light', 'dark'],
  ['salted', 'unsalted'],
  ['red', 'green', 'yellow', 'white', 'black'],
].map((words) => {
  const word = `(?:${words.join('|')})`;
  return {
    first: new RegExp(`^(?:(?:(?:firmly|lightly) )?packed )?${word}$`, 'i'),
    second: new RegExp(`^${word} (?!or )(\\S.*)$`, 'i'),
  };
});

// 'each of flour' and 'sugar'. With more words, they can share one, as in 'each of lemon and
// lime juice'.
const eachRe = /^each (?:of )?(?!\S+ed$)([a-z]+)$/i;

// Give the amounts and notes the form that the patterns read.
function normalize(text: string): string {
  const spaced = text
    .slice(0, MAX_INGREDIENT_LENGTH)
    .replace(attachedUnitRe, '$1 $2') // '200g' --> '200 g'
    .replace(packageSizeRe, '$1 ($2) ');
  return flattenParentheses(decodeFractions(spaced))
    .replace(/\s+/g, ' ')
    .replace(/\( ?, ?/g, '(') // 'thyme (, or oregano)'
    .replace(/\band\/or\b/gi, 'or')
    .trim()
    .replace(multipackRe, '$1 ($2 $3) ');
}

// The parser for a site without rules of its own. Unlike the others, it does not
// throw, and it never returns an empty ingredient for a line with text.
class GenericParser extends BaseRecipeParser {
  protected override _words = [
    'chopped',
    'cracked',
    'each', // '1 tsp each salt and pepper'
    'finely',
    'fresh',
    'freshly',
    'grated',
    'ground',
    'melted',
    'minced',
    'shredded',
    'sliced',
    'toasted',
  ];
  protected override _measurements = [...measurements, ...abbreviations];
  protected override _quantityRe = quantityRe;

  // '5 drops of food coloring'
  override getMeasurement(text: string): Measurement {
    const measurement = super.getMeasurement(text);
    return measurement.matched
      ? { ...measurement, pruned: measurement.pruned.replace(/^of /i, '') }
      : measurement;
  }

  protected override stripParentheses(
    parentheses: string,
    description: string,
  ): StrippedParentheses {
    return {
      parentheses,
      description: replaceParentheses(description, ''),
    };
  }

  // `and` joins two ingredients only in 'salt and pepper', or when the second has
  // an amount. It is part of the text in 'peeled and deveined shrimp'.
  protected override adjustAndSplit(descriptions: string[]): SplitDescriptions {
    const [first, second] = descriptions;
    const each = descriptions.length === 2 && eachRe.exec(first)?.[1];
    // '1 cup each half and half' is one food.
    const isOne =
      first.replace(/^.* /, '').toLowerCase() === second?.toLowerCase();
    if (each && !isOne && /^[a-z]+$/i.test(second)) {
      return { descriptions: [`each ${each}`, second] };
    }
    const isPair =
      descriptions.length === 2 &&
      first !== '' &&
      (/^\d/.test(second) ||
        (/\bsalt$/i.test(first) && /pepper/i.test(second)));
    return {
      descriptions: isPair ? descriptions : [descriptions.join(' and ')],
    };
  }

  // Leave out a missing alternative. The base parser adds one for parentheses that
  // start with the letters `or`, such as `(organic)`.
  protected override adjustOrSplit(
    descriptions: (string | undefined)[],
    parentheses: string | null,
  ): SplitDescriptions {
    const found = descriptions.filter((text) => text !== undefined);
    const named = found.filter(Boolean);
    if (named.length === 2 && parentheses === null) {
      const [first, second] = named;
      const rule = sharedNames.find((names) => names.first.test(first));
      const shared = rule?.second.exec(second)?.[1];
      if (shared) named[0] = `${first} ${shared}`;
    }
    return {
      // Without a missing one, the parentheses are in the descriptions now.
      parentheses: found.length === descriptions.length ? null : parentheses,
      descriptions: named.length ? named : [''],
    };
  }

  protected override adjustPieces(pieces: Adjustable): Adjusted {
    const { measurementObjs, descriptionObj, directions } = pieces;

    return {
      quantities: pieces.quantities.map((quantity, i) => {
        const { altMeasurement } = measurementObjs[i];
        // 3 (10-ounce) bags
        return altMeasurement
          ? `${quantity || '1'} (${altMeasurement})`
          : quantity;
      }),
      descriptions: descriptionObj.descriptions,
      directions: directions.map((piece) =>
        Array.isArray(piece) ? (piece[0] ?? {}) : piece,
      ),
    };
  }

  override parseIngredient(text: string): ParsedIngredient {
    const line = normalize(text);
    const parsed = super.parseIngredient(line);
    const isEmpty = Object.keys(parsed).length === 0;
    return isEmpty && line ? { description: line } : parsed;
  }
}

export = GenericParser;
