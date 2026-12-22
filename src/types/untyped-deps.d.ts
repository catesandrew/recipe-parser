// Dependencies that ship no types. Each declaration covers only what src/ uses.

declare module 'async' {
  export function forEach<T>(
    items: readonly T[],
    iterator: (item: T, done: (err?: unknown) => void) => void,
    callback?: (err?: unknown) => void,
  ): void;
}

// Version 0.6 also adds a getter per style to String.prototype.
declare module 'colors' {
  type Style =
    | 'bold'
    | 'underline'
    | 'italic'
    | 'inverse'
    | 'grey'
    | 'black'
    | 'yellow'
    | 'red'
    | 'green'
    | 'blue'
    | 'white'
    | 'cyan'
    | 'magenta';
  const colors: Record<Style, (str: string) => string>;
  export = colors;
}

declare module 'plist' {
  export function stringify(value: unknown): string;
}

declare module 'pluralize' {
  export function plural(word: string): string;
}
