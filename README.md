# recipe-parser

Parses the ingredient lines of cooking websites into structured data, and exports
recipes to MacGourmet Deluxe.

`1 (14-ounce) can diced tomatoes, drained` becomes:

```json
{
  "quantity": "1 (14-ounce)",
  "measurement": "can",
  "description": "diced tomatoes",
  "direction": "drained"
}
```

## Install

The package is not on npm yet. It needs Node.js 24 or later.

```sh
git clone https://github.com/catesandrew/recipe-parser
cd recipe-parser
npm ci # also builds dist/
```

The package has an ES module build, a CommonJS build and type declarations.

> **Publishing is on hold.** `plist` is a git dependency on a
> [fork](https://github.com/catesandrew/node-plist), because no `plist` release on
> npm writes the same MacGourmet file: the fork writes `IMAGE` as `<data>`. If this
> package were published now, every install would need git access to GitHub. Before
> publishing, put the fork on npm, or change the exported file on purpose.

## Parse ingredients

```ts
import { parseIngredient } from 'recipe-parser';

console.log(parseIngredient('se', '2 limes, cut into wedges'));
// { quantity: '2', description: 'limes', direction: 'cut into wedges' }
```

In CommonJS, use `const { parseIngredient } = require('recipe-parser')`.

The first argument is the site whose rules to use:

| Id                | Site                                                       |
| ----------------- | ---------------------------------------------------------- |
| `se`              | Serious Eats                                               |
| `ci`, `atk`, `cc` | Cook's Illustrated, America's Test Kitchen, Cook's Country |
| `fn`              | Food Network. `parseIngredient` currently always throws.   |

`parseIngredient` returns one of:

- an ingredient. Fields that would be empty are left out.
- a list of ingredients, for a line such as `salt and pepper`.
- a group with `isDivider: true` and the description `Or`, for a line such as
  `butter or margarine`.

```ts
import { type Ingredient, parseIngredient } from 'recipe-parser';

function ingredientsOf(line: string): Ingredient[] {
  const parsed = parseIngredient('ci', line);
  if (Array.isArray(parsed)) return parsed;
  return parsed.isDivider ? parsed.ingredients : [parsed];
}

console.log(ingredientsOf('salt and pepper'));
// [ { description: 'kosher salt' }, { description: 'pepper' } ]
```

Some lines make the parser throw a `TypeError`, and some parse wrongly.
[CHANGELOG.md](https://github.com/catesandrew/recipe-parser/blob/master/CHANGELOG.md)
lists the known issues.

## Other exports

- `getParser(site)` creates the parser of a site. Use it to parse many lines.
- `getExporter('mgd')` creates the MacGourmet Deluxe exporter.
- `getScraper(site)` returns the scraper of a site. It is
  [experimental](#scrapers-are-experimental).
- `version` is the version of this package.
- `UnknownIdError` is thrown for an id that does not exist. It has the fields `kind`
  and `id`.

The types of recipes and ingredients are exported too.

```ts
import { getExporter, getParser, type Recipe } from 'recipe-parser';

const parser = getParser('se');
const recipe: Recipe = {
  title: 'Limeade',
  ingredients: ['2 limes, juiced', '1 cup sugar'].map((line) =>
    parser.parseIngredient(line),
  ),
  parsedUrl: new URL('https://example.com/limeade'),
};

const exported = getExporter('mgd').exportRecipe(recipe, 'My recipes');
console.log(exported.NAME, exported.URL);
// Limeade https://example.com/limeade
```

`exportRecipe` returns an object with the keys of a MacGourmet file. Only the command
line writes the file itself.

## Command line

```sh
scrub-recipe --url <url> --parser se
```

This scrapes the page and writes `~/Desktop/recipe.mgourmet4`, replacing a file that
is already there. `--help` lists every option. In a checkout, run `bin/scrub-recipe`.

`--save`, and answering yes under `--ingredients`, add the scraped ingredients to the
regression data in `test/data/`. They fail outside a checkout, because the package
does not contain that data.

## Scrapers are experimental

The scrapers select the HTML that these sites used in 2014. Sites change, so expect
missing fields or empty recipes, and use them at your own risk. The tests run on
hand-made pages in `test/fixtures/` and never contact a site.

```ts
import { getParser, getScraper } from 'recipe-parser';

const page = '<div class="hrecipe"><h1 class="fn">Skillet Chili</h1></div>';

const [recipe] = await getScraper('se').scrape(
  'https://example.com/recipe',
  getParser('se'),
  // Optional. The default is the global fetch.
  { fetch: async () => new Response(page) },
);
console.log(recipe.title);
// Skillet Chili
```

## Development

```sh
npm test # builds first
npm run typecheck
npm run lint
npm run format:check
npm run smoke:pack # packs, installs and uses the package
```

`test/golden/README.md` describes the golden files and the known bugs they freeze.

## License

[MIT](LICENSE)
