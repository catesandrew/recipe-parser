import { load, type Cheerio, type CheerioAPI } from 'cheerio';
import { selectAll } from 'css-select';
import { decodeHTMLAttribute } from 'entities';
import { DomHandler, Parser } from 'htmlparser2';
import { substituteFraction } from '../parsing/fractions';
import { substituteDegree } from '../parsing/units';
import { trim } from '../util/collections';
import { fulltext, text, type DomNode } from '../util/dom';
import {
  MAX_ATTRIBUTES,
  MAX_ELEMENTS,
  MAX_LINE_LENGTH,
  MAX_NESTED_TEXT,
  MAX_NESTING,
  MAX_NODE_LENGTH,
  MAX_SOURCE_LENGTH,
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

// Builds the tree that cheerio would, and counts what is in it. A text, comment or
// attribute that is too long stays out of the tree. Leaving it out of the HTML instead
// would need a second parse, which can read what is around the gap in another way.
class PageHandler extends DomHandler {
  isOverLimit = false;
  private depth = 0;
  private nodes = 0;
  private attributes = 0;
  private nestedText = 0;
  private isCode = false;
  // The parser reports one text in parts.
  private pendingText = '';

  constructor(private readonly stop: () => void) {
    super();
  }

  private check(): void {
    if (
      this.depth > MAX_NESTING ||
      this.nodes > MAX_ELEMENTS ||
      this.attributes > MAX_ATTRIBUTES ||
      this.nestedText > MAX_NESTED_TEXT
    ) {
      this.isOverLimit = true;
      this.stop();
    }
  }

  private endText(): void {
    const data = this.pendingText;
    this.pendingText = '';
    if (!data || data.length > MAX_NODE_LENGTH) return;
    if (!this.isCode) this.nestedText += data.length * this.depth ** 2;
    this.check();
    super.ontext(data);
  }

  private countNode(): void {
    this.nodes++;
    this.check();
  }

  override ontext(data: string): void {
    this.pendingText += data;
  }

  // The parser calls this for each attribute, before it has the whole tag.
  onattribute(): void {
    this.attributes++;
    this.check();
  }

  override onopentag(name: string, attribs: Record<string, string>): void {
    this.endText();
    this.depth++;
    this.isCode = name === 'script' || name === 'style';
    this.countNode();
    for (const [key, value] of Object.entries(attribs)) {
      if (key.length + value.length > MAX_NODE_LENGTH) delete attribs[key];
    }
    super.onopentag(name, attribs);
  }

  override onclosetag(): void {
    this.endText();
    this.depth--;
    this.isCode = false;
    super.onclosetag();
  }

  override oncomment(data: string): void {
    this.endText();
    this.countNode();
    if (data.length <= MAX_NODE_LENGTH) super.oncomment(data);
  }

  override onprocessinginstruction(name: string, data: string): void {
    this.endText();
    this.countNode();
    if (data.length <= MAX_NODE_LENGTH) {
      super.onprocessinginstruction(name, data);
    }
  }

  override onend(): void {
    this.endText();
    super.onend();
  }
}

// Uses the parser of cheerio, and stops it as soon as the page is over a limit. Counting
// tags in the text would not do: the parser ignores a stray `</b>`, and closes some
// elements by itself.
function parsePage(html: string): DomHandler['root'] | undefined {
  const handler = new PageHandler(() => parser.pause());
  const parser = new Parser(handler, parserOptions);
  parser.write(html);
  if (!handler.isOverLimit) parser.end();
  return handler.isOverLimit ? undefined : handler.root;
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
  const $ = load(parsePage(html) ?? '', { xml: parserOptions });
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

export function shortenTo(max: number, text: string): string {
  return text.length > max ? text.slice(0, max) + '…' : text;
}

// The line of an ingredient, or nothing if it is too long to parse.
export function toLines(text: string): IngredientLine[] {
  return text.length > MAX_LINE_LENGTH ? [] : [{ text }];
}

// The address of a picture that more than one direction or note can have.
export function readSource(image: Cheerio<PageElement>): string | undefined {
  const src = image.attr('src');
  return src && src.length > MAX_SOURCE_LENGTH ? undefined : src;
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
