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

```sh
npm install recipe-parser
```

The package needs Node.js 24 or later. It has an ES module build, a CommonJS build and
type declarations.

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
| `fn`              | Food Network                                               |
| `generic`         | Any other site. `parseIngredient` never throws.            |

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

Some lines parse wrongly.
[CHANGELOG.md](https://github.com/catesandrew/recipe-parser/blob/master/CHANGELOG.md)
lists the known issues.

## Normalize amounts

The parsers return amounts as text. `normalizeIngredient` adds the field `normalized`,
with numbers and a canonical unit.

```ts
import {
  convertQuantity,
  normalizeIngredient,
  normalizeQuantity,
  parseIngredient,
} from 'recipe-parser';

const parsed = parseIngredient('se', '2 (14 oz) cans tomatoes');
// The line can also be a list or a group.
if (!Array.isArray(parsed) && !parsed.isDivider) {
  console.log(normalizeIngredient(parsed).normalized);
}
// { amount: 2, unit: 'can', kind: 'count', note: '14 oz', text: '2 (14 oz) cans' }

console.log(normalizeQuantity('1½ to 2 cups').amount);
// { min: 1.5, max: 2 }

console.log(convertQuantity(8, 'tablespoons', 'cup'));
// 0.5
console.log(convertQuantity(1, 'cup', 'g'));
// undefined
console.log(convertQuantity(1, 'cup', 'g', 'butter'));
// 227
```

- `normalizeIngredient` takes everything that `parseIngredient` returns, also a list or
  a group.
- The parsers split `1 and a half cups milk` into two ingredients. They are joined to one, with
  the quantity `1 and a half`. So are the parts of `1 cup and 2 tablespoons milk`, with the
  quantity `1` and the description `and 2 tablespoons milk`. These are the only changes to
  other fields. Parts that do not add up, as in `1 stick and 2 tablespoons butter`, are
  `uncertain`.
- What is not understood has no `amount` or no `unit`. The text is then in `note`. If it
  has a number, such as `1 cup minus 1 tbsp`, then `uncertain` is `true`.
- Compound amounts add up: `1 lb 4 oz` is 1.25 lb. The second part must be of the same
  system and smaller than one unit of the first.
- A second amount of the same food after its name, as in `1 cup milk plus 2 tablespoons`,
  makes the amount `uncertain`. `plus more for serving` does not. Neither does another food:
  the amount of `2 eggs plus 1 yolk` is 2, and the yolk stays in the description.
- `2 x 400g tins` is 2 tins, and `2 x 400g` is 2 of `each`. The `note` is `400g`.
- Numbers in words count up to `ninety-nine`, with `half`, `third` and `quarter`: `two thirds
cup` and `one and a half cups`. Without a unit they count only a plural, such as `two
limes`. `five spice powder` and `twenty five-ounce steaks` are `uncertain`.
- These words can stand before a unit, and become the `note`: `heaping`, `heaped`,
  `rounded`, `level`, `scant`, `generous`, `good`, `healthy`, `hefty`, `full`, `extra-large`,
  `large`, `medium`, `small`, `big`, `tiny`, `packed` (also `lightly`,
  `loosely`, `firmly` or `tightly packed`) and `US`. They need no number: `large pinch thyme`
  has the unit `pinch`, the note `large` and no `amount`. `a large pinch` is 1. Any other word before a measure or
  a package, as in `1 metric cup milk`, makes the amount `uncertain`.
- The letters `T`, `t` and `c` are units only before the name of a food.
- The parsers read two adjacent numbers as a range: `2 12 oz steaks` becomes `2 to 12 oz`.
  A range of a volume or a mass is therefore `uncertain` when its end is 4 times its start or
  more, and any other range from 10 times. The `note` is then `wide range: 2 to 12 oz`. It is
  also `uncertain` when a package or another counted unit follows, as in `2 6 oz fillets` and
  `2 5 oz cans tuna`.
- A smaller range before any other word is a known limit: `4 6 oz steaks` is read as 4 to 6
  oz, and `2 3 lb chickens` as 2 to 3 lb. The parsers return the same for `4-6 oz steaks`, so
  the two cannot be told apart. Write `4 (6 oz) steaks`.
- Cups, spoons and ounces are US units. `oz` is always a mass, so `8 ounces milk` is
  read as a mass too, although the cook may mean fluid ounces.
- Volume converts to mass only for about 15 pantry items, such as butter, sugar and
  all-purpose flour. Those results are approximate.

## Make a shopping list

`buildShoppingList` merges the ingredients of some recipes and sorts them by aisle.

```ts
import { buildShoppingList, getParser } from 'recipe-parser';

const parser = getParser('ci');
const bread = ['1 cup flour', '1 teaspoon kosher salt'];
const roux = ['8 tablespoons flour', '2 onions'];
const list = buildShoppingList([
  {
    id: 'bread',
    ingredients: bread.map((line) => parser.parseIngredient(line)),
  },
  { id: 'roux', ingredients: roux.map((line) => parser.parseIngredient(line)) },
]);

for (const { aisle, items } of list.aisles) {
  for (const { name, amounts, sources, pantry } of items) {
    console.log(aisle, name, amounts, sources, pantry);
  }
}
// Produce onions [ { amount: 2, unit: 'each' } ] [ 'roux' ] false
// Pantry and Baking flour [ { amount: 1.5, unit: 'cup' } ] [ 'bread', 'roux' ] false
// Spices kosher salt [ { amount: 1, unit: 'tsp' } ] [ 'bread' ] true
```

- A recipe is `{ id, ingredients }`, what a scraper returns, or only a list of
  ingredients. Without an `id`, the title or the position in the list is the id. The second
  recipe is then `recipe 2`, or `recipe 2 (2)` if another recipe has that id.
- Ingredients are the same when their names differ only in case, plural, accents, or
  words at the start such as `fresh`, `large` or `chopped`. `flour` and
  `all-purpose flour` are two items. So are `pasta` and `fresh pasta`, `penne` and
  `fresh penne`, or `pineapple` and `crushed pineapple`: a table lists the products whose name starts with such a word.
- A remark that names a variant goes in front of the name: `milk (skim)` is `skim milk`,
  and not the same as `milk (whole)`. A list of about 40 words, such as `whole`,
  `unsalted`, `low-sodium` and `frozen`, decides that. A percentage is a part of
  the name too: `2% milk` is not 2 of something. Any other remark, such as `cut into
wedges`, is in `notes`.
- Amounts are added up in the unit of the first recipe, in the order of the ids. Units
  that do not convert, and cans of different sizes, get an amount each. A 1-pound can and a
  16-ounce can have the same size.
- An amount in `normalized` that is not a finite number is not added up. The list shares no
  objects with the recipes, and does not change them.
- Compound amounts count in full: `1 lb 4 oz beef` is 1.25 lb. An amount that is not
  clear, such as `1 cup minus 1 tbsp`, is never added up. Its text is in `notes`.
- The parsers return a list for `2 lb beef and pork`, in which the `2` of the pork has lost its
  unit, so it is only a note. Keep that list as one entry of `ingredients`. If you flatten it
  into the other lines, that `2` can look like a count: `2 lb onions and carrots` is then 2
  carrots. A recipe of only such a list is read as one line.
- `notes` also holds what else `amounts` does not say, such as `to taste` or the heading
  of a section. `butter or margarine` lists both, with the notes `or margarine` and
  `or butter`. Of more than 21 alternatives, a note names 20 and counts the rest.
- The aisles are, in this order: Produce, Bakery, Meat, Seafood, Dairy, Frozen, Pantry
  and Baking, Canned, Condiments, Spices, Beverages and Other. A table of keywords finds
  the aisle, from the words before `in` or `with`. The category classifier guesses the aisle of
  what is not in the table. Its first use takes about 0.3 seconds. An aisle is only a suggestion
  and may be wrong: `1 bunch coriander` is in Spices, for example.
- `pantry` marks what is usually at home. The default is water, cooking spray, pepper,
  black pepper, ground pepper, and plain, kosher, sea and table salt. The option `pantry`, a
  list of names, replaces the default. Pepper, salt, water and oil do not match when they are
  counted. An item is a staple only if all of its lines are.
- The amount decides the form of a line. Spoons, pinches, dashes, drops, splashes, drizzles and turns of
  the mill are one form, and so are `to taste`, `as needed` and `for serving` without an amount.
  What is counted, weighed or in cups is the other form. The two are never merged:
  `1 teaspoon coriander` and `1 bunch coriander` are two items, and so are `1 tablespoon parsley`
  and `1 bunch parsley`. A wrong merge is worse than a missing one. A size changes nothing:
  `large pinch coriander` is a pinch, and `large pinch` is in `notes`.
- The exceptions are the same product in both forms. They are the names that end in butter,
  cream, flour, honey, jam, juice, milk, oil, salt, sauce, sugar, syrup, vinegar, water and wine.
- A name without any amount, such as `coriander`, joins the form that the list has. If it has
  both, that is the counted one.
- Pepper is two things. In spoons, pinches and the like, or without an amount, as in
  `pepper to taste`, it is the spice. Counted, in another unit, in the plural, or with a word
  such as `chopped` or `large`, it is a vegetable: `2 peppers` and `1 cup chopped peppers` are
  in Produce, and are not merged with `1 teaspoon pepper`. `red pepper` in spoons is the
  ground spice.
- Other names with two meanings: `chili` or `chile` in spoons is ground, unless it is fresh or
  chopped, and `1 can chili` is the dish. Otherwise it is the vegetable. `1 stick cinnamon` is
  a cinnamon stick, and `mustard, dry` is `dry mustard`. `ginger` is always the root, also in
  `1 teaspoon ginger`, and only `ground ginger` is the spice.
- `to taste`, `as needed` and `for serving` after a name are notes: `salt to taste` is `salt`.
- `salt` and `kosher salt` are one item, because the parsers write `kosher salt` for `salt`.
  `sea salt` and `table salt` are items of their own.

## Find a recipe for what you have

`recommend` ranks recipes by how many of their ingredients you have, and says what is
missing.

```ts
import { getParser, recommend } from 'recipe-parser';

const parser = getParser('ci');
const crepes = ['1 cup flour', '2 eggs', '1 cup milk', '1/2 teaspoon salt'];
const guacamole = ['3 avocados', '2 scallions, sliced', 'cilantro, optional'];
const results = recommend(
  ['1 egg', 'flour', 'milk', 'green onions'],
  [
    {
      id: 'guacamole',
      ingredients: guacamole.map((line) => parser.parseIngredient(line)),
    },
    {
      id: 'crepes',
      ingredients: crepes.map((line) => parser.parseIngredient(line)),
    },
  ],
);

for (const { recipeId, coverage, have, missing } of results) {
  console.log(recipeId, coverage.toFixed(2), have);
  for (const { name, amounts } of missing)
    console.log('missing', name, amounts);
}
// crepes 0.83 [ 'flour', 'milk' ]
// missing eggs [ { amount: 1, unit: 'each' } ]
// guacamole 0.50 [ 'scallions' ]
// missing avocados [ { amount: 3, unit: 'each' } ]
```

- `coverage` goes from 0 to 1. Each ingredient has the weight 1, and one of which you
  have too little counts for the part that you have: 1 of 2 eggs is 0.5. `score` is the
  sum, and `coverage` is the sum divided by the number of ingredients.
- Pantry staples do not count. Neither do ingredients that are `optional` or only `for
garnish`, or under a heading that is just `Garnish`, `Topping` or `Optional`. A recipe of
  only those has the coverage 1. `1 cup parsley, plus more for garnish` does count, and so does
  all that is under `Soup and Garnish`.
- The highest coverage comes first, then the fewest missing ingredients, then the lowest
  id.
- Write what you have as a name, or as an amount in digits and a name. A name without an
  amount is always enough.
- Amounts are compared with a tolerance of one part in a billion, so 16 teaspoons are enough
  for 1/3 cup.
- If an amount does not convert to the unit of the recipe, or is not clear, the
  ingredient counts as there. `notes` then has a text such as
  `garlic: amount not compared`. If you also have an amount that does convert, only that one
  counts: `3 garlic cloves` and `1 head garlic` are 3 of `4 garlic cloves`, with the same note.
- Names match as in a shopping list, so `flour` is not `all-purpose flour`, and `2 bell peppers`
  or `2 peppers` are not `1 teaspoon pepper`. The two forms of a name do not match either:
  `1 bunch coriander` is not enough for `1 teaspoon coriander` or `large pinch coriander`, but `coriander` without an amount
  is enough for both. The Serious
  Eats parser writes `all-purpose flour` for `flour`. A table of about 45 synonyms adds
  pairs such as `scallion` and `green onion`.
- `juice of 1 lemon` needs 1 lemon, with the note `juice only`. `zest of 1 lemon` needs a lemon
  too, but its amount is not compared, because one lemon gives both. The shopping list keeps
  such a line as it is. In `juice and zest of 1 lemon`, the parsers give the `juice` no fruit,
  so it counts as an ingredient of its own. `lemon juice` does not match a lemon.
- Of `butter or margarine`, one is enough. What one ingredient of a recipe takes is not
  there for the others: `1 cup butter` is not enough for `1 cup butter` and `1 cup butter or
margarine`. Alternatives come last, in the order of the recipe, and take the first of what
  is there most.
- The options are `minCoverage`, `maxMissing`, `limit` and `pantry`, which replaces the
  default staples of the shopping list. An option that is `undefined` has its default.
- Only the first 300 ingredients of a recipe count. More than 100,000 recipes, or 10,000
  things that you have, throw a `RangeError`. The time grows with the number of ingredients:
  100,000 recipes of 10 ingredients take about 10 seconds, and up to twice that on a slow
  machine.

## Other exports

- `getParser(site)` creates the parser of a site. Use it to parse many lines.
- `getExporter('mgd')` creates the MacGourmet Deluxe exporter.
- `getScraper(site)` returns the scraper of a site. It is
  [experimental](#scrapers-are-experimental).
- `scraperForUrl(url)` returns the scraper for a page, and `siteForUrl(url)` the id of
  its site. For a site that is not in the table, that is [`generic`](#scrape-any-site).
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
scrub-recipe --url <url> --parser se --output chili.mgourmet4
```

This scrapes the page and writes `chili.mgourmet4`. Without `--output`, the file is
`~/Desktop/recipe.mgourmet4`. A file that already exists is replaced only with
`--force`. If the file cannot be written, the exit code is 1. `--help` lists every option. In a checkout, run `bin/scrub-recipe`.

`--parser generic` reads a page of any site that has a schema.org `Recipe`. If the page
has none, the exit code is 1.

`--save`, and answering yes under `--ingredients`, add the scraped ingredients to the
regression data in `test/data/`. The package does not contain that data, and there is
none for Food Network and `generic`. Without it, `--save` exports the recipe and prints a warning.

## Scrape any site

Many recipe sites describe their recipes with schema.org data. The `generic` scraper
reads the `Recipe` in the JSON-LD of a page, or else in its microdata.

```ts
import { getParser, scraperForUrl, siteForUrl } from 'recipe-parser';

const url = 'https://example.com/soup';
const page = `<script type="application/ld+json">{
  "@type": "Recipe",
  "name": "Tomato Soup",
  "totalTime": "PT1H20M",
  "recipeIngredient": ["2 tomatoes, diced", "1½ cups stock"],
  "recipeInstructions": [{ "@type": "HowToStep", "text": "Simmer." }]
}</script>`;

const [recipe] = await scraperForUrl(url).scrape(
  url,
  getParser(siteForUrl(url)),
  {
    fetch: async () => new Response(page), // Leave this out to fetch the page.
  },
);
console.log(recipe.title, recipe.totalTime, recipe.ingredients);
// Tomato Soup PT1H20M [
//   { quantity: '2', description: 'tomatoes', direction: 'diced' },
//   { quantity: '1 1/2', measurement: 'cups', description: 'stock' }
// ]
```

The list of recipes is empty if the page has none. If it has several, you get the first
of the most complete ones. `authors`, `cookTime`, `videoUrl`, `nutrition` and `rating`
are set too, if the page has them. Tips between the steps (`HowToTip`) become `notes`.

The scraper limits what it reads from a page, and leaves out the rest. For example, it
skips a JSON-LD block of more than 1,000,000 characters, and reads at most 300
ingredients. `src/sites/jsonld/limits.ts` lists every limit.

Every host without a scraper of its own goes through the `generic` scraper. It was checked on
one page each of these sites, saved from a browser on 2026-12-22: Allrecipes, BBC Good Food,
Budget Bytes, Epicurious, King Arthur Baking, Minimalist Baker, RecipeTin Eats and Sally's
Baking Addiction. One page does not show that every page of a site works.
[docs/scraper-status.md](https://github.com/catesandrew/recipe-parser/blob/master/docs/scraper-status.md#sites-that-the-generic-scraper-reads)
says what it found on each. The tests use pages with invented text. Check that a site allows
you to scrape it.

Simple Green Smoothies has no scraper of its own, and `cc` for Cook's Country is still
the scraper for the HTML of 2014. Neither is an alias of `generic`, because there was no
saved page to check whether they have schema.org data. America's Test Kitchen and Cook's
Illustrated are paywalled, so they were not checked either. `scraperForUrl` returns
`generic` for every host that it does not know, which includes Simple Green Smoothies.

## Scrapers are experimental

| Site                                       | Scraper | Status on 2026-12-22                                        |
| ------------------------------------------ | ------- | ----------------------------------------------------------- |
| Serious Eats                               | `se`    | Works on the one page checked                               |
| Food Network                               | `fn`    | Works on the one page checked                               |
| Cook's Illustrated, America's Test Kitchen | `ci`    | Unverified: the site is paywalled. Selects the HTML of 2014 |

The `se` and `fn` scrapers read the schema.org `Recipe` in the JSON-LD of a page. It
rarely has headings for groups of ingredients.

The pages were saved from a browser. Whether the sites answer the request of a scraper
was not checked. The tests run on pages in `test/fixtures/` and never contact a site.
[docs/scraper-status.md](https://github.com/catesandrew/recipe-parser/blob/master/docs/scraper-status.md)
has the details. Read the terms of a site before you scrape it.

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

Only `http` and `https` URLs are fetched. A request may take 30 seconds and return 10
MiB. The options `timeoutMs` and `maxBytes` change these limits. A page is decoded with
the charset that it declares, or else as UTF-8.

The `se`, `fn` and `ci` scrapers read a page as if it had no markup when it has more than
512 levels of nested elements, more than 10,000 elements and comments, more than 250,000
attributes, or too much text in nested elements, so that it cannot take minutes. `se` and
`fn` still read its JSON-LD. A single text, comment or attribute of more than 1 MiB is
left out, and so are the summary paragraphs of `se` and `ci` after the first 20, or after
1,000,000 characters. In the markup, an ingredient line of more than 500 characters is
left out, because a part of it could give a wrong amount. A longer heading or caption is
cut at 1000 characters, and a direction or note at 20,000, and ends with `…`. A `ci`
recipe has at most 100 notes. The limits are in `src/sites/limits.ts`.

The command line prints at most 2000 characters of each text, and ends a longer one with
`…`. The recipe that it saves, and that `scrape` returns, has all of it.

## Development

```sh
npm ci # also builds dist/
npm test # builds first
npm run typecheck
npm run lint
npm run format:check
npm run coverage # the tests, with thresholds for the parsers
npm run check:goldens # compares test/golden/ with its checksums
npm run smoke:pack # packs, installs and uses the package
npm run check:package # checks the exports and types of the package
npm run release:check # checks that a version is ready to release
```

`test/golden/README.md` describes the golden files.
[docs/RELEASING.md](https://github.com/catesandrew/recipe-parser/blob/master/docs/RELEASING.md)
describes how to release a version.

## License

[MIT](LICENSE)

### Third-party code

`src/export/plist.ts` is ported from a
[fork](https://github.com/catesandrew/node-plist) of node-plist, copyright (c)
2010-2011 Nathan Rajlich, under the MIT license. The file contains the full notice.
