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

parseIngredient('se', '2 limes, cut into wedges');
// { quantity: '2', description: 'limes', direction: 'cut into wedges' }
```

The first argument is the site whose rules to use. An id that is not in this table
throws an `UnknownIdError`.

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

## Command line

```sh
bin/scrub-recipe --url <url> --parser se
```

This scrapes the page and writes `~/Desktop/recipe.mgourmet4`, replacing a file that
is already there. `--help` lists every option.

`--save`, and answering yes under `--ingredients`, add the scraped ingredients to the
regression data in `test/data/`.

## Scrapers are experimental

The scrapers select the HTML that these sites used in 2014. Sites change, so expect
missing fields or empty recipes, and use them at your own risk. The tests run on
hand-made pages in `test/fixtures/` and never contact a site.

## Development

```sh
npm test # builds first
npm run typecheck
npm run lint
npm run format:check
```

`test/golden/README.md` describes the golden files and the known bugs they freeze.
