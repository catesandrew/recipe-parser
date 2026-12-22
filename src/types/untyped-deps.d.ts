// Dependencies that ship no types. Each declaration covers only what src/ uses.

declare module 'async' {
  export function forEach<T>(
    items: readonly T[],
    iterator: (item: T, done: (err?: unknown) => void) => void,
    callback?: (err?: unknown) => void,
  ): void;
}

declare module 'plist' {
  export function stringify(value: unknown): string;
}

declare module 'pluralize' {
  export function plural(word: string): string;
}
