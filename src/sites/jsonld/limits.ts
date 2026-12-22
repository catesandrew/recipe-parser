// What the generic scraper reads from one page at most. The pages come from any
// site, so each limit bounds the work and the memory that a hostile page can cost.
// What is over a limit is left out. Nothing throws.

/** Characters in one JSON-LD block. A longer block is skipped. */
export const MAX_BLOCK_LENGTH = 1_000_000;

/** JSON-LD blocks on a page. */
export const MAX_BLOCKS = 50;

/** Levels of nesting that are searched, in JSON-LD and in microdata. */
export const MAX_DEPTH = 32;

/**
 * Objects and arrays, or elements, that are searched on a page. Microdata is not read
 * from a page with more tags.
 */
export const MAX_NODES = 100_000;

/** References by `@id` that are followed on a page. */
export const MAX_REFERENCES = 1000;

/**
 * Characters and values in all the nodes that the references of a page are replaced by.
 * A node counts again for each reference to it, because it is read again each time.
 */
export const MAX_EXPANDED_CHARS = 1_000_000;

/** Items that are read from any list, such as the steps or the keywords. */
export const MAX_ARRAY_LENGTH = 1000;

/** Ingredient lines. Guessing the categories takes time for each one. */
export const MAX_INGREDIENTS = 300;

/** Characters in one text, such as a description or a step. */
export const MAX_TEXT_LENGTH = 20_000;

/** Characters in one ingredient line. */
export const MAX_INGREDIENT_LENGTH = 500;

/** Characters in a URL. A longer URL is left out. */
export const MAX_URL_LENGTH = 4096;
