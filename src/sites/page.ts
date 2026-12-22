import { load, type Cheerio, type CheerioAPI } from 'cheerio';
import { selectAll } from 'css-select';
import { decodeHTMLAttribute } from 'entities';
import { Parser } from 'htmlparser2';
import { substituteFraction } from '../parsing/fractions';
import { substituteDegree } from '../parsing/units';
import { trim } from '../util/collections';
import { fulltext, text, type DomNode } from '../util/dom';
import {
  MAX_ELEMENTS,
  MAX_NESTED_TEXT,
  MAX_NESTING,
  MAX_NODE_LENGTH,
  MAX_SUMMARIES,
  MAX_SUMMARY_LENGTH,
} from './limits';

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

const parserOptions = { xmlMode: false, decodeEntities: false };

// Runs the parser that cheerio uses, without building a tree. Returns the page without the
// texts, comments and attributes that are too long, or '' for a page that is over another
// limit, where it stops as soon as it can. Counting tags in the text would not do: the
// parser ignores a stray `</b>`, and closes some elements by itself.
function limitPage(html: string): string {
  let depth = 0;
  let nodes = 0;
  let nestedText = 0;
  let isCode = false;
  let overLimit = false;

  // The parser reports one text in parts, and leaves out a stray `</b>` between them.
  let textStart = 0;
  let textEnd = 0;
  let textLength = 0;

  // What is kept, up to `keptEnd`.
  let kept = '';
  let keptEnd = 0;

  const replace = (start: number, end: number, replacement = '') => {
    kept += html.slice(keptEnd, start) + replacement;
    keptEnd = end;
  };
  const check = () => {
    if (
      depth > MAX_NESTING ||
      nodes > MAX_ELEMENTS ||
      nestedText > MAX_NESTED_TEXT
    ) {
      overLimit = true;
      parser.pause();
    }
  };
  const endText = () => {
    if (textLength > MAX_NODE_LENGTH) {
      replace(textStart, textEnd);
    } else if (!isCode) {
      nestedText += textLength * depth ** 2;
      check();
    }
    textLength = 0;
  };
  const countComment = () => {
    endText();
    nodes++;
    check();
    const { startIndex, endIndex } = parser;
    if (endIndex - startIndex >= MAX_NODE_LENGTH) {
      // An empty comment, because `<` before it and `b>` after it must not become a tag.
      replace(startIndex, endIndex + 1, '<!---->');
    }
  };
  const parser = new Parser(
    {
      onopentagname(name) {
        endText();
        depth++;
        nodes++;
        isCode = name === 'script' || name === 'style';
        check();
      },
      onattribute() {
        const { startIndex, endIndex } = parser;
        if (endIndex - startIndex > MAX_NODE_LENGTH) {
          replace(startIndex, endIndex);
        }
      },
      onclosetag() {
        endText();
        depth--;
        isCode = false;
      },
      oncomment: countComment,
      onprocessinginstruction: countComment,
      ontext(data) {
        if (!textLength) textStart = parser.startIndex;
        textEnd = parser.endIndex + 1;
        textLength += data.length;
      },
    },
    parserOptions,
  );
  parser.write(html);
  if (!overLimit) {
    parser.end();
    // Text at the end of the page.
    endText();
  }
  return overLimit ? '' : kept + html.slice(keptEnd);
}

type PageDocument = ReturnType<CheerioAPI['root']>[number];
type PageElement = Extract<
  PageDocument['children'][number],
  { attribs: unknown }
>;

/** Selects the elements inside `parent`, or inside the page, or wraps an element. */
export type PageQuery = (
  target: string | PageElement,
  parent?: PageElement,
) => Cheerio<PageElement>;

// The extractors expect what cheerio 0.13 gave them: each run of whitespace in a
// text node is one space, attributes are decoded, and text is not. The helpers in
// util/dom.ts decode text. A page that is over a limit gives an empty document.
export function loadPage(html: string): PageQuery {
  const $ = load(limitPage(html), { xml: parserOptions });
  const [root] = $.root().toArray();
  normalize(root);

  // `$(selector)` of cheerio compares all the children of `parent` with each other, and
  // with each element that they are in. css-select takes `parent` itself.
  return (target, parent) =>
    $(
      typeof target === 'string'
        ? selectAll<PageDocument | PageElement, PageElement>(
            target,
            parent ?? root,
          )
        : target,
    );
}

// The trimmed text directly inside the first selected element.
export function ownText(selection: Cheerio<DomNode>): string | undefined {
  return selection.length ? trim(text(selection)) : undefined;
}

// '1 1/2 hours at 350 degrees F' --> '1½ hours at 350°F'
export function prettify(str: string): string {
  return substituteDegree(substituteFraction(str));
}

// The text of each paragraph, without its markup. Paragraphs can be nested in each other.
export function readSummaries(paragraphs: readonly DomNode[]): string[] {
  const summaries: string[] = [];
  let left = MAX_SUMMARY_LENGTH;

  for (const paragraph of paragraphs.slice(0, MAX_SUMMARIES)) {
    if (left <= 0) break;
    const summary = prettify(trim(fulltext(paragraph))).slice(0, left);
    left -= summary.length;
    summaries.push(summary);
  }
  return summaries;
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

// 'For the sauce:' --> 'For the sauce', and 'Note: For the sauce:' --> ' For the sauce'
export function removeEndingColon(str: string): string {
  if (!str.endsWith(':')) return str;
  const text = str.slice(0, -1);
  return text.slice(text.lastIndexOf(':') + 1);
}
