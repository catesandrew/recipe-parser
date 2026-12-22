import changeCase from 'change-case';
import type { CheerioAPI } from 'cheerio';
import { substituteFraction } from '../../parsing/fractions';
import { trim } from '../../util/collections';
import { fulltext, text } from '../../util/dom';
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

export interface FoodNetworkPage {
  title?: string;
  servings?: string;
  image: ExtractedImage;
  ingredients: IngredientLine[];
  tags: string[];
  // Only from JSON-LD.
  summaries?: string[];
  procedures?: { text: string; image: ExtractedImage }[];
  prepTime?: string; // '1 hour 5 minutes'
  totalTime?: string;
}

function extractImage($: CheerioAPI): ExtractedImage {
  const image = $('#photo img').first();
  return image.length ? { src: image.attr('src'), alt: image.attr('alt') } : {};
}

function extractIngredients($: CheerioAPI): IngredientLine[] {
  return $('.ingredients > ul li')
    .toArray()
    .map((item) =>
      $(item).attr('itemprop') === 'ingredients'
        ? { text: trim(fulltext(item)) }
        : {
            heading: changeCase.titleCase(removeEndingColon(trim(text(item)))),
          },
    );
}

// JSON-LD has no group headings, no step images and no alt text.
function fromJsonLd(recipe: JsonLdRecipe): FoodNetworkPage {
  const { title, description, servings, image, ingredients } = recipe;
  const { steps, prepTime, totalTime, tags } = recipe;

  return {
    title,
    servings: servings && substituteFraction(servings),
    image,
    ingredients: ingredients.map((line) => ({ text: line })),
    tags,
    summaries: description ? [prettify(description)] : [],
    procedures: steps.map((step) => ({ text: prettify(step), image: {} })),
    prepTime,
    totalTime,
  };
}

// The markup of 2014.
function fromMarkup($: CheerioAPI): FoodNetworkPage {
  const servings = ownText($('dd[itemprop="recipeYield"]').first());

  return {
    title: ownText($('.section.title > .title > h1[itemprop="name"]').last()),
    servings: servings && substituteFraction(servings),
    image: extractImage($),
    ingredients: extractIngredients($),
    tags: $('.article-info li.tags span')
      .toArray()
      .map((tag) => trim(fulltext(tag))),
  };
}

export function extract(html: string): FoodNetworkPage {
  const $ = loadPage(html);
  const recipe = readJsonLdRecipe($);
  return choosePage(recipe && fromJsonLd(recipe), () => fromMarkup($));
}
