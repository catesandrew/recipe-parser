import { load } from 'cheerio';
import type { PageNode } from '../page';
import { MAX_DEPTH, MAX_NODES, MAX_TEXT_LENGTH } from './limits';
import type { JsonObject } from './values';

// Reads `itemprop` attributes into the objects that JSON-LD would have had.

// The elements that can still be visited on this page.
interface Budget {
  nodes: number;
}

// The properties of an <a> for which its address matters, and not its text.
const linkProperties = ['url', 'image', 'contentUrl', 'embedUrl'];
const lineElements = ['br', 'div', 'h2', 'h3', 'h4', 'li', 'p', 'tr'];
const skippedElements = ['script', 'style', 'template'];

// Calls `visit` for each node inside `parent`, in document order. When `visit`
// returns false, the children of that node are skipped.
function walk(
  parent: PageNode,
  budget: Budget,
  visit: (node: PageNode) => boolean,
): void {
  const stack = (parent.children ?? []).toReversed() as PageNode[];
  for (let node = stack.pop(); node; node = stack.pop()) {
    if (budget.nodes-- <= 0) return;
    if (visit(node)) {
      for (const child of (node.children ?? []).toReversed()) stack.push(child);
    }
  }
}

function readText(element: PageNode, budget: Budget): string {
  let text = '';
  walk(element, budget, ({ type, name = '', data = '' }) => {
    if (type === 'text') {
      text += data.slice(0, MAX_TEXT_LENGTH).replace(/\s+/g, ' ');
    }
    if (lineElements.includes(name)) text += '\n';
    return text.length < MAX_TEXT_LENGTH && !skippedElements.includes(name);
  });
  return text;
}

function readValue(
  element: PageNode,
  property: string,
  budget: Budget,
): string {
  const { name = '', attribs = {} } = element;
  const value =
    attribs.content ??
    attribs.datetime ??
    attribs.src ??
    (name === 'link' || linkProperties.includes(property)
      ? attribs.href
      : undefined);
  return value ?? readText(element, budget);
}

function readItem(item: PageNode, budget: Budget, depth = 0): JsonObject {
  // Without a prototype, a property named `__proto__` is like any other.
  const values: Record<string, unknown[]> = Object.create(null);

  walk(item, budget, (node) => {
    const { itemprop, itemscope } = node.attribs ?? {};
    const isItem = itemscope !== undefined;

    if (itemprop && depth < MAX_DEPTH) {
      for (const property of itemprop.trim().split(/\s+/).slice(0, 5)) {
        (values[property] ??= []).push(
          isItem
            ? readItem(node, budget, depth + 1)
            : readValue(node, property, budget),
        );
      }
    }
    return !isItem;
  });

  const node: Record<string, unknown> = Object.create(null);
  for (const [property, list] of Object.entries(values)) {
    node[property] = list.length === 1 ? list[0] : list;
  }
  node['@type'] = item.attribs?.itemtype?.trim().split(/\s+/);
  return node;
}

const recipeRe = /schema\.org\/Recipe\b/;

function countTags(html: string): number {
  let count = 0;
  for (let i = html.indexOf('<'); i >= 0; i = html.indexOf('<', i + 1)) count++;
  return count;
}

// The recipes of a page.
export function readMicrodata(html: string): JsonObject[] {
  // The time that the HTML parser takes grows with the square of the nesting.
  if (!recipeRe.test(html) || countTags(html) > MAX_NODES) return [];

  const items: PageNode[] = [];
  const $ = load(html, { xml: { xmlMode: false } });
  $.root()
    .toArray()
    .forEach((root: PageNode) =>
      walk(root, { nodes: Infinity }, (node) => {
        if (recipeRe.test(node.attribs?.itemtype ?? '')) items.push(node);
        return true;
      }),
    );

  const budget = { nodes: MAX_NODES };
  return items.map((item) => readItem(item, budget));
}
