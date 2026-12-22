import log from '../log';
import type { IngredientNode } from '../model/recipe';
import { MAX_REPORT_LENGTH } from './limits';
import type { ScrapedRecipe } from './mapping';
import { prettify } from './page';

function shorten(text: string): string {
  return text.length > MAX_REPORT_LENGTH
    ? text.slice(0, MAX_REPORT_LENGTH) + '…'
    : text;
}

function reportIngredients(node: IngredientNode): void {
  if (Array.isArray(node)) {
    node.forEach(reportIngredients);
  } else if (node.isDivider) {
    log.oklns(shorten(node.description));
    reportIngredients(node.ingredients);
  } else {
    const { quantity, measurement, description, direction, alt } = node;
    let line = [quantity, measurement, description].filter(Boolean).join(' ');
    if (direction) line += ', ' + direction;
    if (alt) line += ` (${alt})`;
    if (line) log.ok(prettify(shorten(line)));
  }
}

function reportSection(
  name: string,
  lines: readonly (string | undefined)[],
): void {
  log.writelns(name);
  lines.forEach((line, i) => {
    if (!line) return;
    const text = shorten(line);
    log.oklns(lines.length > 1 ? `${i + 1} - ${text}` : text);
  });
}

// Write what was scraped to the log.
export function reportRecipe(recipe: ScrapedRecipe): void {
  const procedures = (recipe.procedures || []).map(({ header, text }) =>
    header ? `${header} # ${text}` : text,
  );
  const notes = (recipe.notes || []).map(({ text }) => text);

  reportSection('Title', [recipe.title]);
  reportSection('Date Published', [recipe.datePublished]);
  reportSection('Servings', [recipe.servings]);
  reportSection('Image', [recipe.image?.src]);
  reportSection('Summary', recipe.summaries || []);
  log.writelns('Ingredients');
  reportIngredients(recipe.ingredients);
  reportSection('Procedures', procedures);
  reportSection('Notes', notes);
  reportSection('Total Time', [recipe.totalTime]);
  reportSection('Course', [recipe.course?.name]);
  reportSection('Tags', [recipe.tags?.join(', ')]);
}
