import type { UrlObject } from 'node:url';
import type { RecipeImage } from '../util/images';
import type { Ingredient } from './ingredient';

// A heading and what is under it.
export interface IngredientSection {
  description: string;
  isDivider: true;
  ingredients: IngredientNode[];
}

// The scrapers nest what `parseIngredient` returns under section headings.
export type IngredientNode = Ingredient | IngredientSection | IngredientNode[];

export interface Procedure {
  header?: string;
  text?: string;
  image?: RecipeImage;
}

export interface Note {
  text?: string;
  order?: number; // the default is the position in the list
  kind?: number; // a MacGourmet note type
  image?: RecipeImage;
}

export interface RecipeTime {
  kind: number; // a MacGourmet time type, such as 9 for prep
  hours: number;
  minutes: number;
}

export interface Category {
  id: number; // a MacGourmet category id
  name: string;
}

// What a scraper collects from a page. A page can lack the markup for a field.
export interface Recipe {
  title?: string;
  ingredients: IngredientNode;
  parsedUrl: UrlObject;
  categories?: Category[];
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
