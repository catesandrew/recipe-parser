import changeCase from 'change-case';
import { substituteFraction } from '../../parsing/fractions';
import { trim } from '../../util/collections';
import { fulltext, text } from '../../util/dom';
import { splitCSS } from '../../util/text';
import {
  MAX_BACKGROUND_DEPTH,
  MAX_BACKGROUND_LENGTH,
  MAX_HEADING_LENGTH,
  MAX_NOTES,
  MAX_STEP_LENGTH,
} from '../limits';
import {
  type ExtractedImage,
  type IngredientLine,
  loadPage,
  ownText,
  type PageQuery,
  prettify,
  readSource,
  readSummaries,
  removeEndingColon,
  shortenTo,
  toLines,
} from '../page';

export interface AsideNote {
  h4?: string;
  h3?: string;
  intros: string[];
  notes: { text?: string; image: ExtractedImage }[];
}

export interface CooksIllustratedPage {
  title?: string;
  datePublished?: string;
  servings?: string;
  image: ExtractedImage;
  summaries: string[];
  ingredients: IngredientLine[];
  procedures: { header?: string; text: string }[];
  notes: string[];
  totalTime?: string; // 'PT1H20M'
  courses: string[];
  asideNotes: AsideNote[];
}

// The own text of the last of these headings.
function readHeading(headings: ReturnType<PageQuery>): string | undefined {
  const heading = ownText(headings.last());
  return heading && shortenTo(MAX_HEADING_LENGTH, heading);
}

function extractImage($: PageQuery): ExtractedImage {
  const image = $('.recipe-image .image').first();
  if (!image.length) return {};

  // FROZEN BUG: without a background, `src` is the text 'undefined'.
  const value = String(image.css('background'));
  if (value.length > MAX_BACKGROUND_LENGTH) return {};
  const [background] = splitCSS(value, MAX_BACKGROUND_DEPTH);
  if (background === undefined) return {};
  return { src: background.match(/\('(.+?)'\)/)?.[1] ?? background };
}

function extractIngredients($: PageQuery): IngredientLine[] {
  return $('.ingredients > ul li')
    .toArray()
    .flatMap((item): IngredientLine[] =>
      $(item).attr('itemprop') === 'ingredients'
        ? toLines(trim(fulltext(item)))
        : $('h5', item)
            .toArray()
            .map((heading) => ({
              heading: shortenTo(MAX_HEADING_LENGTH, trim(text(heading))),
            })),
    );
}

// '1. Heat oven' --> 'Heat oven'
// Without the lookahead, the time grows with the square of the spaces.
function removeLeadingNumber(str: string): string {
  return str.match(/^\d+\.\s+(?!\s)(.*)$/)?.[1] ?? str;
}

function extractProcedures($: PageQuery): CooksIllustratedPage['procedures'] {
  return $('.instructions ol li[itemprop="recipeInstructions"] div')
    .toArray()
    .map((procedure) => {
      const header = readHeading($('b', procedure));
      const step = removeLeadingNumber(prettify(trim(fulltext(procedure))));
      if (!header) {
        return { header, text: shortenTo(MAX_STEP_LENGTH, step) };
      }

      return {
        header: header.endsWith(':')
          ? changeCase.titleCase(removeEndingColon(header))
          : header,
        text: shortenTo(MAX_STEP_LENGTH, trim(step.replace(header, ''))),
      };
    });
}

function extractAsideNotes($: PageQuery): AsideNote[] {
  // Each of these carries over to the next note or aside that lacks its own.
  let h4: string | undefined;
  let h3: string | undefined;
  let caption: string | undefined;
  let src: string | undefined;
  let left = MAX_NOTES;

  return $('.asides > .aside')
    .toArray()
    .map((aside) => {
      h4 = readHeading($('h4', aside)) ?? h4;
      h3 = readHeading($('h3', aside)) ?? h3;
      const note: AsideNote = { h4, h3, intros: [], notes: [] };

      for (const intro of $(aside).children('p').toArray()) {
        const paragraph = prettify(trim(text(intro)));
        caption = shortenTo(MAX_HEADING_LENGTH, paragraph);
        if (paragraph) note.intros.push(shortenTo(MAX_STEP_LENGTH, paragraph));
      }

      for (const item of $('.page-item', aside).toArray()) {
        if (left-- <= 0) break;
        const image = $('figure > img', item).last();
        if (image.length) src = readSource(image);

        const figcaption = $('figure > figcaption', item).last();
        if (figcaption.length) {
          caption = shortenTo(
            MAX_HEADING_LENGTH,
            removeLeadingNumber(prettify(trim(fulltext(figcaption)))),
          );
        }
        note.notes.push({ text: caption, image: { src } });
      }
      return note;
    });
}

export function extract(html: string): CooksIllustratedPage {
  const $ = loadPage(html);
  const attributes = '.other-attributes meta';
  const published = $('meta[itemprop="datePublished"]').last();
  const totalTime = $(`${attributes}[itemprop="totalTime"]`).last();
  const servings = ownText($('h4[itemprop="recipeYield"]').last());

  return {
    title: ownText($('.recipe.content h2[itemprop="name"]').last()),
    datePublished: published.length
      ? trim(published.attr('content'))
      : undefined,
    servings: servings && substituteFraction(servings),
    image: extractImage($),
    summaries: readSummaries($('.why .full p').toArray()),
    ingredients: extractIngredients($),
    procedures: extractProcedures($),
    notes: $('.serves > p')
      .toArray()
      .slice(0, MAX_NOTES)
      .map((note) =>
        shortenTo(MAX_STEP_LENGTH, prettify(trim(fulltext(note)))),
      ),
    totalTime: totalTime.length ? trim(totalTime.attr('content')) : undefined,
    courses: $(`${attributes}[itemprop="recipeCategory"]`)
      .toArray()
      .map((course) => trim($(course).attr('content'))),
    asideNotes: extractAsideNotes($),
  };
}
