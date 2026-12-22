// Dependencies that ship no types. Each declaration covers only what src/ uses.

declare module 'async' {
  export function forEach<T>(
    items: readonly T[],
    iterator: (item: T, done: (err?: unknown) => void) => void,
    callback?: (err?: unknown) => void,
  ): void;
}

declare module 'change-case' {
  export function titleCase(str: string): string;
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

declare module 'natural' {
  export class BayesClassifier {
    addDocument(text: string, label: string): void;
    train(): void;
    getClassifications(text: string): { label: string; value: number }[];
  }

  export const PorterStemmer: {
    tokenizeAndStem(text: string): string[];
  };

  export class RegexpTokenizer {
    constructor(options: { pattern: RegExp });
    tokenize(text: string): string[];
  }
}

declare module 'plist' {
  export function stringify(value: unknown): string;
}

declare module 'pluralize' {
  export function plural(word: string): string;
  export function addUncountableRule(word: string): void;
}
