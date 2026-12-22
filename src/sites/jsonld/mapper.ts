import { constants } from '../../mac-gourmet-constants';
import type { IngredientParser } from '../../model/ingredient';
import type { Category, Recipe, RecipeTime } from '../../model/recipe';
import {
  mapIngredients,
  mapPublicationPage,
  mapUrl,
  type ScrapedRecipe,
  toCategory,
} from '../mapping';
import type { JsonLdPage } from './extractor';
import type { Duration } from './values';

type CourseName = keyof typeof constants.COURSES;

// 'Soup' and 'soups' are the same.
const toKey = (name: string) => name.toLowerCase().replace(/s$/, '');

const categoryNames = new Map(
  Object.keys(constants.CATEGORIES).map((name) => [toKey(name), name]),
);
const courseNames = new Map<string, CourseName>([
  ...(Object.keys(constants.COURSES) as CourseName[]).map(
    (name): [string, CourseName] => [toKey(name), name],
  ),
  ['main course', 'Main'],
  ['main dish', 'Main'],
]);

function mapCourse(names: readonly string[]): Recipe['course'] {
  const course = names
    .map((name) => courseNames.get(toKey(name)))
    .find(Boolean);
  return course && { id: constants.COURSES[course], name: course };
}

// The categories that the site names come before the guessed ones.
function mapCategories(
  names: readonly string[],
  guessed: readonly Category[],
): Category[] {
  const named = names.flatMap((name) => categoryNames.get(toKey(name)) ?? []);
  const all = [...named.map(toCategory), ...guessed];
  return [...new Map(all.map((category) => [category.id, category])).values()];
}

// Leave out what differs only in case.
function unique(texts: readonly string[]): string[] {
  const byKey = new Map<string, string>();
  for (const text of texts) {
    const key = text.toLowerCase();
    if (!byKey.has(key)) byKey.set(key, text);
  }
  return [...byKey.values()];
}

function mapTime(duration: Duration | undefined, kind: number): RecipeTime[] {
  if (!duration) return [];
  const { minutes } = duration;
  return [{ kind, hours: Math.floor(minutes / 60), minutes: minutes % 60 }];
}

// The address of a picture or video, if it is one that can be fetched.
function resolveUrl(src: string | undefined, base: string): string | undefined {
  const url = src === undefined ? null : URL.parse(src, base);
  return url && /^https?:$/.test(url.protocol) ? url.href : undefined;
}

function mapImage(src: string | undefined, base: string): Recipe['image'] {
  const url = resolveUrl(src, base);
  return url === undefined ? undefined : { src: url };
}

// A line that `parser` throws on is kept as a description. Otherwise it would end
// the list, because the parsers of the other sites throw on some lines.
function keepLines(parser: IngredientParser): IngredientParser {
  return {
    parseIngredient(text) {
      try {
        return parser.parseIngredient(text);
      } catch {
        return { description: text };
      }
    },
  };
}

export function mapPage(
  page: JsonLdPage | undefined,
  parser: IngredientParser,
  url: string,
): ScrapedRecipe | undefined {
  if (!page) return undefined;

  const parsedUrl = mapUrl(url);
  const mapped = mapIngredients(page.ingredients, keepLines(parser));

  return {
    title: page.title,
    authors: page.authors,
    datePublished: page.datePublished,
    servings: page.servings,
    image: mapImage(page.image, url),
    videoUrl: resolveUrl(page.video, url),
    summaries: page.summaries,
    ...mapped,
    categories: mapCategories(page.categories, mapped.categories),
    course: mapCourse(page.categories),
    procedures: page.procedures.map(({ header, text, image }) => ({
      header,
      text,
      image: mapImage(image, url),
    })),
    notes: [],
    // MacGourmet's kinds: 9 is prep, 30 is total.
    times: [...mapTime(page.prepTime, 9), ...mapTime(page.totalTime, 30)],
    cookTime: page.cookTime?.text,
    totalTime: page.totalTime?.text,
    tags: unique([...page.keywords, ...page.categories, ...page.cuisines]),
    nutrition: page.nutrition,
    rating: page.rating,
    parsedUrl,
    publicationPage: mapPublicationPage(parsedUrl, page.datePublished),
  };
}
