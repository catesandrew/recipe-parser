import changeCase from 'change-case';
import { decode } from '../../parsing/entities';
import { decodeFractions, substituteFraction } from '../../parsing/fractions';
import { trim } from '../../util/collections';
import { fulltext, text } from '../../util/dom';
import { linefeed } from '../../util/text';
import { extractJsonLd } from '../jsonld/extractor';
import { toSitePage } from '../jsonld/site-page';
import type { Duration } from '../jsonld/values';
import { MAX_STEPS } from '../limits';
import {
  choosePage,
  type ExtractedImage,
  type IngredientLine,
  loadPage,
  ownText,
  type PageQuery,
  prettify,
  removeEndingColon,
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
  return $('.hrecipe .content-unit .summary p')
    .toArray()
    .map((element) => $(element))
    .filter((p) => !p.attr('class') && !p.children().first().is('small'))
    .map((p) => prettify(trim(decode(p.html() ?? ''))));
}

function extractIngredients($: PageQuery): IngredientLine[] {
  return $('.hrecipe .content-unit .ingredients ul li span')
    .toArray()
    .flatMap((span): IngredientLine[] =>
      $(span).children('strong').length
        ? $('strong', span)
            .toArray()
            .map((strong) => ({ heading: trim(text(strong)) }))
        : [{ text: decodeFractions(trim(fulltext(span))) }],
    );
}

function extractProcedures($: PageQuery): SeriousEatsPage['procedures'] {
  const procedures: SeriousEatsPage['procedures'] = [];
  let left = MAX_STEPS;

  for (const item of $('.hrecipe .procedure ol.instructions li').toArray()) {
    const src = $('.recipe-image-large > img', item).last().attr('src');
    // Both carry over when an item has more than one `.procedure-text`.
    let header: string | undefined;
    let steps = '';

    for (const procedure of $('.procedure-text', item).toArray()) {
      if (left-- <= 0) return procedures;
      header = ownText($('strong', procedure).last()) ?? header;

      for (const paragraph of $('p', procedure).toArray()) {
        if (left-- <= 0) break;
        let step = trim(prettify(fulltext(paragraph)));
        if (step && header) {
          step = trim(step.replace(header, '')).replace(/^:\s*(.*)$/, '$1');
        }
        steps += step;
      }

      if (header) {
        header = removeEndingColon(changeCase.titleCase(header));
      }
      procedures.push({ header, text: steps, image: { src } });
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
