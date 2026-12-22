import { format } from 'node:url';
import type { Ingredient } from './model/ingredient';
import type { IngredientNode, Recipe } from './model/recipe';
import { substituteFraction } from './parsing/fractions';
import { substituteDegree } from './parsing/units';
import { trim } from './util/collections';
import type { RecipeImage } from './util/images';
import { linefeed, trimMultipleWhiteSpace } from './util/text';

// The keys are MacGourmet's. Their order is the order in the plist.

interface ExportedIngredient {
  DESCRIPTION?: string;
  DIRECTION: string;
  INCLUDED_RECIPE_ID: number;
  IS_DIVIDER: boolean;
  IS_MAIN: boolean;
  MEASUREMENT: string;
  QUANTITY: string;
}

interface ExportedSection {
  DIVIDER_INGREDIENT: ExportedIngredient;
  INGREDIENTS: ExportedNode[];
}

type ExportedNode = ExportedIngredient | ExportedSection;

// A key that is present but undefined is written to the plist, so leave it out.
function exportImage(image?: RecipeImage): { IMAGE?: string } {
  return image?.data ? { IMAGE: image.data } : {};
}

function exportIngredient(ingredient: Ingredient): ExportedIngredient {
  let direction = ingredient.direction || '';
  if (ingredient.alt) {
    direction += `${direction && ' '}(${ingredient.alt})`;
  }

  return {
    DESCRIPTION: ingredient.description,
    DIRECTION: substituteDegree(substituteFraction(direction)),
    INCLUDED_RECIPE_ID: -1,
    IS_DIVIDER: false,
    IS_MAIN: false,
    MEASUREMENT: ingredient.measurement || '',
    QUANTITY: ingredient.quantity || '',
  };
}

function exportIngredients(node: IngredientNode): ExportedNode[] {
  if (Array.isArray(node)) {
    return node.flatMap(exportIngredients);
  }
  if (!node.isDivider) {
    return [exportIngredient(node)];
  }
  if (node.description === 'Or') {
    // Flatten the alternatives. The parsers put only plain ingredients here.
    const alternatives = node.ingredients as Ingredient[];
    const first = alternatives[0];
    const description = alternatives
      .map((ingredient) => ingredient.description)
      .join(' or ');
    return [
      exportIngredient({
        quantity: first.quantity,
        measurement: first.measurement,
        description,
        direction: first.direction,
        alt: first.alt,
      }),
    ];
  }
  return [
    {
      DIVIDER_INGREDIENT: {
        DESCRIPTION: node.description,
        DIRECTION: '',
        INCLUDED_RECIPE_ID: -1,
        IS_DIVIDER: true,
        IS_MAIN: false,
        MEASUREMENT: '',
        QUANTITY: String(node.ingredients.length),
      },
      INGREDIENTS: exportIngredients(node.ingredients),
    },
  ];
}

class MacGourmetExport {
  exportRecipe(item: Recipe, source: string) {
    return {
      AFFILIATE_ID: -1,
      CATEGORIES: (item.categories || []).map(({ id, name }) => ({
        CATEGORY_ID: id,
        ITEM_TYPE_ID: 102,
        NAME: name,
        USER_ADDED: false,
      })),
      COURSE_ID: item.course ? parseInt(String(item.course.id), 10) : 2,
      COURSE_NAME: item.course ? item.course.name : 'Main',
      CUISINE_ID: -1,
      DIFFICULTY: 0,
      DIRECTIONS_LIST: (item.procedures || [])
        .filter(({ text }) => trim(text))
        .map(({ header, text, image }) => ({
          VARIATION_ID: -1,
          LABEL_TEXT: header || '',
          IS_HIGHLIGHTED: false,
          DIRECTION_TEXT: trimMultipleWhiteSpace(trim(text)),
          ...exportImage(image),
        })),
      ...(item.image?.data && { EXPORT_TYPE: 'BINARY' }),
      ...exportImage(item.image),
      INGREDIENTS_TREE: exportIngredients(item.ingredients),
      KEYWORDS: item.tags ? item.tags.join(', ') : '',
      MEASUREMENT_SYSTEM: 0, // US Standard
      NAME: item.title,
      NOTE: '',
      NOTES_LIST: (item.notes || []).map(({ text, image, order, kind }, i) => ({
        NOTE_TEXT: text,
        ...exportImage(image),
        SORT_ORDER: order ?? i,
        TYPE_ID: kind ?? 10,
      })),
      NUTRITION: '',
      ...(item.times && {
        PREP_TIMES: item.times.map(({ kind, hours, minutes }) => ({
          TIME_TYPE_ID: kind,
          AMOUNT: hours > 0 ? hours : minutes,
          AMOUNT_2: hours > 0 ? minutes : 0,
          TIME_UNIT_ID: hours > 0 ? 1 : 2,
          TIME_UNIT_2_ID: hours > 0 ? 2 : 1,
        })),
      }),
      PUBLICATION_PAGE: item.publicationPage,
      SERVINGS: 1,
      SOURCE: source,
      SUMMARY: (item.summaries || [])
        .map((summary) => `<p>${summary}</p>`)
        .join(linefeed),
      TYPE: 102,
      URL: format(item.parsedUrl),
      YIELD: item.servings,
    };
  }
}

export = MacGourmetExport;
