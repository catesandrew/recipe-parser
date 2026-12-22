/**
 * Levels of nested elements in the markup of a page. The time to parse a page and to
 * select from it grows with its nesting, so a page with more is read as an empty one.
 * The two real pages that were checked have at most 27.
 */
export const MAX_NESTING = 512;
