import { load, type Cheerio, type CheerioAPI } from 'cheerio';
import { decodeHTMLAttribute } from 'entities';
import { substituteFraction } from '../parsing/fractions';
import { substituteDegree } from '../parsing/units';
import { trim } from '../util/collections';
import { text, type DomNode } from '../util/dom';

// A line of an ingredient list: an ingredient, or the heading of a group.
export type IngredientLine = { text: string } | { heading: string };

export interface ExtractedImage {
  src?: string;
  alt?: string;
}

export type PageNode = DomNode & { attribs?: Record<string, string> };

// Without recursion, because a page can have any depth of nesting.
function normalize(root: PageNode): void {
  const stack = [root];
  for (let node = stack.pop(); node; node = stack.pop()) {
    const { attribs, children } = node;

    if (node.type === 'text') {
      node.data = node.data?.replace(/\s+/g, ' ');
    }
    if (attribs) {
      for (const name of Object.keys(attribs)) {
        attribs[name] = decodeHTMLAttribute(attribs[name]);
      }
    }
    for (const child of children ?? []) stack.push(child);
  }
}

// The extractors expect what cheerio 0.13 gave them: each run of whitespace in a
// text node is one space, attributes are decoded, and text is not. The helpers in
// util/dom.ts decode text.
export function loadPage(html: string): CheerioAPI {
  const $ = load(html, { xml: { xmlMode: false, decodeEntities: false } });
  $.root()
    .toArray()
    .forEach((root) => normalize(root));
  return $;
}

// The trimmed text directly inside the first selected element.
export function ownText(selection: Cheerio<DomNode>): string | undefined {
  return selection.length ? trim(text(selection)) : undefined;
}

// '1 1/2 hours at 350 degrees F' --> '1½ hours at 350°F'
export function prettify(str: string): string {
  return substituteDegree(substituteFraction(str));
}

interface PageContents {
  ingredients: readonly unknown[];
  procedures?: readonly unknown[];
}

function hasContents({ ingredients, procedures = [] }: PageContents): boolean {
  return ingredients.length > 0 || procedures.length > 0;
}

// Prefer JSON-LD, unless only the markup has ingredients or directions.
export function choosePage<T extends PageContents>(
  jsonLd: T | undefined,
  readMarkup: () => T,
): T {
  if (jsonLd && hasContents(jsonLd)) return jsonLd;
  const markup = readMarkup();
  return jsonLd && !hasContents(markup) ? jsonLd : markup;
}

export function removeEndingColon(str: string): string {
  return str.match(/([^:]*):$/)?.[1] ?? str;
}
