import natural from 'natural';
import type { Ingredient, ParsedIngredient } from '../model/ingredient';
import type {
  Descriptions,
  DirectionAlt,
  DirectionPiece,
  IngredientPieces,
  Measurement,
  QuantityParts,
} from '../model/pieces';
import { compact, zip } from '../util/collections';
import { trimMultipleWhiteSpace } from '../util/text';
import {
  type Adjustable,
  type Adjusted,
  HookBus,
  type SplitDescriptions,
  type StrippedParentheses,
} from './hooks';
import { measurements, uncountableWords } from './measurements';
import { altMeasurementTerms } from './units';

//(\d++(?! */))? *-? *(?:(\d+) */ *(\d+))?.*$  original
//Match the regular expression below and capture its match into backreference number 1 «(\d++(?! */))?»
//Between zero and one times, as many times as possible, giving back as needed (greedy) «?»
//Match a single digit 0..9 «\d++»
//Between one and unlimited times, as many times as possible, without giving back (possessive) «++»

//Assert that it is impossible to match the regex below starting at this position (negative lookahead) «(?! */)»
//Match the space character " " literally « *»
//Between zero and unlimited times, as many times as possible, giving back as needed (greedy) «*»
//Match the character "/" literally «/»

//Match the space character " " literally « *»
//Between zero and unlimited times, as many times as possible, giving back as needed (greedy) «*»

//Match the character "-" literally «-?»
//Between zero and one times, as many times as possible, giving back as needed (greedy) «?»

//Match the space character " " literally « *»
//Between zero and unlimited times, as many times as possible, giving back as needed (greedy) «*»

//Match the regular expression below «(?:(\d+) */ *(\d+))?»
//Between zero and one times, as many times as possible, giving back as needed (greedy) «?»
//Match the regular expression below and capture its match into backreference number 2 «(\d+)»
//Match a single digit 0..9 «\d+»
//Between one and unlimited times, as many times as possible, giving back as needed (greedy) «+»
//Match the character “ ” literally « *»
//Between zero and unlimited times, as many times as possible, giving back as needed (greedy) «*»
//Match the character “/” literally «/»
//Match the character “ ” literally « *»
//Between zero and unlimited times, as many times as possible, giving back as needed (greedy) «*»
//Match the regular expression below and capture its match into backreference number 3 «(\d+)»
//Match a single digit 0..9 «\d+»
//Between one and unlimited times, as many times as possible, giving back as needed (greedy) «+»

//Match any single character that is not a line break character «.*»
//Between zero and unlimited times, as many times as possible, giving back as needed (greedy) «*»
//Assert position at the end of the string (or before the line break at the end of the string, if any) «$»
//
//*(-|to)?                                     divider
//\d++(?:\.\d{1,2})?   match decimal
//
//(\d++(?:\.\d{1,2})?(?! *\/))? *(\d+ *\/ *\d+)? *(?:-|to)? *(\d++(?:\.\d{1,2})?(?! *\/))? *(\d+ *\/ *\d+)?.*$/;
//
const quantityRe =
  /(?:about\s+)?(\d+(?:\.\d{1,2})?(?! *\/))? *(\d+ *\/ *\d+)? *(?:-|–|to)? *(\d+(?:\.\d{1,2})?(?! *\/))? *(\d+ *\/ *\d+)?(.*)$/;
const punctStr = '[-!"#$%&\'()\\*+,\\.\\/:;<=>?@\\^_`{|}~]';
const parenthesesRe = /\(([^)]*)\)/;
const frontParenthesesRe = /^\(([^)]*)\)(.*)$/;

const commaSplitterRe = /,/;
const andSplitterRe = /(?:\s+)?\band\s+/i;
const orSplitterRe = /(?:\s+)?\bor\s+/i;

const directionTokenizer = new natural.RegexpTokenizer({ pattern: /[,_]/ });
// Instead of [^A-Za-z0-9_] for \W, I customized it to
// include the hyphen for words like half-and-half.
const wordTokenizer = new natural.RegexpTokenizer({
  pattern: /[^-a-z0-9_]+/i,
});

interface ParserAttributes {
  // The regression fixture that the CLI adds scraped ingredients to.
  dataFile: string;
}

abstract class BaseRecipeParser extends HookBus {
  // Words to cut from the front of a description.
  protected _words: string[] = [];

