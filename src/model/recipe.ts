import type { RecipeImage } from '../util/images';
import type { Ingredient } from './ingredient';

/** A heading and what is under it. */
export interface IngredientSection {
  description: string;
  isDivider: true;
  ingredients: IngredientNode[];
}

/** The scrapers nest what `parseIngredient` returns under section headings. */
export type IngredientNode = Ingredient | IngredientSection | IngredientNode[];

/** A step of the directions. */
export interface Procedure {
  header?: string;
  text?: string;
  image?: RecipeImage;
}

export interface Note {
  text?: string;
  /** The default is the position in the list. */
  order?: number;
  /** A MacGourmet note type. */
  kind?: number;
  image?: RecipeImage;
}

export interface RecipeTime {
  /** A MacGourmet time type, such as 9 for prep. */
  kind: number;
  hours: number;
  minutes: number;
}

export interface Category {
  /** A MacGourmet category id. */
  id: number;
  name: string;
}

/** The parts of a page address, as `url.parse` of Node.js returns them. */
export interface ParsedUrl {
  protocol?: string | null;
  slashes?: boolean | null;
  auth?: string | null;
  host?: string | null;
  hostname?: string | null;
  port?: string | null;
  pathname?: string | null;
  search?: string | null;
  query?: string | null;
  hash?: string | null;
}

/**
 * What a scraper collects from a page. A page can lack the markup for a field.
 */
export interface Recipe {
  title?: string;
  ingredients: IngredientNode;
  parsedUrl: ParsedUrl;
  categories?: Category[];
  /** A MacGourmet course. */
  course?: { id: number | string; name: string };
  procedures?: Procedure[];
  image?: RecipeImage;
  tags?: string[];
  notes?: Note[];
  times?: RecipeTime[];
  publicationPage?: string;
  summaries?: string[];
  servings?: string;
}
