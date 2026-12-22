import changeCase from 'change-case';
import { decodeFractions, substituteFraction } from '../../parsing/fractions';
import { trim } from '../../util/collections';
import { fulltext, text } from '../../util/dom';
import { linefeed } from '../../util/text';
import { extractJsonLd } from '../jsonld/extractor';
import { toSitePage } from '../jsonld/site-page';
import type { Duration } from '../jsonld/values';
import {
  MAX_HEADING_LENGTH,
  MAX_STEP_LENGTH,
  MAX_STEPS,
  MAX_STEPS_LENGTH,
} from '../limits';
import {
  choosePage,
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

export interface SeriousEatsPage {
  title?: string;
  datePublished?: string;
  servings?: string;
  image: ExtractedImage;
  summaries: string[];
  ingredients: IngredientLine[];
  procedures: { header?: string; text: string; image: ExtractedImage }[];
  prepTime?: string | Duration; // '1 1/2 hours', or from JSON-LD
  totalTime?: string | Duration;
  tags: string[];
}

function extractImage($: PageQuery): ExtractedImage {
  const image = $('.hrecipe .content-unit img').first();
  return image.length ? { src: image.attr('src'), alt: image.attr('alt') } : {};
}

function extractSummaries($: PageQuery): string[] {
  return readSummaries(
    $('.hrecipe .content-unit .summary p')
      .toArray()
      .filter((element) => {
        const p = $(element);
        return !p.attr('class') && !p.children().first().is('small');
      }),
  );
}

function extractIngredients($: PageQuery): IngredientLine[] {
  return $('.hrecipe .content-unit .ingredients ul li span')
    .toArray()
    .flatMap((span): IngredientLine[] =>
      $(span).children('strong').length
        ? $('strong', span)
            .toArray()
            .map((strong) => ({
              heading: shortenTo(MAX_HEADING_LENGTH, trim(text(strong))),
            }))
        : toLines(decodeFractions(trim(fulltext(span)))),
    );
}

function extractProcedures($: PageQuery): SeriousEatsPage['procedures'] {
  const procedures: SeriousEatsPage['procedures'] = [];
  let left = MAX_STEPS;
  let charsLeft = MAX_STEPS_LENGTH;

  for (const item of $('.hrecipe .procedure ol.instructions li').toArray()) {
    const src = readSource($('.recipe-image-large > img', item).last());
    // Both carry over when an item has more than one `.procedure-text`.
    let header: string | undefined;
    let steps = '';

    for (const procedure of $('.procedure-text', item).toArray()) {
      if (left-- <= 0 || charsLeft <= 0) return procedures;
      const strong = ownText($('strong', procedure).last());
      const label =
        strong === undefined ? header : shortenTo(MAX_HEADING_LENGTH, strong);

      for (const paragraph of $('p', procedure).toArray()) {
        if (left-- <= 0) break;
        let step = trim(prettify(fulltext(paragraph)));
        if (step && label) {
          step = trim(step.replace(label, '')).replace(
            /^:\s*(?!\s)(.*)$/, // without the lookahead, the time is quadratic
            '$1',
          );
        }
        // What is longer is cut anyway, and copying it each time is slow.
        if (steps.length <= MAX_STEP_LENGTH) steps += step;
      }

      if (strong !== undefined) {
        header = label && removeEndingColon(changeCase.titleCase(label));
      }
      const max = Math.min(MAX_STEP_LENGTH, charsLeft);
      procedures.push({ header, text: shortenTo(max, steps), image: { src } });
      charsLeft -= Math.min(max, steps.length);
    }
  }
  return procedures;
}

function fromJsonLd(html: string): SeriousEatsPage | undefined {
  const page = extractJsonLd(html);
  if (!page) return undefined;

  return {
    ...toSitePage(page),
    // Without the time of day.
    datePublished: page.datePublished?.replace(/T\d.*$/, ''),
    ingredients: page.ingredients.map((line) =>
      'text' in line ? { text: decodeFractions(line.text) } : line,
    ),
  };
}

// The markup of 2014.
function fromMarkup($: PageQuery): SeriousEatsPage {
  const about = '.hrecipe .recipe-about td span';
  const published = $('footer.metadata > time').last();
  const servings = ownText($(`${about}.yield`).last());

  return {
    title: ownText($('.hrecipe h1.fn').last()),
    // The date is on the first line. The time of day follows a <br>.
    datePublished: published.length
      ? trim(text(published).split(linefeed)[0])
      : undefined,
    servings: servings && substituteFraction(servings),
    image: extractImage($),
    summaries: extractSummaries($),
    ingredients: extractIngredients($),
    procedures: extractProcedures($),
    prepTime: ownText($(`${about}.prepTime`).first()),
    totalTime: ownText($(`${about}.totalTime`).first()),
    tags: $('.hrecipe .tags li')
      .toArray()
      .map((tag) => trim(fulltext(tag))),
  };
}

export function extract(html: string): SeriousEatsPage {
  return choosePage(fromJsonLd(html), () => fromMarkup(loadPage(html)));
}