  private readonly attributes: Partial<ParserAttributes> = {};

  constructor() {
    super();
    this.initialize();
  }

  // INTERIM: lets the JavaScript parsers keep the shape they had as Backbone
  // models. Delete it, and `initialize`, when they become classes.
  static extend<Members extends object>(
    this: new () => BaseRecipeParser,
    members: Members,
  ): new () => BaseRecipeParser & Members {
    const Parser = class extends this {};
    Object.assign(Parser.prototype, members);
    return Parser as new () => BaseRecipeParser & Members;
  }

  initialize(): void {}

  get<Name extends keyof ParserAttributes>(
    name: Name,
  ): ParserAttributes[Name] | undefined {
    return this.attributes[name];
  }

  set<Name extends keyof ParserAttributes>(
    name: Name,
    value: ParserAttributes[Name],
  ): this {
    this.attributes[name] = value;
    return this;
  }

  // Template methods. A site parser overrides them to correct what the general
  // rules get wrong. Returning undefined keeps the pieces as they are.

  protected stripParentheses(
    parentheses: string,
    description: string,
  ): StrippedParentheses | undefined {
    return this.runHook(
      'description:strip-parentheses',
      parentheses,
      description,
    );
  }

  // Unlike the others, this one must return a value.
  protected adjustAndSplit(
    descriptions: string[],
  ): SplitDescriptions | undefined {
    return this.runHook('description:split-on-and', descriptions);
  }

  // `parentheses` is null when the split text is not from parentheses.
  protected adjustOrSplit(
    descriptions: string[],
    parentheses: string | null,
  ): SplitDescriptions | undefined {
    return this.runHook('description:split-on-or', descriptions, parentheses);
  }

  // A changed measurement is passed back by mutating `pieces.measurementObjs`.
  protected adjustPieces(pieces: Adjustable): Adjusted | undefined {
    return this.runHook('adjust:qty-desc-direc', pieces);
  }

  splitComma(text: string): string[] {
    return this.splitOnRegex(commaSplitterRe, text);
  }

  splitAnd(text: string): string[] {
    return this.splitOnRegex(andSplitterRe, text);
  }

  splitOr(text: string): string[] {
    return this.splitOnRegex(orSplitterRe, text);
  }

  splitOnRegex(regex: RegExp, text: string): string[] {
    // no state in regex engine so this is a hack around it to keep
    // us from splitting within a parentheses group.
    const groups = text.match(/\(([^)]*)\)/g) || [];
    let next = 0;

