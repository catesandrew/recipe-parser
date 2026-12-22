// What the `se`, `fn` and `ci` scrapers read from the markup of one page at most. A page
// with more nesting, elements or text is read as an empty one. The last limit is for the
// report of every scraper.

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
 * Attributes on all the elements of a page together. The two real pages have 4603 and
 * 2870.
 */
export const MAX_ATTRIBUTES = 250_000;

/**
 * Characters of text on a page, each one times the square of its level of nesting. Text is
 * read again for each element around it that is selected, and decoded at each level. The
 * scripts and styles do not count. The two real pages have 1.5 and 13.7 million.
 */
export const MAX_NESTED_TEXT = 60_000_000;

/**
 * Directions and their paragraphs that `se` reads. The rest is left out. When these are
 * nested in each other, the same text is read for each one.
 */
export const MAX_STEPS = 1000;

/** Notes that `ci` reads. The rest is left out. Headings and captions repeat in them. */
export const MAX_NOTES = 100;

/**
 * Characters in one ingredient line. A longer one is left out, because the amounts in a part
 * of it can be wrong. The time to parse a line can grow with the square of its length.
 */
export const MAX_LINE_LENGTH = 500;

/** Characters in one heading or caption. A longer one is cut, and ends with `…`. */
export const MAX_HEADING_LENGTH = 1000;

/** Characters in one direction or note. A longer one is cut, and ends with `…`. */
export const MAX_STEP_LENGTH = 20_000;

/**
 * Characters in all the directions together that `se` reads. The last one is cut, and the
 * rest is left out. An item with more than one direction repeats the text of the first.
 */
export const MAX_STEPS_LENGTH = 1_000_000;

/**
 * Characters in the address of a picture of a direction or note, which can repeat. A longer
 * one is left out.
 */
export const MAX_SOURCE_LENGTH = 4096;

/**
 * Characters in one text, comment or attribute. A longer one is left out, and the rest of
 * the page is read. The longest in the two real pages are scripts.
 */
export const MAX_NODE_LENGTH = 1024 * 1024;

/** Paragraphs of the summary that `se` and `ci` read. The rest is left out. */
export const MAX_SUMMARIES = 20;

/** Characters in all these paragraphs together. The rest is left out. */
export const MAX_SUMMARY_LENGTH = 1_000_000;

/** Characters in the CSS background that `ci` reads an image from. A longer one gives none. */
export const MAX_BACKGROUND_LENGTH = 4096;

/** Levels of nested parentheses in this background. One with more gives no image. */
export const MAX_BACKGROUND_DEPTH = 32;

/**
 * Characters of each title, summary, ingredient, direction or other text in the report that
 * the command line prints. A longer text ends with `…` there. The recipe keeps all of it.
 */
export const MAX_REPORT_LENGTH = 2000;
