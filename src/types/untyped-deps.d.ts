// Dependencies that ship no types. Each declaration covers only what src/ uses.

declare module 'change-case' {
  const changeCase: { titleCase(str: string): string };
  export default changeCase;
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
