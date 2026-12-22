import changeCase from 'change-case';
import { substituteFraction } from '../../parsing/fractions';
import { trim } from '../../util/collections';
import { fulltext, text } from '../../util/dom';
import { extractJsonLd } from '../jsonld/extractor';
import { type SitePage, toSitePage } from '../jsonld/site-page';
import { MAX_HEADING_LENGTH } from '../limits';
import {
  choosePage,
  type ExtractedImage,
  type IngredientLine,
  loadPage,
  ownText,
  type PageQuery,
  removeEndingColon,
  shortenTo,
  toLines,
} from '../page';

// The summaries, the directions and the times are only in JSON-LD.
export type FoodNetworkPage = Partial<SitePage> &
  Pick<SitePage, 'image' | 'ingredients' | 'tags'>;

function extractImage($: PageQuery): ExtractedImage {
  const image = $('#photo img').first();
  return image.length ? { src: image.attr('src'), alt: image.attr('alt') } : {};
}

function extractIngredients($: PageQuery): IngredientLine[] {
  return $('.ingredients > ul li')
    .toArray()
    .flatMap((item): IngredientLine[] => {
      if ($(item).attr('itemprop') === 'ingredients') {
        return toLines(trim(fulltext(item)));
      }
      const heading = removeEndingColon(trim(text(item)));
      return [
        {
          heading: changeCase.titleCase(shortenTo(MAX_HEADING_LENGTH, heading)),
        },
      ];
    });
}

// The markup of 2014.
function fromMarkup($: PageQuery): FoodNetworkPage {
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
  const page = extractJsonLd(html);
  return choosePage<FoodNetworkPage>(page && toSitePage(page), () =>
    fromMarkup(loadPage(html)),
  );
}