    return text
      .replace(/\(([^)]*)\)/g, '-placeholder-')
      .split(regex)
      .map((item) => {
        let entry = item.trim();
        while (groups.length && entry.includes('-placeholder-')) {
          entry = entry.replace('-placeholder-', String(groups[next++]));
        }
        return entry;
      });
  }

  isQuantity(text?: string): boolean {
    return (
      !!text && this.parseQuantity(text).some((qty) => qty.whole || qty.part)
    );
  }

  // The first item is the quantity, or what comes before the `to` in it. The
  // second item is what comes after the `to`.
  parseQuantity(text: string): QuantityParts[] {
    const matches = text.replaceAll('⁄', '/').match(quantityRe);
    if (!matches) {
      return [];
    }
    return [
      { whole: matches[1], part: matches[2] },
      { whole: matches[3], part: matches[4] },
    ];
  }

  // The text after the quantity.
  pruneQuantity(text: string): string {
    // quantityRe can match an empty string, so it matches any text.
    const matches = text.replaceAll('⁄', '/').match(quantityRe);
    return matches ? matches[5] : '';
  }

  // Cut the words in `words` from the front of the text, at most `count`.
  chopWordsFromFront(
    text: string,
    words: readonly string[],
    count: number,
  ): Measurement {
    const tokens = wordTokenizer.tokenize(text).slice(0, count);
    let found = 0;

    for (let i = 0; i < tokens.length; i++) {
      const token = tokens[i].toLowerCase();
      if (!words.includes(token)) {
        break;
      }
      if (i === 0 || !uncountableWords.includes(token)) {
        found = i + 1;
      }
    }

    const matched = tokens.slice(0, found);
    for (const token of matched) {
      text = text.replace(new RegExp(token + punctStr + '?', 'i'), '').trim();
    }

    return {
      pruned: text,
      matched: matched.length ? matched.join(' ') : undefined,
    };
  }

  getQuantity(text: string): string | undefined {
    const quantities = this.parseQuantity(text)
      .map(({ whole, part }) => compact([whole, part]).join(' '))
      .filter(Boolean);
    return quantities.length ? quantities.join(' to ') : undefined;
  }

  getMeasurement(text: string): Measurement {
    // check for existence of parentheses in front
    // '3 (10-ounce) bags flat-leaf spinach, stems removed, leaves washed and dried'
    const front = splitFrontParentheses(this.pruneQuantity(text));
    const obj = this.chopWordsFromFront(front.rest, measurements, 2);

    if (front.inside) {
      obj.altMeasurement = front.inside;
    } else if (
      obj.matched &&
      obj.pruned &&
      altMeasurementTerms.includes(obj.matched.toLowerCase())
    ) {
      // now test if front of pruned has parentheses,
      // indicating a measurment for can/bag, etc..
      // '1 can (14 1/2 ounces) diced tomatoes, drained'
      // {
      //   "pruned": "(14 1/2 ounces) diced tomatoes, drained",
      //   "matched": "can"
      // }
      const { inside, rest } = splitFrontParentheses(obj.pruned);
      if (inside !== undefined) {
        obj.altMeasurement = inside;
        obj.pruned = rest;
      }
    }

    // '3 (10-ounce) bags flat-leaf spinach, stems removed, leaves washed and dried'
    // {
    //   pruned: 'flat-leaf spinach, stems removed, leaves washed and dried',
    //   matched: 'bags',
    //   altMeasurement: '10-ounce'
    // }
    return obj;
  }

  // One item per description, such as
  // {alt: undefined, direction: 'fresh, or thawed if frozen'}
  getDirectionsAndAlts(text: string): DirectionAlt[] {
    const { matchedDescriptions, parentheses, direction } =
      this.getDescriptions(text);

    return matchedDescriptions.map((matched) => {
      let rest = direction;
      let alt: string | undefined;

      if (rest) {
        // strip out parentheses from direction
        const groups = rest.match(/\(([^)]+?)\),?/g); // there's only 1 for 1..2 descriptions
        if (groups) {
          // lets go with the last match (not foolproof by any means), but
          // when there's more than one pair of parentheses, who wins?
          // cut crosswise into very thin (1/16-inch) slices (about 2 tablespoons)
          const last = groups[groups.length - 1];
          alt = last.match(parenthesesRe)?.[1];
          rest = trimMultipleWhiteSpace(rest.replace(last, '').trim());
        } else {
          // lets try tokenizing the direction and look for a `quantity` missing parentheses
          const tokens = directionTokenizer
            .tokenize(rest)
            .map((token) => token.trim().toLowerCase());
          const isShortQuantity = (token: string) =>
            wordTokenizer.tokenize(token).length <= 5 && this.isQuantity(token); // hacky
          const quantities = tokens.filter(isShortQuantity);

          if (quantities.length) {
            alt = quantities[quantities.length - 1];
            rest = tokens.filter((token) => !isShortQuantity(token)).join(', ');
          }
        }
      }

      // is parentheses a `quanity` or just a `note`?
      let note: string | undefined;
      if (parentheses) {
        if (this.isQuantity(parentheses)) {
          alt = parentheses;
        } else {
          note = parentheses;
        }
      }

      return {
        alt,
        direction: compact([matched, rest, note]).join(', ') || undefined,
      };
    });
  }

  getDescriptions(text: string): Descriptions {
    const [front, ...others] = this.splitComma(
      this.getMeasurement(text).pruned,
    );
    const direction = others.join(', ');

    let description = front;
    let parentheses: string | null | undefined;
    let isOrSplit = false;

    // strip out parentheses
    const matches = description.match(parenthesesRe);
    if (matches) {
      parentheses = matches[1];
      const stripped = this.stripParentheses(parentheses, description);
      if (stripped) {
        parentheses = stripped.parentheses;
        description = stripped.description;
      }
    }

    // split on `or` or `and`
    const ands = this.adjustAndSplit(this.splitAnd(description)); // first try `and`
    if (!ands) {
      throw new TypeError('The split on `and` returned no descriptions');
    }
    let descriptions = ands.descriptions;
    if (descriptions.length < 2) {
      const ors = this.adjustOrSplit(this.splitOr(description), null); // then try `or`
      if (ors) {
        descriptions = ors.descriptions;
      }
      if (descriptions.length > 1) {
        isOrSplit = true; // so callee can build `isDivider` data struct
      }
    }

    // if first word contained in parentheses is `or` then split
    // think of it as an alternate ingredient.
    //   ex, (or cracked white peppercorns) vs (sweet or bittersweet)
    if (parentheses && parentheses.startsWith('or')) {
      descriptions.push(this.splitOr(parentheses)[1]);
      const ors = this.adjustOrSplit(descriptions, parentheses);
      if (ors) {
        parentheses = ors.parentheses;
        descriptions = ors.descriptions;
      }
      if (descriptions.length > 1) {
        isOrSplit = true; // so callee can build `isDivider` data struct
      }
    }

    // clean up
    const chopped = descriptions.map((desc) =>
      this.chopWordsFromFront(
        trimMultipleWhiteSpace(desc).trim(),
        this._words,
        3,
      ),
    );

    return {
      isOrSplit,
      descriptions: chopped.map(({ pruned }) => pruned),
      matchedDescriptions: chopped.map(({ matched }) => matched),
      parentheses: parentheses as string | undefined,
      direction,
    };
  }

  getAllPieces(text: string): IngredientPieces {
    const quantity = this.getQuantity(text);
    const measurementObj = this.getMeasurement(text);
    const descriptionObj = this.getDescriptions(text);
    const directionAlts = this.getDirectionsAndAlts(text);

    const descriptions: string[] = [];
    const measurementObjs: Measurement[] = [];
    let quantities: (string | undefined)[] = [];
    let directions: DirectionPiece[] = [];

    descriptionObj.descriptions.forEach((desc, i) => {
      // If we have an more than one direction, the 2nd, 3rd, etc could
      // also be a quantity with different amounts, lets try
      if (i > 0 && this.isQuantity(desc)) {
        // '2 tablespoons juice from+1+lemon' --> true
        quantities.push(this.getQuantity(desc));
        measurementObjs.push(this.getMeasurement(desc));
        directions.push(this.getDirectionsAndAlts(desc));
        descriptions.push(this.getDescriptions(desc).descriptions.join(''));
      } else {
        quantities.push(quantity);
        measurementObjs.push(measurementObj);
        directions.push(directionAlts[i]);
        descriptions.push(desc);
      }
    });
    descriptionObj.descriptions = descriptions;

    // now back to regular business
    const adjusted = this.adjustPieces({
      quantities,
      measurementObjs,
      descriptionObj,
      directions,
    });
    if (adjusted) {
      descriptionObj.descriptions = adjusted.descriptions;
      directions = adjusted.directions;
      quantities = adjusted.quantities;
    }

    return {
      quantities,
      measurements: measurementObjs.map((obj) => obj.matched),
      descriptionObj,
      directions,
    };
  }

  parseIngredient(text: string): ParsedIngredient {
    const pieces = this.getAllPieces(text);

    const ingredients = zip<
      [string, DirectionPiece, string | undefined, string | undefined]
    >(
      pieces.descriptionObj.descriptions,
      pieces.directions,
      pieces.quantities,
      pieces.measurements,
    ).map(([description, { direction, alt }, quantity, measurement]) => {
      const fields = { quantity, measurement, description, direction, alt };
      // Leave out what is empty.
      return Object.fromEntries(
        Object.entries(fields).filter(([, value]) => value),
      ) as Ingredient;
    });

    if (pieces.descriptionObj.isOrSplit) {
      return { description: 'Or', isDivider: true, ingredients };
    }
    return ingredients.length === 1 ? ingredients[0] : ingredients;
  }
}

// '(10-ounce) bags spinach' --> { inside: '10-ounce', rest: 'bags spinach' }
function splitFrontParentheses(text: string): {
  inside?: string;
  rest: string;
} {
  const matches = text.match(frontParenthesesRe);
  return matches
    ? { inside: matches[1], rest: trimMultipleWhiteSpace(matches[2].trim()) }
    : { rest: text };
}

export = BaseRecipeParser;
