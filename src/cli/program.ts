import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { Command } from 'commander';
import {
  getExporter,
  getParser,
  getScraper,
  type SiteId,
  version,
} from '../index';
import log from '../log';
import type { IngredientNode } from '../model/recipe';
import { substituteFraction } from '../parsing/fractions';
import { substituteDegree } from '../parsing/units';
import { siteHosts } from '../sites/hosts';
import type { ScrapedRecipe } from '../sites/mapping';
import type { Fetch } from '../util/fetch';
import {
  checkFixture,
  saveIngredients,
  saveJustIngredients,
} from '../util/fixtures';
import { collateAllImages, downloadAllImages } from '../util/images';
import { savePlistToFile } from '../util/plist';
import { repeat } from '../util/text';
import { type Confirm, createConfirm } from './confirm';

interface Options {
  url?: string;
  parser: string;
  exporter: string;
  output?: string;
  force?: boolean;
  save?: boolean;
  ingredients?: boolean;
  loop?: boolean;
  parsers?: boolean;
  exporters?: boolean;
}

// What the CLI does to the outside world. Tests replace all of it.
export interface Effects {
  fetch: Fetch;
  createConfirm: () => Confirm;
  savePlist: typeof savePlistToFile;
  checkFixture: typeof checkFixture;
  saveIngredients: typeof saveIngredients;
  saveJustIngredients: typeof saveJustIngredients;
  openInBrowser: (url: string) => void;
}

const defaultEffects: Effects = {
  fetch: globalThis.fetch,
  createConfirm,
  savePlist: savePlistToFile,
  checkFixture,
  saveIngredients,
  saveJustIngredients,
  openInBrowser(url) {
    spawn('python', ['-mwebbrowser', url]).on('error', (err) => log.error(err));
  },
};

const parsers: Readonly<Record<SiteId, { name: string; site: string }>> = {
  se: { name: 'Serious Eats', site: siteHosts.se },
  fn: { name: 'Food Network', site: siteHosts.fn },
  ci: { name: 'Cooks Illustrated', site: siteHosts.ci },
  atk: { name: "America's Test Kitchen", site: siteHosts.atk },
  cc: { name: "Cook's Country", site: siteHosts.cc },
  generic: { name: 'Generic', site: 'any site with a schema.org Recipe' },
};

const exporters = { mgd: 'MacGourmet Deluxe' };

// The regression fixture that --save and --ingredients add to. Only a checkout
// has these files.
const dataFiles: Readonly<Record<SiteId, string>> = {
  se: 'serious-eats.js',
  fn: 'food-network.js',
  ci: 'cooks-illustrated.js',
  atk: 'cooks-illustrated.js',
  cc: 'cooks-illustrated.js',
  generic: 'generic.js',
};

function hasKey<T extends object>(obj: T, key: PropertyKey): key is keyof T {
  return Object.hasOwn(obj, key);
}

function createProgram(): Command {
  return new Command('scrub-recipe')
    .version(version)
    .description('Scrub a recipe.')
    .option('-u, --url <url>', 'url of recipe to scrub from.')
    .option('-P, --parser <name>', 'specify the parser to use', 'se')
    .option('-E, --exporter <name>', 'specify the exporter to use', 'mgd')
    .option(
      '--output <path>',
      'file to write (default: ~/Desktop/recipe.mgourmet4)',
    )
    .option('--force', 'replace the output file if it exists')
    .option('-s, --save', 'save scrubbed ingredients? (used for regression)')
    .option('-i, --ingredients', 'just parse the ingredients interactively.')
    .option('-v, --verbose', 'verbose messages')
    .option('-d, --debug-log', 'output extra debug logging')
    .option('--loop', 'loop through a list of urls (experimental)')
    .option('--debug-brk', "enable node's debugger breaking on the first line")
    .option('--parsers', 'display available parsers')
    .option('--exporters', 'display available exporters');
}

function printChoices(choices: [id: string, name: string][]): void {
  const lines = choices.map(([id, name]) => `    ${id} - ${name}`);
  console.log(['', ...lines, ''].join('\n'));
}

function reportIngredient(node: IngredientNode): void {
  if (Array.isArray(node)) {
    node.forEach(reportIngredient);
    return;
  }
  if (node.isDivider) {
    log.writelns(node.description);
    reportIngredient(node.ingredients);
    return;
  }

  const withAlt = (text = '', alt?: string) =>
    substituteDegree(substituteFraction(alt ? `${text} (${alt})` : text));
  const rows = [
    ['quantity', withAlt(node.quantity, node.altMeasurement) || '[empty]'],
    ['measurement', node.measurement || '[empty]'],
    ['description', node.description || '[empty]'],
    ['direction', withAlt(node.direction, node.alt)],
  ];
  rows.forEach((row) => log.writetableln([14, 66], row));
}

