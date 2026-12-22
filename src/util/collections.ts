// Native versions of the few underscore 1.5 helpers this package relies on. They
// keep the underscore behavior that callers depend on: a missing list is empty,
// and lists can be arrays, array-likes or plain objects.
//
// util.ts exposes this module as `util._` for the modules that are still
// JavaScript, and for the tests. Typed code uses native methods where it can.

type List<T> = ArrayLike<T> | Readonly<Record<string, T>> | null | undefined;
type Visitor<T, R> = (value: T, key: number & string, list: List<T>) => R;

function isArrayLike<T>(list: NonNullable<List<T>>): list is ArrayLike<T> {
  return typeof list.length === 'number';
}

export function each<T>(
  list: List<T>,
  visit: Visitor<T, unknown>,
  context?: unknown,
): void {
  if (list === null || list === undefined) return;

  if (isArrayLike(list)) {
    // The length is read once, so items added by `visit` are not visited.
    for (let i = 0, length = list.length; i < length; i++) {
      visit.call(context, list[i], i as number & string, list);
    }
  } else {
    for (const key of Object.keys(list)) {
      visit.call(context, list[key], key as number & string, list);
    }
  }
}

export function map<T, R>(
  list: List<T>,
  visit: Visitor<T, R>,
  context?: unknown,
): R[] {
  const result: R[] = [];
  each(list, (value, key) => {
    result.push(visit.call(context, value, key, list));
  });
  return result;
}

export function filter<T>(
  list: List<T>,
  test: Visitor<T, unknown>,
  context?: unknown,
): T[] {
  const result: T[] = [];
  each(list, (value, key) => {
    if (test.call(context, value, key, list)) result.push(value);
  });
  return result;
}

export function find<T>(
  list: List<T>,
  test: Visitor<T, unknown>,
  context?: unknown,
): T | undefined {
  return filter(list, test, context)[0];
}

export function reduce<T, R>(
  list: List<T>,
  visit: (memo: R, value: T, key: number & string, list: List<T>) => R,
  memo: R,
): R {
  each(list, (value, key) => {
    memo = visit(memo, value, key, list);
  });
  return memo;
}

export function pluck<T, K extends keyof T>(list: List<T>, key: K): T[K][] {
  return map(list, (value) => value[key]);
}

// Stable. Compares with < and >, and puts undefined last.
export function sortBy<T>(
  list: List<T>,
  criterion: (value: T) => number | string,
): T[] {
  return map(list, (value) => ({ value, rank: criterion(value) }))
    .sort((a, b) => {
      if (a.rank === b.rank) return 0;
      if (a.rank > b.rank || a.rank === undefined) return 1;
      if (a.rank < b.rank || b.rank === undefined) return -1;
      return 0;
    })
    .map(({ value }) => value);
}

type Falsy = false | null | undefined | 0 | '';

export function compact<T>(list: List<T>): Exclude<T, Falsy>[] {
  return filter(list, Boolean) as Exclude<T, Falsy>[];
}

export function first<T>(array: ArrayLike<T> | null | undefined): T | undefined;
export function first<T>(
  array: ArrayLike<T> | null | undefined,
  count: number,
): T[] | undefined;
export function first<T>(
  array: ArrayLike<T> | null | undefined,
  count?: number,
): T | T[] | undefined {
  if (array === null || array === undefined) return undefined;
  return count === undefined
    ? array[0]
    : Array.prototype.slice.call(array, 0, count);
}

export function indexOf<T>(
  array: ArrayLike<T> | null | undefined,
  item: T,
): number {
  return array ? Array.prototype.indexOf.call(array, item) : -1;
}

export function union<T>(...arrays: (readonly T[])[]): T[] {
  return [...new Set(arrays.flat() as T[])];
}

export function difference<T>(
  array: readonly T[],
  ...others: (readonly T[])[]
): T[] {
  const excluded = new Set(others.flat() as T[]);
  return array.filter((item) => !excluded.has(item));
}

// Join the items at each index. Short lists are padded with undefined.
export function zip<T extends unknown[]>(
  ...lists: { [K in keyof T]: ArrayLike<T[K]> }
): T[] {
  const arrays = lists as ArrayLike<unknown>[];
  const length = Math.max(0, ...arrays.map((list) => list.length));
  return Array.from(
    { length },
    (_item, i) => arrays.map((list) => list[i]) as T,
  );
}

export function trim(str: unknown): string {
  return str === null || str === undefined ? '' : String(str).trim();
}

export function isEmpty(value: unknown): boolean {
  if (value === null || value === undefined) return true;
  if (Array.isArray(value) || typeof value === 'string') {
    return value.length === 0;
  }
  return Object.keys(value).length === 0;
}

export function isArray(value: unknown): value is unknown[] {
  return Array.isArray(value);
}

export function isFunction(value: unknown): boolean {
  return typeof value === 'function';
}

export function isNumber(value: unknown): value is number {
  return typeof value === 'number';
}

export function keys(value: object): string[] {
  return Object.keys(value);
}

export function values<T>(value: Readonly<Record<string, T>>): T[] {
  return Object.values(value);
}

export function has(value: object, key: string): boolean {
  return Object.hasOwn(value, key);
}

export function toArray<T>(list: ArrayLike<T>): T[] {
  return Array.from(list);
}

// Shallow.
export function clone<T>(value: T): T {
  if (typeof value !== 'object' || value === null) return value;
  return (Array.isArray(value) ? value.slice() : { ...value }) as T;
}

export function defaults<T extends object, D extends object>(
  value: T,
  fallback: D,
): T & D {
  for (const [key, item] of Object.entries(fallback)) {
    const target = value as Record<string, unknown>;
    if (target[key] === undefined) target[key] = item;
  }
  return value as T & D;
}

// Remove the items from index `from` to index `to` in place. Returns the new
// length.
export function remove(array: unknown[], from: number, to?: number): number {
  const rest = array.slice((to || from) + 1 || array.length);
  array.length = from < 0 ? array.length + from : from;
  return array.push(...rest);
}

// Sort by a string property, or by the string an iterator returns, descending.
export function descSortByStr<T>(
  list: List<T>,
  by: keyof T | ((this: unknown, item: T) => string),
  context?: unknown,
): T[] {
  // Negating a string gives NaN, so negate the code of each character instead.
  // http://stackoverflow.com/questions/5013819/reverse-sort-order-with-backbone-js
  return sortBy(list, (item) => {
    const str =
      typeof by === 'function' ? by.call(context, item) : String(item[by]);
    return str
      .toLowerCase()
      .split('')
      .map((letter) => String.fromCharCode(-letter.charCodeAt(0)))
      .join(',');
  });
}
