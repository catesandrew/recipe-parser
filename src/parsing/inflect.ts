import pluralize from 'pluralize';

export function plural(word: string): string {
  return pluralize.plural(word);
}
