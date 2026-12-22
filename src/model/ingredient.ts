/** One parsed ingredient. The parsers leave a field out when it would be empty. */
export interface Ingredient {
  /** `1 1/2`, `1 to 2`, `3 (10-ounce)` */
  quantity?: string;
  /** `cups`, `2-inch piece` */
  measurement?: string;
  /** `10 ounce`. Only callers set this; the parsers put it in `quantity`. */
  altMeasurement?: string;
  /** `all-purpose flour` */
  description?: string;
  /** `peeled and diced` */
  direction?: string;
  /** A second amount, such as `about 2 tablespoons`. */
  alt?: string;
  isDivider?: false;
}

/**
 * Ingredients under a heading. The parsers build these with the description
 * `Or`, for alternatives such as `butter or margarine`.
 */
export interface IngredientGroup {
  description: string;
  isDivider: true;
  ingredients: Ingredient[];
}

/**
 * What `parseIngredient` returns. A line such as `salt and pepper` becomes a
 * list.
 */
export type ParsedIngredient = Ingredient | IngredientGroup | Ingredient[];

/** Parses ingredient lines. */
export interface IngredientParser {
  parseIngredient(text: string): ParsedIngredient;
}
