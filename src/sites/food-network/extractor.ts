import changeCase from 'change-case';
import type { CheerioAPI } from 'cheerio';
import { substituteFraction } from '../../parsing/fractions';
import { trim } from '../../util/collections';
import { fulltext, text } from '../../util/dom';
import {
  type ExtractedImage,
  type IngredientLine,
  loadPage,
  ownText,
  removeEndingColon,
} from '../page';

export interface FoodNetworkPage {
  title?: string;
  servings?: string;
  image: ExtractedImage;
  ingredients: IngredientLine[];
  tags: string[];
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

export function extract(html: string): FoodNetworkPage {
  const $ = loadPage(html);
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
