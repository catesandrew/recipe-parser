import changeCase from 'change-case';
import { substituteFraction } from '../../parsing/fractions';
import { trim } from '../../util/collections';
import { fulltext, text } from '../../util/dom';
import { splitCSS } from '../../util/text';
import {
  MAX_BACKGROUND_DEPTH,
  MAX_BACKGROUND_LENGTH,
  MAX_STEPS,
} from '../limits';
import {
  type ExtractedImage,
  type IngredientLine,
  loadPage,
  ownText,
  type PageQuery,
  prettify,
  readSummaries,
  removeEndingColon,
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
        ? [{ text: trim(fulltext(item)) }]
        : $('h5', item)
            .toArray()
            .map((heading) => ({ heading: trim(text(heading)) })),
    );
}

// '1. Heat oven' --> 'Heat oven'
function removeLeadingNumber(str: string): string {
  return str.match(/^\d+\.\s+(.*)$/)?.[1] ?? str;
}

function extractProcedures($: PageQuery): CooksIllustratedPage['procedures'] {
  return $('.instructions ol li[itemprop="recipeInstructions"] div')
    .toArray()
    .map((procedure) => {
      const header = ownText($('b', procedure).last());
      const step = removeLeadingNumber(prettify(trim(fulltext(procedure))));
      if (!header) return { header, text: step };

      return {
        header: header.endsWith(':')
          ? changeCase.titleCase(removeEndingColon(header))
          : header,
        text: trim(step.replace(header, '')),
      };
    });
}

function extractAsideNotes($: PageQuery): AsideNote[] {
  // Each of these carries over to the next note or aside that lacks its own.
  let h4: string | undefined;
  let h3: string | undefined;
  let caption: string | undefined;
  let src: string | undefined;
  let left = MAX_STEPS;

  return $('.asides > .aside')
    .toArray()
    .map((aside) => {
      h4 = ownText($('h4', aside).last()) ?? h4;
      h3 = ownText($('h3', aside).last()) ?? h3;
      const note: AsideNote = { h4, h3, intros: [], notes: [] };

      for (const intro of $(aside).children('p').toArray()) {
        caption = prettify(trim(text(intro)));
        if (caption) note.intros.push(caption);
      }

      for (const item of $('.page-item', aside).toArray()) {
        if (left-- <= 0) break;
        const image = $('figure > img', item).last();
        if (image.length) src = image.attr('src');

        const figcaption = $('figure > figcaption', item).last();
        if (figcaption.length) {
          caption = removeLeadingNumber(prettify(trim(fulltext(figcaption))));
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
      .map((note) => prettify(trim(fulltext(note)))),
    totalTime: totalTime.length ? trim(totalTime.attr('content')) : undefined,
    courses: $(`${attributes}[itemprop="recipeCategory"]`)
      .toArray()
      .map((course) => trim($(course).attr('content'))),
    asideNotes: extractAsideNotes($),
  };
}
