import { decodeHTML, decodeHTMLAttribute } from 'entities';
import { MAX_ARRAY_LENGTH, MAX_TEXT_LENGTH, MAX_URL_LENGTH } from './limits';

// Readers for values that can have any type. They return nothing for a type that
// they do not know.

export type JsonObject = { readonly [key: string]: unknown };

export function isObject(value: unknown): value is JsonObject {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

// The characters in the strings of a value, and one for each value in it. Stops
// counting soon after `max`. Without recursion, because the nesting has no limit.
export function sizeOf(value: unknown, max: number): number {
  const stack = [value];
  let size = 0;
  while (stack.length && size <= max) {
    const item = stack.pop();
    size += typeof item === 'string' ? item.length + 1 : 1;
    if (typeof item === 'object' && item !== null) {
      for (const inner of Object.values(item)) stack.push(inner);
    }
  }
  return size;
}

// schema.org allows one value wherever it allows a list.
export function listOf(value: unknown): unknown[] {
  const list = isObject(value) ? (value['@list'] ?? value) : value;
  if (list === undefined || list === null) return [];
  if (!Array.isArray(list)) return [list];
  return list.slice(0, MAX_ARRAY_LENGTH).flat().slice(0, MAX_ARRAY_LENGTH);
}

// 'Recipe', 'schema:Recipe', 'http://schema.org/Recipe' or a list of them.
export function hasType(node: JsonObject, type: string): boolean {
  return listOf(node['@type']).some(
    (name) =>
      typeof name === 'string' && name.split(/[/:#]/).at(-1)?.trim() === type,
  );
}

// Decode the entities and cut the tags. A tag that ends a line starts a new one.
// Twice, because plugins encode text that is encoded already.
export function cleanLines(text: string): string[] {
  let result = text.slice(0, MAX_TEXT_LENGTH);
  for (let pass = 0; pass < 2; pass++) {
    result = decodeHTML(result)
      .replace(/<(?:br|\/p|\/li|\/div|\/h[1-6])\b[^<>]*>/gi, '\n')
      .replace(/<\/?[a-z][^<>]*>/gi, '');
  }
  return result
    .split(/[\r\n]+/)
    .map((line) => line.replace(/\s+/g, ' ').trim())
    .filter(Boolean);
}

function textOf(value: unknown): string {
  if (typeof value === 'string') return cleanLines(value).join(' ');
  // JSON.parse reads 1e999 as Infinity.
  if (typeof value === 'number') {
    return Number.isFinite(value) ? String(value) : '';
  }
  if (!isObject(value)) return '';

  // A language-tagged value, a Person, a DefinedTerm, a QuantitativeValue, ...
  const inner = [value['@value'], value.name, value.text, value.value].find(
    (item) => typeof item === 'string' || typeof item === 'number',
  );
  return inner === undefined ? '' : textOf(inner);
}

export function textsOf(value: unknown): string[] {
  return listOf(value).map(textOf).filter(Boolean);
}

// Reads no further than the first text, because a list can be long.
export function firstText(value: unknown): string | undefined {
  for (const item of listOf(value)) {
    const text = textOf(item);
    if (text) return text;
  }
  return undefined;
}

// 'a, b' or ['a', 'b']
export function termsOf(value: unknown): string[] {
  const texts = textsOf(value);
  return typeof value === 'string'
    ? texts
        .flatMap((text) => text.split(','))
        .map((term) => term.trim())
        .filter(Boolean)
        .slice(0, MAX_ARRAY_LENGTH)
    : texts;
}

export function numberOf(value: unknown): number | undefined {
  const text = firstText(value);
  const number = Number(text);
  return text !== undefined && Number.isFinite(number) ? number : undefined;
}

// The first URL of a string, an object with one of `keys`, or a list of these. It
// can be relative.
export function firstUrl(
  value: unknown,
  keys: readonly string[],
): string | undefined {
  for (const item of listOf(value)) {
    const candidates = isObject(item)
      ? keys.flatMap((key) => listOf(item[key]))
      : [item];
    for (const url of candidates) {
      if (typeof url === 'string' && url.length <= MAX_URL_LENGTH) {
        const decoded = decodeHTMLAttribute(url).trim();
        if (decoded) return decoded;
      }
    }
  }
  return undefined;
}

// Some plugins write zero years and months: P0Y0M0DT0H35M0.000S
const durationRe =
  /^P(?:0+Y)?(?:0+M)?(?:(\d{1,6})W)?(?:(\d{1,6}(?:[.,]\d+)?)D)?(?:T(?:(\d{1,6}(?:[.,]\d+)?)H)?(?:(\d{1,6}(?:[.,]\d+)?)M)?(?:(\d{1,6}(?:[.,]\d+)?)S)?)?$/i;

export interface Duration {
  text: string; // 'PT1H20M'
  minutes: number; // 80
}

// An ISO 8601 duration. Zero means that the site does not know it.
export function durationOf(value: unknown): Duration | undefined {
  const text = firstText(value);
  const match = text?.match(durationRe);
  if (!text || !match) return undefined;

  const [weeks, days, hours, minutes, seconds] = match
    .slice(1)
    .map((part: string | undefined) => Number((part ?? '0').replace(',', '.')));
  const total = Math.round(
    ((weeks * 7 + days) * 24 + hours) * 60 + minutes + seconds / 60,
  );
  return total ? { text, minutes: total } : undefined;
}
