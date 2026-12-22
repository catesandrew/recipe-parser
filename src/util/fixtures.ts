import fs from 'node:fs';
import { createRequire } from 'node:module';

// saveIngredients and saveJustIngredients append scraped ingredients to the
// regression fixture of a site under test/data/, which only a checkout has. They
// rewrite that file in place, so they only run when the CLI user opts in with
// `--save`, or answers yes to a prompt under `--ingredients`. Tests must never
// call them against test/data/. The classifier corpus in src/data/ is never written.

const load = createRequire(__filename);

// Whether the fixture exists. Throws if it does, but cannot be updated.
export function checkFixture(fileName: string): boolean {
  if (!fs.existsSync(fileName)) return false;
  try {
    fs.accessSync(fileName, fs.constants.R_OK | fs.constants.W_OK);
  } catch (cause) {
    throw new Error(`cannot save ingredients: ${fileName} is not writable`, {
      cause,
    });
  }
  if (!Array.isArray(load(fileName))) {
    throw new Error(`cannot save ingredients: ${fileName} has no list`);
  }
  return true;
}

function serialize(data: unknown[]): string {
  return 'module.exports = ' + JSON.stringify(data, null, 2) + ';';
}

export function saveIngredients(
  items: readonly { saveIngredients?: unknown[] }[] | null | undefined,
  fileName: string,
): void {
  // The module cache keeps this array, so later calls add to it.
  const data = load(fileName) as unknown[];
  for (const item of items || []) {
    data.push(...(item.saveIngredients || []));
    fs.writeFileSync(fileName, serialize(data));
  }
}

export function saveJustIngredients(
  ingredients: readonly unknown[],
  fileName: string,
  callback: (err: Error | null) => void,
): void {
  const data = load(fileName) as unknown[];
  data.push(...ingredients);
  fs.writeFile(fileName, serialize(data), callback);
}
