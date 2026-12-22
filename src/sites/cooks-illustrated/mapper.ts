import { constants } from '../../mac-gourmet-constants';
import type { IngredientParser } from '../../model/ingredient';
import type { Category, Note, Recipe } from '../../model/recipe';
import { linefeed } from '../../util/text';
import { MAX_NOTES } from '../limits';
import {
  mapIngredients,
  mapPublicationPage,
  mapUrl,
  type ScrapedRecipe,
  toCategory,
} from '../mapping';
import type { AsideNote, CooksIllustratedPage } from './extractor';

interface CourseNames {
  category: string;
  course?: keyof typeof constants.COURSES;
}

const courseNames = new Map<string, CourseNames>([
  ['Side Dishes', { category: 'Side Dishes' }],
  ['Main Courses', { category: 'Main Dish', course: 'Main' }],
  ['Desserts or Baked Goods', { category: 'Desserts', course: 'Dessert' }],
  ['Appetizers', { category: 'Appetizer', course: 'Appetizer' }],
]);

function mapCourses(names: readonly string[]): {
  categories: Category[];
  course?: Recipe['course'];
} {
  const categories: Category[] = [];
  // Both carry over, so an unknown name repeats the category before it.
  let category: string | undefined;
  let course: CourseNames['course'];

  for (const name of names.filter(Boolean)) {
    const known = courseNames.get(name);
    category = known?.category ?? category;
    course = known?.course ?? course;
    if (category) categories.push(toCategory(category));
  }
  return {
    categories,
    course: course && { id: constants.COURSES[course], name: course },
  };
}

// Notes, then aside notes with their pictures, in one list of at most MAX_NOTES.
function mapNotes(notes: string[], asideNotes: AsideNote[]): Note[] {
  const result: Note[] = notes.map((text) => ({ text }));

  for (const { h4, h3, intros, notes } of asideNotes) {
    // Only the first note of an aside has the headings.
    let headings = [`<h4>${h4}</h4>`, `<h3>${h3}</h3>`];
    const add = (paragraphs: (string | undefined)[], image?: Note['image']) => {
      if (result.length >= MAX_NOTES) return;
      const lines = paragraphs.map((text) => `<p>${text}</p>`);
      result.push({ text: [...headings, ...lines].join(linefeed), image });
      headings = [];
    };

    if (intros.length) add(intros);
    for (const { text, image } of notes) add([text], image);
  }
  return result.map((note, order) => ({ ...note, order, kind: 10 }));
}

export function mapPage(
  page: CooksIllustratedPage,
  parser: IngredientParser,
  url: string,
): ScrapedRecipe {
  const parsedUrl = mapUrl(url);
  const ingredients = mapIngredients(page.ingredients, parser);
  const { categories, course } = mapCourses(page.courses);

  return {
    title: page.title,
    datePublished: page.datePublished,
    servings: page.servings,
    image: page.image,
    summaries: page.summaries,
    ...ingredients,
    categories: [...ingredients.categories, ...categories],
    procedures: page.procedures,
    totalTime: page.totalTime,
    course,
    notes: mapNotes(page.notes, page.asideNotes),
    parsedUrl,
    publicationPage: mapPublicationPage(parsedUrl, page.datePublished),
  };
}
