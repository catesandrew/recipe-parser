import nodePath from 'node:path';
import log from '../../log';
import type {
  Adjustable,
  Adjusted,
  SplitDescriptions,
  StrippedParentheses,
} from '../../model/pieces';
import BaseRecipeParser from '../../parsing/base-recipe-parser';
import { altMeasurementTerms } from '../../parsing/units';
import { compact, trim } from '../../util/collections';
import { regexIndexOf } from '../../util/text';
import {
  type LeadingRule,
  type MoveRule,
  moveFromDescription,
  moveFromDirection,
  moveLeadingWords,
  replaceDescription,
  type ReplacementRule,
} from '../rules';

const endsWithItemRe =
  /(\s+from(\s+(?:about))?\s+((?:\d+|one|two|three|four|five|six)(\s+(?:-|–|to)\s+(?:\d+|one|two|three|four|five|six))?)(\s+(?:small|medium|large))?\s+(?:lemons?|limes?|apples?|medium sweet potatos?))$/;
const beginsWithXChickenY =
  /^((?:skinless|skin-on)\s+chicken\s+(?:breasts|thighs))(.*)$/;
const cloveGarlicRe = /^((cloves?)\s+garlic)(.*)$/;
const blackWhitePepperRe = /^(?:(black|white)\s+pepper)$/;
const parenthesesRe = /\(([^)]*)\)/;
const groundRe = /^ground$/i;

const descriptionMatches: readonly MoveRule[] = [
  {
    re: /((?:\s+plus\s+(?:extra|additional))?\s+for\s+(?:(dusting|drizzling|shaving|sprinkling)))$/,
  },
  {
    re: /(\s+for\s+work\s+surface)$/,
  },
  {
    re: /(\s+(?:crumbled|packed|minced))$/,
  },
  {
    prefix: 'freshly squeezed',
    re: endsWithItemRe,
    join: ', ',
    action: 'append',
  },
  {
    re: /(\s+cut\s+into\s+(\d+(?:\.\d{1,2})?(?! *\/))? *(\d+ *\/ *\d+)? *(?:-|–|to)? *(?:inch|feet|meter)? *pieces?)$/,
  },
  {
    re: /(\s+cut\s+into\s+wedges)$/,
  },
  {
    re: /(\s+boiled.*)$/,
  },
  {
    re: /(\s+separated\s+and\s+pressed.*)$/,
  },
  {
    re: /(\s+pressed\s+through.*)$/,
  },
  {
    re: /(\s+beaten\s+lightly.*)$/,
  },
  {
    re: /(\s+(washed|chilled))$/,
    join: ', ',
    action: 'append',
  },
  {
    re: /(\s+cut\s+into\s+a\s+((small|medium|large)\s+)?dice)$/,
    join: ', ',
    action: 'append',
  },
  {
    // fermented fish sauce such as nuoc mam
    re: /(such\s+as\s+.*)$/,
    join: ', ',
    action: 'append',
  },
];

const directionMatches: readonly MoveRule[] = [
  {
    descRe: /^nutmeg$/i,
    re: /^grated$/i,
    action: 'append',
    prefix: 'freshly grated',
  },
];

const beginsWithList: readonly LeadingRule[] = [
  {
    re: /^(coarsely\s+chopped)(.*)$/,
  },
  {
    re: /^((?:sifted|packed)\s+)(.*)$/,
  },
  {
    prefix: 'thinly sliced',
    re: /^(?:thin-sliced)(\s+)(.*)$/,
  },
];

const descriptionReplacements: readonly ReplacementRule[] = [
  {
    re: /^salt$/i,
    replacement: 'kosher salt',
  },
  {
    re: /^table\s+salt$/i,
    replacement: 'table salt',
  },
];

class CooksIllustratedParser extends BaseRecipeParser {
  protected override _words = [
    'chopped',
    'cracked',
    'finely',
    'fresh',
    'grated',
    'ground',
    'hard-cooked',
    'minced',
    'ripe',
    'shredded',
    'toasted',
  ];

  constructor() {
    super();
    this.set(
      'dataFile',
      nodePath.resolve(__dirname, '../../../test/data/cooks-illustrated.js'),
    );
  }

  protected override stripParentheses(
    parentheses: string,
    description: string,
  ): StrippedParentheses {
    // remove the parentheses from the description
    return {
      parentheses,
      description: description.replace(parenthesesRe, ''),
    };
  }

