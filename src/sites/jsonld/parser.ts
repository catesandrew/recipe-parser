import type { ParsedIngredient } from '../../model/ingredient';
import type {
  Adjustable,
  Adjusted,
  SplitDescriptions,
  StrippedParentheses,
} from '../../model/pieces';
import BaseRecipeParser from '../../parsing/base-recipe-parser';
import { decodeFractions } from '../../parsing/fractions';
import { measurements } from '../../parsing/measurements';
import { MAX_INGREDIENT_LENGTH } from './limits';

// Like the pattern of the base parser, but `to` must be a word, so that the `to`
// of `1 tomato` is not read as a range.
const quantityRe =
  /(?:about\s+)?(\d+(?:\.\d{1,2})?(?! *\/))? *(\d+ *\/ *\d+)? *(?:-|–|to(?![a-z]))? *(\d+(?:\.\d{1,2})?(?! *\/))? *(\d+ *\/ *\d+)?(.*)$/i;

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

const parenthesesRe = /\(([^)]*)\)/;
const attachedUnitRe = /(\d)(tbsps?|tsps?|oz|lbs?|kg|mg|ml|cl|dl|g|l)\b/gi;
const longDecimalRe = /\b\d{1,6}\.\d{3,}/g;

// Give the amounts the form that the quantity pattern reads.
function normalize(text: string): string {
  const spaced = text
    .slice(0, MAX_INGREDIENT_LENGTH)
    .replace(/(\d)(?=[¼-¾⅐-⅞])/g, '$1 ') // '1½' --> '1 ½'
    .replace(attachedUnitRe, '$1 $2') // '200g' --> '200 g'
    .replace(longDecimalRe, (number) =>
      String(Math.round(Number(number) * 100) / 100),
    );
  return decodeFractions(spaced).replace(/\s+/g, ' ').trim();
}

// The parser for a site without rules of its own. Unlike the others, it does not
// throw, and it never returns an empty ingredient for a line with text.
class GenericParser extends BaseRecipeParser {
  protected override _words = [
    'chopped',
    'cracked',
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

  protected override stripParentheses(
    parentheses: string,
    description: string,
  ): StrippedParentheses {
    return {
      parentheses,
      description: description.replace(parenthesesRe, ''),
    };
  }

  // `and` joins two ingredients only in 'salt and pepper', or when the second has
  // an amount. It is part of the text in 'peeled and deveined shrimp'.
  protected override adjustAndSplit(descriptions: string[]): SplitDescriptions {
    const [first, second] = descriptions;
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
