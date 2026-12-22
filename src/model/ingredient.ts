// One parsed ingredient. The parsers leave a field out when it would be empty.
export interface Ingredient {
  quantity?: string; // '1 1/2', '1 to 2', '3 (10-ounce)'
  measurement?: string; // 'cups', '2-inch piece'
  altMeasurement?: string; // '10 ounce', set only by callers; see `quantity`
  description?: string; // 'all-purpose flour'
  direction?: string; // 'peeled and diced'
  alt?: string; // a second amount, such as 'about 2 tablespoons'
  isDivider?: false;
}

// Ingredients under a heading. The parsers build these with the description
// 'Or', for alternatives such as 'butter or margarine'.
export interface IngredientGroup {
  description: string;
  isDivider: true;
  ingredients: Ingredient[];
}

// What `parseIngredient` returns. A line such as 'salt and pepper' becomes a
// list.
export type ParsedIngredient = Ingredient | IngredientGroup | Ingredient[];
