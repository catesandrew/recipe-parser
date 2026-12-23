import log from '../../log';
import type {
  Adjustable,
  Adjusted,
  SplitDescriptions,
  StrippedParentheses,
} from '../../model/pieces';
import BaseRecipeParser from '../../parsing/base-recipe-parser';
import { readParentheses, replaceParentheses } from '../../parsing/parentheses';
import { altMeasurementTerms } from '../../parsing/units';
import { compact, trim } from '../../util/collections';
import { regexIndexOf } from '../../util/text';
import {
  endsWithBoiledRe,
  type LeadingRule,
  type MoveRule,
  moveFromDescription,
  moveFromDirection,
  moveLeadingWords,
  replaceDescription,
  type ReplacementRule,
} from '../rules';

// Without the lookbehind, a match from every space of a long run takes quadratic time.
const endsWithItemRe =
  /((?<!\s)\s+from(\s+(?:about))?\s+((?:\d+|one|two|three|four|five|six)(\s+(?:-|–|to)\s+(?:\d+|one|two|three|four|five|six))?)(\s+(?:small|medium|large))?\s+(?:lemons?|limes?|apples?|medium sweet potatos?))$/;
const beginsWithXChickenY =
  /^((?:skinless|skin-on)\s+chicken\s+(?:breasts?|thighs?)(?:\s+or\s+legs)?)(.*)$/;
const cloveGarlicRe = /^((cloves?)\s+garlic)(.*)$/;
const blackWhitePepperRe = /^(?:(black|white)\s+pepper)$/;
const groundRe = /^ground$/i;
const fruitRe = /(lemon|orange|lime|sweet potato)/i;
const stockBrothRe =
  /^store[- ]?bought *(low[- ]?sodium *(chicken|vegetable) *(stock|broth))$/i;
const storeBoughtBrothRe =
  /^store[- ]?bought *((?:chicken|vegetable) *(?:stock|broth))$/i;
const washedRe = /^washed *([a-zA-Z]+)$/i;

// 'juice from 1 lemon' --> 'lemon juice'
function nameFruit(description: string, match: RegExpMatchArray): string {
  const rest = description.slice(0, match.index).trim();
  const fruit = match[1].match(fruitRe);
  return fruit && !fruitRe.test(rest) ? `${fruit[1]} ${rest}` : rest;
}

const descriptionMatches: readonly MoveRule[] = [
  {
    re: /((?:\s+plus\s+(?:extra|additional))?\s+for\s+(?:(dusting|drizzling|shaving|sprinkling)))$/,
  },
  {
    re: /(?<=\bflour)(\s+for\s+dredging)$/i,
    join: ', ',
    action: 'append',
  },
  {
    re: /(\s+for\s+work\s+surface)$/,
  },
  {
    re: /(\s+(?:crumbled|packed|minced))$/,
  },
  {
    dirRe: /^(fresh|freshly squeezed)$/i,
    prefix: 'freshly squeezed',
    re: endsWithItemRe,
    action: 'replace',
    rewrite: nameFruit,
  },
  {
    descRe: /zest/i,
    prefix: 'freshly zested',
    re: endsWithItemRe,
    join: ', ',
    action: 'append',
  },
  {
    prefix: 'freshly squeezed',
    re: endsWithItemRe,
    join: ', ',
    action: 'append',
    rewrite: nameFruit,
  },
  {
    re: /(\s+cut\s+into\s+(\d+(?:\.\d{1,2})?(?!\d| *\/))? *(\d+ *\/ *\d+)? *(?:-|–|to)? *(?:inch|feet|meter)? *pieces?)$/,
  },
  {
    re: /(\s+cut\s+into\s+wedges)$/,
  },
  {
    re: endsWithBoiledRe,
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
    re: /(\s+for\s+serving.*)$/,
  },
  {
    re: /(\s+for\s+brine.*)$/,
  },
  {
    re: /^(cooked\s+and\s+peeled)/,
    join: ', ',
    action: 'append',
  },
  {
    re: /(\s+quartered)/,
    join: ', ',
    action: 'prepend',
  },
  {
    re: /((?:finely\s+)?(?:sliced|chopped))$/,
  },
  {
    re: /((?:slit\s+)?(?:lengthwise))$/,
  },
  {
    re: /^(?:of\s+)/,
    action: 'append',
  },
];

