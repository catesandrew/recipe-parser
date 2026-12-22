import { decode } from '../parsing/entities';
import { linefeed } from './text';

export interface DomNode {
  type?: string;
  name?: string;
  data?: string;
  children?: DomNode[]; // text and comments have none
}

// Nested elements that text is read from. Text that is deeper is left out, because a
// page with enough nesting would overflow the stack. Browsers nest no deeper either.
const maxDepth = 512;

// A cheerio selection. Only its first element is read.
export interface DomSelection {
  [index: number]: DomNode;
  children: (...args: never[]) => unknown;
}

function childrenOf(elem: DomNode | DomSelection): DomNode[] {
  const node =
    typeof elem.children === 'function'
      ? (elem as DomSelection)[0]
      : (elem as DomNode);
  return node.children || [];
}

// returns text immediately inside the selected element
export function rawtext(elem: DomNode | DomSelection): string {
  const children = childrenOf(elem);
  let result = '';

  for (let i = 0; i < children.length; i++) {
    if (children[i].type === 'text') {
      result += children[i].data;
    }
  }
  return result;
}

//
// <a href="hello.htm">Hello <b>World!</b></a>
//
// text($('a'))
//   => outputs 'Hello'
//
// outputs the text DIRECTLY inside the tag. like rawtext but BR's
// replaced with \n, and entities decoded
export function text(elem: DomNode | DomSelection): string {
  const children = childrenOf(elem);
  let result = '';

  for (let i = 0; i < children.length; i++) {
    const child = children[i];
    if (child.type === 'text') {
      result += child.data;
    } else if (child.name === 'br') {
      result += linefeed;
    }
  }
  return decode(result);
}

// same as rawtext, but also includes text inside nested elems
export function striptags(elem: DomNode | DomSelection, depth = 0): string {
  if (depth > maxDepth) return '';
  let result = '';

  for (const child of childrenOf(elem)) {
    if (child.type === 'text') {
      result += child.data;
    } else if (child.type === 'tag') {
      result += striptags(child, depth + 1);
    }
  }
  return result;
}

//
// <a href="hello.htm">Hello <b>World!</b></a>
//
// fulltext($('a'))
//   => outputs 'Hello World!'
//
// outputs the text inside the tag including the text inside of each nested
// tag. BR's replaced with \n, and entities decoded;
export function fulltext(elem: DomNode | DomSelection, depth = 0): string {
  if (depth > maxDepth) return '';
  let result = '';

  for (const child of childrenOf(elem)) {
    if (child.type === 'text') {
      result += child.data;
    } else if (child.name === 'br') {
      result += linefeed;
    } else if (child.type === 'tag') {
      result += fulltext(child, depth + 1);
    }
  }
  return decode(result);
}
