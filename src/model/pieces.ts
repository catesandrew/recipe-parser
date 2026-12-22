// The intermediate results a parser combines into an ingredient.

// `whole` and `part` of '1 1/2' are '1' and '1/2'.
export interface QuantityParts {
  whole?: string;
  part?: string;
}

export interface Measurement {
  matched?: string; // 'bags'
  altMeasurement?: string; // '10-ounce'
  pruned: string; // the text after the measurement
}

export interface Descriptions {
  isOrSplit: boolean;
  descriptions: string[];
  // Leading words such as 'chopped' that were cut from each description.
  matchedDescriptions: (string | undefined)[];
  parentheses?: string;
  direction: string;
}

export interface DirectionAlt {
  direction?: string;
  alt?: string;
}

// When a second description has its own quantity, its entry is the whole list
// from `getDirectionsAndAlts`, not one item of it. The parsers then set
// `direction` and `alt` on that array. The goldens freeze this.
export type DirectionPiece = DirectionAlt | (DirectionAlt[] & DirectionAlt);

export interface IngredientPieces {
  quantities: (string | undefined)[];
  measurements: (string | undefined)[];
  descriptionObj: Descriptions;
  directions: DirectionPiece[];
}