const directionMatches: readonly MoveRule[] = [
  {
    prefix: 'freshly squeezed',
    re: endsWithItemRe,
    action: 'replace',
  },
  {
    prefix: 'freshly squeezed',
    re: /^fresh-squeezed$/,
    action: 'replace',
  },
  {
    re: /^chopped\s+fresh$/i,
    action: 'append',
    prefix: 'freshly chopped',
  },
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
    re: /^kosher\s+salt$/i,
    replacement: 'kosher salt',
  },
  {
    re: /^table\s+salt$/i,
    replacement: 'table salt',
  },
  {
    re: /^butter$/,
    replacement: 'unsalted butter',
  },
  {
    // Not 'flour tortillas', where it says what kind of tortillas.
    re: /^flour(?=$|[,.;:*()]|\s+(?:[a-z]+ed(?:\s+(?:once|twice))?$|(?:about|as|at|for|from|if|in|plus|such\s+as|to|with)\b|[-–]\s))/,
    replacement: 'all-purpose flour',
  },
  {
    // It often starts the line, so with a capital too.
    re: /^flour(?=\s+for\s+dredging$)/i,
    replacement: 'all-purpose flour',
  },
];

class SeriousEatsParser extends BaseRecipeParser {
  protected override _words = [
    'chopped',
    'cold',
    'cracked',
    'cooked and peeled',
    'day-old',
    'drained',
    'finely',
    'fresh',
    'freshly',
    'fresh-squeezed',
    'frozen',
    'grated',
    'ground',
    'hard-cooked',
    'minced',
    'ripe',
    'roughly',
    'shredded',
    'sliced',
    'squeezed',
    'toasted',
  ];

  protected override stripParentheses(
    parentheses: string,
    description: string,
  ): StrippedParentheses {
    if (parentheses !== 'Anaheim') {
      // remove the parentheses from the description
      return {
        parentheses,
        description: replaceParentheses(description, ''),
      };
    }

    // BEGIN HACK
    // 3/4 pound Hatch (Anaheim) chiles (see note above)
    const [before, after] = replaceParentheses(description, '-placeholder-')
      .split('-placeholder-')
      .map((part) => part.trim());
    const note = readParentheses(after);

    return {
      parentheses: note === 'see note above' ? undefined : parentheses,
      description: [before, '(Anaheim)', replaceParentheses(after, '')].join(
        ' ',
      ),
    };
    // END HACK
  }

  protected override adjustAndSplit(descriptions: string[]): SplitDescriptions {
    const [first, second, third] = descriptions;
    const joined = { descriptions: [descriptions.join(' and ')] };

    if (descriptions.length > 2) {
      // "2 medium cooked and peeled beets, finely diced (about 1 cup)"
      // eg: 'hard-boiled eggs whites and yolks separated and pressed through a fine sieve'
      // [ 'hard-boiled eggs whites', 'yolks separated', 'pressed through a fine sieve' ]
      if (/^yolks\s+separated$/.test(second) && /^pressed.*$/.test(third)) {
        return joined;
      }
    } else if (descriptions.length > 1) {
      // eg: 'medium new potatoes boiled until tender and sliced thick'
      // [ 'medium new potatoes boiled until tender', 'sliced thick' ]
      if (/^sliced\s+thick$/.test(second)) {
        return joined;
      }
      // [ 'All-Butter Crust for a 9-inch single-crust pie partially prebaked',
      //   'cooled' ]
      if (/^cooled$/.test(second)) {
        return joined;
      }
      // "2 medium cooked and peeled beets, finely diced (about 1 cup)"
      if (/^cooked$/.test(first) && /^peeled.*$/.test(second)) {
        return joined;
      }
      // "1/2 cup chopped fresh cilantro leaves and fine stems":
      // [ 'chopped fresh cilantro leaves', 'fine stems' ]
      if (/leaves$/.test(first) && /^((?:fine)\s+)?(?:stems)/.test(second)) {
        return joined;
      }
      // "1 tablespoon zest and 2 tablespoons juice from 1 lemon"
      // [ 'zest', '2 tablespoons juice from 1 lemoon' ]
      // Not 'lemon zest' or 'finely grated zest', which would lose their words.
      if (/^zest$/i.test(first) && /juice/i.test(second)) {
        // 'juice of 1 lemon' means the same as 'juice from 1 lemon'
        const fromX = second
          .replace(/\bof\b/, 'from')
          .match(endsWithItemRe)?.[1]
          .trim();
        const fruit = second.match(/(lemon|orange|lime)/)?.[1];
        const beg = second.match(/(.*)juice(.*)/i)![1].trim();

        if (fromX && fruit) {
          return {
            descriptions: [
              [fruit, 'zest', fromX].join(' '),
              [beg, fruit, 'juice', fromX].join(' '),
            ],
          };
        }
      }
    }
    return { descriptions };
  }

