// What the `se`, `fn` and `ci` scrapers read from the markup of one page at most. A page
// with more nesting, elements or text is read as an empty one.

/**
 * Levels of nested elements in the markup of a page. The time to parse a page and to
 * select from it grows with its nesting. The two real pages that were checked have at
 * most 27.
 */
export const MAX_NESTING = 512;

/**
 * Elements and comments on a page. An element can be read again for each one that it is
 * nested in. The two real pages have 1943 and 1695.
 */
export const MAX_ELEMENTS = 10_000;

/**
 * Characters of text on a page, each one times the square of its level of nesting. Text is
 * read again for each element around it that is selected, and decoded at each level. The
 * scripts and styles do not count. The two real pages have 1.5 and 13.7 million.
 */
export const MAX_NESTED_TEXT = 60_000_000;

/**
 * Directions and their paragraphs that `se` reads, and notes that `ci` reads. The rest is
 * left out. When these are nested in each other, the same text is read for each one.
 */
export const MAX_STEPS = 1000;