  protected override adjustAndSplit(descriptions: string[]): SplitDescriptions {
    if (descriptions.length > 2) {
      // eg: 'hard-boiled eggs whites and yolks separated and pressed through a fine sieve'
      // [ 'hard-boiled eggs whites', 'yolks separated', 'pressed through a fine sieve' ]
      if (
        /^yolks\s+separated$/.test(descriptions[1]) &&
        /^pressed.*$/.test(descriptions[2])
      ) {
        return { descriptions: [descriptions.join(' and ')] };
      }
    } else if (descriptions.length > 1) {
      // eg: 'medium new potatoes boiled until tender and sliced thick'
      // [ 'medium new potatoes boiled until tender', 'sliced thick' ]
      if (/^sliced\s+thick$/.test(descriptions[1])) {
        return { descriptions: [descriptions.join(' and ')] };
      }
    }
    return { descriptions };
  }

  protected override adjustOrSplit(
    descriptions: string[],
    parentheses: string | null,
  ): SplitDescriptions {
    if (descriptions.length > 1) {
      // eg: 'medium clove garlic pressed through a garlic press or minced to paste'
      // [ 'clove garlic pressed through a garlic press', 'minced to paste' ]
      // FROZEN BUG: parentheses such as `(organic)` start with `or` but do not split,
      // so the second description is undefined and regexIndexOf throws.
      if (regexIndexOf(descriptions[1], /^minced\s+to\s+paste$/) >= 0) {
        return { descriptions: [descriptions.join(' or ')] };
      }
      // eg: '3   ounces fresh strawberries (or thawed if frozen)'
      if (/^thawed\s+if\s+frozen/.test(descriptions[1])) {
        // do not kill the parentheses, lets keep em
        return { parentheses, descriptions: [descriptions[0]] };
      }
      return { descriptions };
    }
    return { parentheses, descriptions };
  }

  protected override adjustPieces(pieces: Adjustable): Adjusted {
    const { quantities, measurementObjs, descriptionObj, directions } = pieces;
    const adjusted: Adjusted = {
      quantities: [],
      descriptions: [],
      directions: [],
    };

    descriptionObj.descriptions.forEach((text, i) => {
      const piece = directions[i];
      const measurementObj = measurementObjs[i];
      const measurement = measurementObj.matched;
      let description = text;
      let direction = piece.direction ?? '';
      let quantity = quantities[i];

      if (measurement === 'inch piece') {
        measurementObj.matched = quantity + '-' + measurement;
        quantity = '1';
      }

      // 3 (10-ounce) bags
      if (measurementObj.altMeasurement) {
        quantity = `${quantity || '1'} (${measurementObj.altMeasurement})`;
      }

      // replace black pepper, freshly ground
      if (blackWhitePepperRe.test(description) && groundRe.test(direction)) {
        piece.direction = 'freshly ground';
      }

      description = replaceDescription(descriptionReplacements, description);
      description = moveFromDescription(
        descriptionMatches,
        description,
        direction,
        piece,
      );
      direction = moveFromDirection(
        directionMatches,
        description,
        direction,
        piece,
      );
      description = moveLeadingWords(beginsWithList, description, piece);

      if (['boneless', 'bone-in'].includes(description.toLowerCase())) {
        const match = direction.match(beginsWithXChickenY);
        if (match) {
          piece.direction = trim(match[2]);
          description = compact([description, trim(match[1])]).join(', ');
        }
      }

      if (description.toLowerCase() === 'vegetable cooking spray') {
        log.warn('Vegetable Cooking Spray amongst ingredients');
      }

      const garlic = description.match(cloveGarlicRe);
      if (garlic) {
        description = compact(['garlic', trim(garlic[2])]).join(' ');
        piece.direction = compact([piece.direction, trim(garlic[3])]).join(
          ', ',
        );
      }

      // 2 cans tomato sauce (8 ounces each)
      if (
        measurement &&
        altMeasurementTerms.includes(measurement.toLowerCase()) &&
        piece.alt
      ) {
        quantity = `${quantity || '1'} (${piece.alt})`;
        delete piece.alt;
      }

      adjusted.quantities.push(quantity);
      adjusted.descriptions.push(description);
      adjusted.directions.push(piece);
    });

    return adjusted;
  }
}

export = CooksIllustratedParser;