  protected override adjustOrSplit(
    descriptions: string[],
    parentheses: string | null,
  ): SplitDescriptions {
    const [first, second, third] = descriptions;

    if (descriptions.length > 2) {
      // 1 1/2 quarts low-sodium homemade or store bought vegetable or chicken broth
      // [ 'low-sodium homemade', 'store bought vegetable', 'chicken broth' ]
      if (
        /^low[- ]?sodium.*$/i.test(first) &&
        /^store[- ]?bought.*/i.test(second) &&
        /^((chicken|vegetable) *(stock|broth))$/i.test(third)
      ) {
        descriptions = [
          'low-sodium vegetable broth',
          'low-sodium chicken broth',
        ];
      }
    } else if (descriptions.length > 1) {
      if (regexIndexOf(second, /^minced\s+to\s+paste$/) >= 0) {
        // eg: 'medium clove garlic pressed through a garlic press or minced to paste'
        // [ 'clove garlic pressed through a garlic press', 'minced to paste' ]
        return { descriptions: [descriptions.join(' or ')] };
      }
      if (/^thawed\s+if\s+frozen/.test(second)) {
        // eg: '3   ounces fresh strawberries (or thawed if frozen)'
        // do not kill the parentheses, lets keep em
        return { parentheses, descriptions: [first] };
      }

      const stockBroth = second.match(stockBrothRe);
      const storeBoughtBroth = second.match(storeBoughtBrothRe);
      const washed = second.match(washedRe);

      if (/^homemade(.*)$/i.test(first) && stockBroth) {
        //"2 cups homemade vegetable stock or store-bought low-sodium vegetable broth": [{
        descriptions = [stockBroth[1]];
      } else if (/^low[- ]?sodium.*$/i.test(first) && storeBoughtBroth) {
        // low-sodium homemade or store bought chicken broth": [{
        descriptions = ['low-sodium ' + storeBoughtBroth[1]];
      } else if (/^pre-rinsed/i.test(first) && washed) {
        // [ 'pre-rinsed', 'washed quinoa' ]
        descriptions = ['pre-rinsed or washed ' + washed[1]];
      } else {
        return { descriptions };
      }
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

      if (measurement && /^handful$/i.test(measurement) && !quantity) {
        measurementObj.matched = 'handful';
        quantity = '1';
      }

      // 10 ounce bag tortilla chips
      if (measurement === 'ounce bag') {
        measurementObj.altMeasurement = [quantity, 'ounce'].join(' ');
        measurementObj.matched = 'bag';
        quantity = undefined;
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

      if (/^orange\s+juice$/i.test(description) && /^fresh$/i.test(direction)) {
        piece.direction = 'freshly squeezed';
      }

      if (['boneless', 'bone-in'].includes(description.toLowerCase())) {
        const match = direction.match(beginsWithXChickenY);
        if (match) {
          piece.direction = trim(match[2]) || undefined;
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

export = SeriousEatsParser;
