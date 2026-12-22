import changeCase from 'change-case';
import type { CheerioAPI } from 'cheerio';
import { decode } from '../../parsing/entities';
import { decodeFractions, substituteFraction } from '../../parsing/fractions';
import { trim } from '../../util/collections';
import { fulltext, text } from '../../util/dom';
import { linefeed } from '../../util/text';
import { type JsonLdRecipe, readJsonLdRecipe } from '../json-ld';
import {
  choosePage,
  type ExtractedImage,
  type IngredientLine,
  loadPage,
  ownText,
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
  prepTime?: string; // '1 1/2 hours'
  totalTime?: string;
  tags: string[];
}

function extractImage($: CheerioAPI): ExtractedImage {
  const image = $('.hrecipe .content-unit img').first();
  return image.length ? { src: image.attr('src'), alt: image.attr('alt') } : {};
}

function extractSummaries($: CheerioAPI): string[] {
  return $('.hrecipe .content-unit .summary p')
    .toArray()
    .map((element) => $(element))
    .filter((p) => !p.attr('class') && !p.children().first().is('small'))
    .map((p) => prettify(trim(decode(p.html() ?? ''))));
}

function extractIngredients($: CheerioAPI): IngredientLine[] {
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

function extractProcedures($: CheerioAPI): SeriousEatsPage['procedures'] {
  const procedures: SeriousEatsPage['procedures'] = [];

  for (const item of $('.hrecipe .procedure ol.instructions li').toArray()) {
    const src = $('.recipe-image-large > img', item).last().attr('src');
    // Both carry over when an item has more than one `.procedure-text`.
    let header: string | undefined;
    let steps = '';

    for (const procedure of $('.procedure-text', item).toArray()) {
      header = ownText($('strong', procedure).last()) ?? header;

      for (const paragraph of $('p', procedure).toArray()) {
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

// JSON-LD has no group headings, no step images and no alt text.
function fromJsonLd(recipe: JsonLdRecipe): SeriousEatsPage {
  const { title, datePublished, description, servings, image } = recipe;
  const { ingredients, steps, prepTime, totalTime, tags } = recipe;

  return {
    title,
    datePublished,
    servings: servings && substituteFraction(servings),
    image,
    summaries: description ? [prettify(description)] : [],
    ingredients: ingredients.map((line) => ({ text: decodeFractions(line) })),
    procedures: steps.map((step) => ({ text: prettify(step), image: {} })),
    prepTime,
    totalTime,
    tags,
  };
}

// The markup of 2014.
function fromMarkup($: CheerioAPI): SeriousEatsPage {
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
  const $ = loadPage(html);
  const recipe = readJsonLdRecipe($);
  return choosePage(recipe && fromJsonLd(recipe), () => fromMarkup($));
}
