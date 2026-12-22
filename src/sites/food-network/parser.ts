import nodePath from 'node:path';
import log from '../../log';
import type {
  Adjustable,
  Adjusted,
  DirectionPiece,
  Measurement,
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
  moveLeadingWords,
  replaceDescription,
  type ReplacementRule,
} from '../rules';

const blackWhitePepperRe = /^(?:(black|white)\s+pepper)$/;
const parenthesesRe = /\(([^)]*)\)/;
const groundRe = /^ground$/i;
const beginsWithXChickenY =
  /^((?:skinless|skin-on)\s+chicken\s+(?:breasts|thighs))(.*)$/;
const cloveGarlicRe = /^(cloves?)\s+garlic/;

const endsWithCutIntoWedges = /(\s+cut\s+into\s+wedges)$/;
const endsWithForXRe =
  /((?:\s+plus\s+(?:extra|additional))?\s+for\s+(?:(dusting|drizzling|shaving|sprinkling)))$/;
const endsWithForWorkSurfaceRe = /(\s+for\s+work\s+surface)$/;
const endsWithXRe = /(\s+(?:crumbled|packed|minced))$/;
const endsWithFromXLemondRe =
  /(\s+from\s+(\d+|one|two|three|four|five|six)(\s+(?:small|medium|large))?\s+(?:lemon|lemons|lime|lemons))$/;
const endsWithCutIntoXPieces =
  /(\s+cut\s+into\s+(\d+(?:\.\d{1,2})?(?! *\/))? *(\d+ *\/ *\d+)? *(?:-|–|to)? *(?:inch|feet|meter)? *pieces?)$/;
const endsWithBoiledRe = /(\s+boiled.*)$/;
const endsWithSeparatedAndPressedRe = /(\s+separated\s+and\s+pressed.*)$/;
const endsWithPressedThroughRe = /(\s+pressed\s+through.*)$/;
const endsWithBeatenLightlyRe = /(\s+beaten\s+lightly.*)$/;

// romaine lettuce washed, dried, and shredded
// >> description 'romaine lettuce washed'
// >> direction 'dried, and shredded'
const endsWithYRe = /(\s+(washed|chilled))$/;

// medium tomato cut into a medium dice (peeling and seeding optional)
// >> description: "tomato cut into a medium dice",
// >> direction: "peeling and seeding optional",
const endsWithCutIntoXDiceRe =
  /(\s+cut\s+into\s+a\s+((small|medium|large)\s+)?dice)$/;

const endsWithList: readonly MoveRule[] = [
  {
    re: endsWithForXRe,
  },
  {
    re: endsWithForWorkSurfaceRe,
  },
  {
    re: endsWithXRe,
  },
  {
    prefix: 'freshly squeezed',
    re: endsWithFromXLemondRe,
    join: ', ',
    action: 'append',
  },
  {
    re: endsWithCutIntoXPieces,
  },
  {
    re: endsWithCutIntoWedges,
  },
  {
    re: endsWithBoiledRe,
  },
  {
    re: endsWithSeparatedAndPressedRe,
  },
  {
    re: endsWithPressedThroughRe,
  },
  {
    re: endsWithBeatenLightlyRe,
  },
  {
    re: endsWithYRe,
    join: ', ',
    action: 'append',
  },
  {
    re: endsWithCutIntoXDiceRe,
    join: ', ',
    action: 'append',
  },
];

const beginsWithCoarselyChoppedRe = /^(coarsely\s+chopped)(.*)$/;
const beginsWithXRe = /^((?:sifted|packed)\s+)(.*)$/;
const beginsWithThinSlicedRe = /^(?:thin-sliced)(\s+)(.*)$/;
const beginsWithList: readonly LeadingRule[] = [
  {
    re: beginsWithCoarselyChoppedRe,
  },
  {
    re: beginsWithXRe,
  },
  {
    prefix: 'thinly sliced',
    re: beginsWithThinSlicedRe,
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

// What the base parser passed to `adjustPieces` before it sent one quantity and
// one measurement per description.
interface LegacyAdjustable {
  quantity?: string;
  measurementObj: Measurement;
  descriptions: string[];
  directions: DirectionPiece[];
}

interface LegacyAdjusted {
  quantity?: string;
  descriptions: string[];
  directions: DirectionPiece[];
}

class FoodNetworkParser extends BaseRecipeParser {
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
      nodePath.resolve(__dirname, '../../../test/data/food-network.js'),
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

  // FROZEN BUG: the base parser passes the plural `quantities` and
  // `measurementObjs`. The rules below still read the old singular names, so this
  // throws a TypeError on every ingredient. The goldens record that.
  protected override adjustPieces(pieces: Adjustable): Adjusted {
    return this.adjustQtyDescriptionsDirections(
      pieces as unknown as LegacyAdjustable,
    ) as unknown as Adjusted;
  }

  // Not called with valid arguments by src/. The goldens call it to cover the
  // rules.
  adjustQtyDescriptionsDirections(pieces: LegacyAdjustable): LegacyAdjusted {
    const { measurementObj } = pieces;
    const measurement = measurementObj.matched;
    const adjusted: LegacyAdjusted = {
      quantity: pieces.quantity,
      descriptions: [],
      directions: [],
    };

    if (measurement === 'inch piece') {
      measurementObj.matched = adjusted.quantity + '-' + measurement;
      adjusted.quantity = '1';
    }

    // 3 (10-ounce) bags
    if (measurementObj.altMeasurement) {
      adjusted.quantity = `${adjusted.quantity || '1'} (${measurementObj.altMeasurement})`;
    }

    pieces.descriptions.forEach((text, i) => {
      const piece = pieces.directions[i];
      const direction = piece.direction ?? '';
      let description = text;

      // replace black pepper, freshly ground
      if (blackWhitePepperRe.test(description) && groundRe.test(direction)) {
        piece.direction = 'freshly ground';
      }

      description = replaceDescription(descriptionReplacements, description);
      description = moveFromDescription(
        endsWithList,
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
        description = 'garlic ' + garlic[1];
      }

      // 2 cans tomato sauce (8 ounces each)
      if (
        measurement &&
        altMeasurementTerms.includes(measurement.toLowerCase()) &&
        piece.alt
      ) {
        adjusted.quantity = `${adjusted.quantity || '1'} (${piece.alt})`;
        delete piece.alt;
      }

      adjusted.descriptions.push(description);
      adjusted.directions.push(piece);
    });

    return adjusted;
  }
}

export = FoodNetworkParser;
