import type { DirectionPiece } from '../model/pieces';
import { compact, trim } from '../util/collections';

// The rule tables of the site parsers, and how they apply to one ingredient.
// The rules run in table order, and each one sees what the previous one changed.

// Replaces what `re` matches, and keeps the rest.
export interface ReplacementRule {
  re: RegExp;
  replacement: string;
}

// Moves the text that `re` captures out of a text and into the direction.
export interface MoveRule {
  re: RegExp;
  dirRe?: RegExp; // the direction must match this too
  descRe?: RegExp; // the description must match this too; unused if dirRe is set
  prefix?: string; // goes before the captured text
  action?: 'append' | 'prepend' | 'replace'; // the default is 'replace'
  join?: string; // goes between the captured text and the current direction
  // Returns the new description. The default cuts what `re` matches.
  rewrite?: (description: string, match: RegExpMatchArray) => string;
}

// Splits a description into a direction and the rest.
export interface LeadingRule {
  re: RegExp;
  prefix?: string;
}

// 'potatoes boiled until tender', but not the name 'hard boiled eggs'
export const endsWithBoiledRe =
  /(?!(?<=(?:^|\s)(?:[Hh]ard|[Ss]oft))\s+boiled(?:\s+[^\s,]+){0,3}\s+eggs?(?![\w-]))(\s+boiled.*)$/;

function mergeDirection(
  rule: MoveRule,
  captured: string | undefined,
  direction: string | undefined,
): string {
  const moved = compact([rule.prefix, trim(captured)]).join(' ');
  switch (rule.action) {
    case 'append':
      return compact([moved, direction]).join(rule.join);
    case 'prepend':
      return compact([direction, moved]).join(rule.join);
    default:
      return moved;
  }
}

export function replaceDescription(
  rules: readonly ReplacementRule[],
  description: string,
): string {
  for (const rule of rules) {
    description = description.replace(rule.re, rule.replacement);
  }
  return description;
}

// Changes `piece.direction`. `direction` is what it was before any rule ran.
// Returns the new description.
export function moveFromDescription(
  rules: readonly MoveRule[],
  description: string,
  direction: string,
  piece: DirectionPiece,
): string {
  for (const rule of rules) {
    const match = description.match(rule.re);
    const applies = rule.dirRe
      ? rule.dirRe.test(direction)
      : !rule.descRe || rule.descRe.test(description);

    if (match && applies) {
      description = rule.rewrite
        ? rule.rewrite(description, match)
        : description.replace(rule.re, '').trim();
      piece.direction = mergeDirection(rule, match[1], piece.direction);
    }
  }
  return description;
}

// Every description of a line has the same direction, so a long one would be searched again
// for each of them.
const MAX_SEARCHED_DIRECTION = 1000;

// Changes `piece.direction`. Returns what is left of `direction`.
export function moveFromDirection(
  rules: readonly MoveRule[],
  description: string,
  direction: string,
  piece: DirectionPiece,
): string {
  if (direction.length > MAX_SEARCHED_DIRECTION) return direction;
  for (const rule of rules) {
    const match = direction.match(rule.re);

    if (match && (!rule.descRe || rule.descRe.test(description))) {
      direction = direction.replace(rule.re, '').trim();
      piece.direction = mergeDirection(rule, match[1], direction);
    }
  }
  return direction;
}

// `packed flat-leaf parsley leaf`
// >> description 'flat-leaf parsley leaf'
// >> direction 'packed, ...'
// Changes `piece.direction`. Returns the new description.
export function moveLeadingWords(
  rules: readonly LeadingRule[],
  description: string,
  piece: DirectionPiece,
): string {
  for (const rule of rules) {
    const match = description.match(rule.re);

    if (match) {
      description = trim(match[2]);
      piece.direction = compact([
        rule.prefix,
        trim(match[1]),
        piece.direction,
      ]).join(', ');
    }
  }
  return description;
}