// Run the CLI. `args` are the arguments after the script name.
export async function run(
  args: readonly string[],
  overrides: Partial<Effects> = {},
): Promise<void> {
  const effects = { ...defaultEffects, ...overrides };
  const program = createProgram().parse(args, { from: 'user' });
  const options = program.opts<Options>();

  if (options.parsers) {
    printChoices(Object.entries(parsers).map(([id, { site }]) => [id, site]));
    return;
  }
  if (options.exporters) {
    printChoices(Object.entries(exporters));
    return;
  }
  if (!options.loop && !options.url) {
    log.writelns(program.description());
    log.writelns('version: ' + program.version());
    log.writelns(program.helpInformation());
    return;
  }

  const { parser: site, exporter: exporterId } = options;
  if (!hasKey(parsers, site)) {
    return program.error(`error: unknown parser '${site}'`);
  }
  if (!hasKey(exporters, exporterId)) {
    return program.error(`error: unknown exporter '${exporterId}'`);
  }
  const parser = getParser(site);
  const scraper = getScraper(site);
  const exporter = getExporter(exporterId);
  const dataFile = resolve(__dirname, '../../test/data', dataFiles[site]);
  // Throws before anything is fetched if the fixture cannot be updated. If there is
  // no fixture, the recipe is still exported.
  const canSave = options.save && effects.checkFixture(dataFile);
  // Only a file that this run wrote is replaced without --force.
  let overwrite = options.force ?? false;
  let confirm: Confirm | undefined;
  const ask = (question: string, defaultAnswer: boolean) =>
    (confirm ??= effects.createConfirm())(question, defaultAnswer);

  // Show each parsed ingredient, and ask whether to add it to the data file.
  const checkIngredients = async (recipe: ScrapedRecipe) => {
    log.subhead(repeat(80, '-'));
    log.writetableln([40, 40], ['qty', 'measurement']);
    log.writetableln([40, 40], ['description', 'direction']);

    for (const saved of recipe.saveIngredients) {
      for (const [line, parsed] of Object.entries(saved)) {
        log.header(line);
        reportIngredient(parsed);

        if (await ask('Save this ingredient?', false)) {
          const isGroup = !Array.isArray(parsed) && parsed.isDivider;
          effects.saveJustIngredients(
            [{ [line]: isGroup ? [parsed] : parsed }],
            dataFile,
          );
        }
      }
    }
  };

  const savePlist = async (recipe: unknown) => {
    try {
      await effects.savePlist(recipe, options.output, overwrite);
    } catch (err) {
      const { code, path } = err as NodeJS.ErrnoException;
      if (code !== 'EEXIST') throw err;
      throw new Error(`${path} already exists. Use --force to replace it.`, {
        cause: err,
      });
    }
    overwrite = true;
  };

  const scrapeAndExport = async (url: string) => {
    const recipes = await scraper.scrape(url, parser, effects);
    if (!recipes.length) throw new Error(`${url} has no schema.org Recipe`);
    // The name of an unknown site is its host.
    const source =
      site === 'generic' ? new URL(url).hostname : parsers[site].name;
    await downloadAllImages(collateAllImages(recipes), effects);

    for (const recipe of recipes) {
      await savePlist(exporter.exportRecipe(recipe, source));
      log.ok('Recipe Title:' + recipe.title);
      if (options.ingredients) await checkIngredients(recipe);
    }
    if (canSave) {
      effects.saveIngredients(recipes, dataFile);
    } else if (options.save) {
      log.warn(`Ingredients not saved: ${dataFile} does not exist.`);
    }
    return recipes;
  };

  try {
    if (!options.loop) {
      await scrapeAndExport(options.url as string);
      return;
    }

    // A fixed list of pages on a development server.
    for (let number = 112; number < 121; number++) {
      const url = `http://mako.dev/cooksillustrated/recipes/recipe-${number}.html`;
      try {
        for (const { title } of await scrapeAndExport(url)) {
          const query = encodeURIComponent(String(title));
          effects.openInBrowser(
            `http://images.google.com/search?tbm=isch&q=${query}`,
          );
          effects.openInBrowser(url);
        }
      } catch (err) {
        log.error(err);
        continue;
      }
      if (!(await ask('Continue?', true))) return;
    }
  } finally {
    confirm?.close();
  }
}

export function main(): void {
  log.muted = false;
  run(process.argv.slice(2)).catch((err: unknown) => {
    log.error(err);
    process.exitCode = 1;
  });
}

if (require.main === module) {
  main();
}
