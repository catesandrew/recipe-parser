import pluralize from 'pluralize';

export function plural(word: string): string {
  return pluralize.plural(word);
}

// pluralize 0.0.6 keeps one global rule set, so this changes `plural` for every
// user of the package. Nothing else in src/ may change its rules.
export function addUncountables(words: readonly string[]): void {
  for (const word of words) {
    pluralize.addUncountableRule(word);
  }
}
