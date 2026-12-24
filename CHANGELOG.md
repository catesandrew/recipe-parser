# Changelog

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and
this project follows [Semantic Versioning](https://semver.org/).

## [1.0.1] - 2026-12-24

### Fixed

- A time in a recipe is read like the amounts of ingredients when the text is only that time, with or
  without a label. `1-1/2 hours` used to give 30 minutes, like `1 and 1/2 hours`, and `1½ hours` and
  `1,000 minutes` gave 0. A time that is not clear, such as `1.125/2 hours`, is left out. It used to
  give 62.5 hours. A text with more than one time or number is read as before. Only the words
  `hour`, `hours`, `minute` and `minutes` in lower case, after a normal space, are read this way:
  `1½ hrs`, `1½ Hours` and `1½hours` still give 0.
- `2 hard boiled eggs` and `2 soft boiled eggs` keep their name. With the Serious Eats, Food
  Network and Cook's Illustrated rules, it used to become `hard` or `soft`.
- With the Serious Eats rules, `flour for dredging` is `all-purpose flour` with the direction `for
dredging`. It used to be an item of its own on a shopping list, and `recommend` did not match it with
  `all-purpose flour`.
- `1½ 14-ounce cans tomatoes` is 1½ cans of 14 oz on a shopping list, with the name `tomatoes`.
  So are other packages, and `½ 14-ounce can`. This applies to a fraction in one character, such as
  `½`. The amount used to be `uncertain`, and the name `½ 14-ounce cans tomatoes`, or `-ounce cans
tomatoes` with the `generic` parser.
- The `generic` parser gives both alternatives the name that they share: `light or dark brown sugar` is
  `light brown sugar` or `dark brown sugar`. It does so only after `light` and `dark`, `salted`
  and `unsalted`, or two of the colors red, green, yellow, white and black.
- The `generic` parser splits `1/2 cup each of flour and sugar` into 1/2 cup of flour and 1/2 cup of
  sugar.

## [1.0.0] - 2026-12-23

### Changed

- **Breaking:** the package exports functions instead of a class. There is no
  compatibility layer.

  | 0.1                                     | 1.0                  |
  | --------------------------------------- | -------------------- |
  | `new RecipeParser().getParser('se')`    | `getParser('se')`    |
  | `new RecipeParser().getScraper('se')`   | `getScraper('se')`   |
  | `new RecipeParser().getExporter('mgd')` | `getExporter('mgd')` |
  | `RecipeParser.version`                  | `version`            |

- **Breaking:** an unknown id throws an `UnknownIdError`. It used to return
  `undefined`.
- **Breaking:** a scraper has one method, `scrape(url, parser, options)`, which
  returns a promise. It was `scrape(callback, parser, url)`.
- **Breaking:** Node.js 24 or later is required.
- **Breaking:** only the package itself and its `package.json` can be imported, not
  the files inside it.
- **Breaking:** the command line does not replace an existing file, unless you use
  `--force`. It exits with 1 when it cannot write the file.
- The scrapers and the image download only fetch `http` and `https` URLs. They give up
  after 30 seconds, and after 10 MiB for a page or 20 MiB for an image.
- The `se`, `fn` and `ci` scrapers do not read the markup of a page with more than 512
  levels of nested elements, more than 10,000 elements and comments, more than 250,000
  attributes, or too much text in nested elements, because such a page could take minutes. They still read its JSON-LD,
  except `ci`, which reads none. `se` reads at most 1000 directions and paragraphs in them,
  and 1,000,000 characters in the directions. `ci` keeps at most 100 notes.
- In the markup, these scrapers leave out an ingredient line of more than 500 characters,
  because a part of it could give a wrong amount. They cut a heading or caption after 1000
  characters, and a direction or note after 20,000, and end it with `…`. They leave out the
  address of a picture of a direction or note with more than 4096 characters. The texts from
  JSON-LD have limits of their own.
- These scrapers leave out a text, comment or attribute of more than 1 MiB. `se` and `ci`
  read at most 20 paragraphs of the summary, and 1,000,000 characters in them.
- The summaries that `se` reads from markup are plain text, like those of `ci`. They used
  to contain HTML, such as links. The summaries from JSON-LD are the same as before.
- The command line prints at most 2000 characters of each text of a recipe, and then `…`.
- The library no longer writes to stdout. The command line still does.
- A serializer in this package replaces the `plist` git dependency, so an install no
  longer needs GitHub.

### Added

- `parseIngredient(site, text)`.
- `normalizeQuantity(text)` and `normalizeIngredient(parsed)`, which turn amounts into
  numbers, ranges and canonical units. The parsers still return amounts as text. In the
  regression data, 293 of 316 ingredients (92.7%) get a numeric amount: 94.8% for Cook's
  Illustrated and 91.1% for Serious Eats. The others have no quantity. The Good Eats
  list holds names without amounts, so only 0.2% of those get one.
  Units that the parsers leave in the description, such as `lb` and `tbsp`, are found.
  An amount that is not clear is left out and flagged as `uncertain`. So is one with a
  second amount of the same food after the name, as in `1 cup milk plus 2 tablespoons`.
  Numbers in words up to `ninety-nine`, such as `two thirds cup` and `twenty five limes`,
  are read too.
  The parsers split `1 and a half cups milk` and `1 pound and 4 ounces beef` in two.
  `normalizeIngredient` joins the parts.
  Words such as `heaping`, `scant`, `large`, `big` and `US` before a unit become a note, also
  without a number, as in `large pinch thyme`. `drizzle` is a unit.
- `convertQuantity(amount, from, to, ingredient)`, which converts within volume, mass or
  count. It converts between volume and mass only for about 15 pantry items.
- `buildShoppingList(recipes, options)`, which merges the ingredients of some recipes,
  adds up their amounts and sorts them by aisle. It marks pantry staples, also
  in `salt to taste`, but not the vegetables in `2 peppers`,
  which are an item of their own in Produce. `salt` and `kosher salt` are one item,
  because the parsers do not tell them apart. Ground chili, chile peppers and a can of chili
  stay apart too, and so do sticks of cinnamon and ground cinnamon, or dry and prepared mustard. What is in spoons or
  pinches, or `to taste`, is never merged with what is counted, weighed or in cups, except for
  names that end in one of 15 words such as `butter`, `flour` and `oil`. That includes `large pinch` and `a drizzle`. The aisles are
  suggestions. An amount that
  is flagged as `uncertain` is not added up, but kept as a note. So is the `2` of the pork in
  `2 lb beef and pork`, also when the list of the parser is all of the `ingredients`. Variants, such as `whole`
  and `skim` milk or fresh and dried pasta, stay apart. `2% milk` is a name, not an amount. The notes name at most 20 alternatives. The types accept read-only recipes, and `undefined` with
  `exactOptionalPropertyTypes`.
- `recommend(have, recipes, options)`, which ranks recipes by how many of their
  ingredients are there, and returns what is missing. A lemon is there for
  `juice of 1 lemon`. Spoons, also `large pinch`, and the whole food do not match, as in the shopping list. It ignores pantry staples and
  optional ingredients, compares amounts up to rounding errors, and knows about 45
  synonyms. An ingredient is
  optional if all of its remark or heading says so, not in `plus more for garnish`. Nothing counts for
  two ingredients of one recipe. A note names each amount
  that could not be compared. Each option can be `undefined`.
- The site id `generic`, for `getParser`, `getScraper` and `--parser`. Its scraper reads
  the schema.org `Recipe` of any page, from JSON-LD or else from microdata. Its parser
  does not throw. It was checked on one saved page each of eight sites, which
  docs/scraper-status.md lists. It adds a rating that is in another block with the `@id` of
  the recipe, and makes `notes` of the tips between the steps. The parser reads doubled and
  nested parentheses, `2 x 400g tins`, `and/or`, `1 tsp each salt and pepper` and
  `5 drops of food coloring`.
- `scraperForUrl(url)` and `siteForUrl(url)`. They choose `generic` for a site without a
  scraper of its own. Simple Green Smoothies and Cook's Country are not aliases of
  `generic`, because there was no saved page to check. America's Test Kitchen and Cook's
  Illustrated are paywalled. An unknown host, such as Simple Green Smoothies, still gets
  `generic`.
- The `timeoutMs` and `maxBytes` options of `scrape`.
- The `--output <path>` and `--force` options of the command line.
- An ES module build, and type declarations for both builds.
- The Food Network scraper returns the summary, the directions and the times.

### Fixed

- The report of a recipe no longer takes quadratic time for a long text. A paragraph of
  200 KB took 7 seconds, also when nothing was printed.
- An ingredient line with many `(` that do not end, and spaces after `1.` or a header, no
  longer take quadratic time. A page with 16 KB of `(` took 6 seconds, and 1 MB of spaces a
  minute. A long header or caption is no longer copied into each direction or note, which
  took up to 25 seconds and could use up the memory.
- With the markup of 2014, `se` changes the case of a header only once. A second direction
  of the same item now has exactly the header of the first.
- The `ci` scraper reads the background of an image in linear time. A style with 45 quotes
  took half a minute, and one with 1,000,000 parentheses threw a `RangeError`. A background
  of more than 4096 characters, or 32 levels of parentheses, gives no image.
- The MacGourmet file no longer contains characters that XML forbids. A number or date
  without a value throws a `TypeError`.
- A page that declares another charset than UTF-8 is decoded with it. Its fractions
  used to be lost.
- The Food Network parser no longer throws a `TypeError` on every ingredient.
- The Food Network rules recognize `limes` in `2 tablespoons juice from 2 limes`.
- A parenthetical that starts with the letters `or`, but not with the word, no longer
  throws a `TypeError`. `1 cup sugar (organic)` gets the direction `organic`.
- `(Or honey)` and `( or honey)` give an alternative, like `(or honey)`. `(or )` no
  longer gives an empty one.
- With the Serious Eats rules, `zest and juice of 1 lemon` no longer throws a
  `TypeError`. It parses like `zest and juice from 1 lemon`.
- With the Serious Eats rules, `lemon zest and juice of 1 lime` no longer becomes
  `lime zest`. Words before `zest`, such as `finely grated`, are kept, and a line that
  starts with `Zest`, in upper case, parses like `zest`.
- The alternatives of a second ingredient with its own quantity are no longer glued
  together. `juice from 1 lemon or tofu` used to end in `lemontofu`.
- A description that starts with the letters `to` keeps them. `1 tomato` used to parse
  as `mato`, and `to taste` as `taste`. Only a `to` before a number makes a range, in
  any case: `1 To 2 cups` is one now.
- With the Serious Eats rules, the pieces of `boneless, skinless chicken breast` have no
  direction, instead of an empty one. The parsed ingredient does not change.
- The MacGourmet file leaves out a missing value, such as the servings, together with its
  key. It used to contain the bare text `undefined`, which is not a valid plist. A plist
  has no null, and the exporter already left out the keys of missing images and times.
  A missing recipe name or ingredient description is written as an empty text instead,
  like a missing measurement or quantity.
- The category classifier returns categories when it can use only one of the
  ingredients. It used to need two. Without any, the result is still empty.
  Behavior note: one ingredient is a weak signal, so it gives at most 3 categories, and
  none when more than 3 share the top score.
- The Serious Eats test fixture for `10 ounce bag tortilla chips` expected an
  `altMeasurement` in its final form. No other final form has one, so the fixture was
  wrong and the parser right. The fixture is corrected; the parser is unchanged.
- The Serious Eats and Food Network scrapers work on a current page. They read its
  schema.org `Recipe` in JSON-LD, and use the selectors of 2014 only without one, or
  when it has no ingredients and no directions.
- `325 degrees for 5 minutes` becomes `325°F for 5 minutes`, and not `325°For 5 minutes`.
- A text with a very long number no longer takes seconds to convert.
- A decimal with three or more digits is one number. `1.125 cups` used to parse as the
  quantity `1.12 to 5`, and a time of `1.125 hours` was read as 125 hours. Its normalized
  amount is 1.125, and `0.33 to 1 cup` is normalized to a range like any other.
- A long number before a line break, or in a time, no longer takes seconds or longer to
  parse. In a time, only the last 15 digits of a longer whole number count.
- A fraction with a numerator of several digits is one fraction. `16/3 tablespoons` used
  to parse as the quantity `1 6/3`, and a time of `15/2 hours` as 1 5/2 hours.
- Text such as `` $` `` inside parentheses is kept as it is. It used to insert other
  parts of the line, which could use up the memory.
- With the Serious Eats rules, `4 flour tortillas` keeps its name. It used to become
  `all-purpose flour`. Only `flour` itself does, and the words after it, as in
  `1 cup flour plus 2 tablespoons` or `flour such as King Arthur`, are no longer lost.
- `1,000 g` is 1000 g, and `1,250.5 g` is 1250.5 g. The quantity used to be `1`, and the rest
  was taken for a direction. A comma counts as a thousands separator only before exactly three
  digits, and not after a leading `0`. `1,5` and `0,500` are still cut at the comma.
- Fractions in one character are read: `1½ cups` gives `1 1/2`, and `½ to ¾ cup` gives
  `1/2 to 3/4`. They used to stay in the description, and `1½` gave `1`. From a page,
  the Serious Eats scraper even read `11/2`. This, `1-1/2`, `1 and 1/2` and `1,000` are read
  only before a word that makes no size of the number. Sizes such as `1½-inch pieces`,
  `1½" pieces`, `1½ inches` and `1½-pound lobster` are read as before.
- `1-1/2 cups` gives the quantity `1 1/2`, and not `1 to 1/2`. `1-2`, `1/2-1` and
  `1 1/2-2` are still ranges.
- `1 and 1/2 cups milk` is one ingredient with the quantity `1 1/2`. It used to split in two,
  also after another ingredient, as in `1 cup sugar and 1 and 1/2 cups milk`.
- The normalized amount of `1 1/2-inch pieces ginger` is `uncertain`. It used to be 1 piece,
  with the note `1/2 inch`. So is that of `3 1/2-inch pieces`, which can also be 3 pieces.
- `1.125/2 cups milk` has no quantity, and is all description. It used to get the quantity
  `1`. It is not clear whether such a text is a fraction or a choice.
- The parsers no longer take quadratic time for a long line with many spaces, digits or `and`s.
  20,000 spaces took about 3 seconds, and 50,000 digits and spaces 17 seconds. The Serious
  Eats rules leave a direction of more than 1000 characters as it is.
- A time such as `1/0 hours` is left out. It used to give a number that is not finite.

### Removed

- **Breaking:** `RecipeParser.util`, `RecipeParser.log` and `RecipeParser.package`.
- **Breaking:** the `debug` and `verbose` options, which had no effect.
- **Breaking:** the `_scrub-recipe` command. Use `scrub-recipe`.
- The Simple Green Smoothies scraper.

### Known issues

These bugs are older than 1.0.0. The tests freeze most of them, so that each can be
fixed in a change of its own.

- The Serious Eats and Food Network scrapers were checked on one page each. The Cook's
  Illustrated scraper is unverified, because the site is paywalled. See
  [docs/scraper-status.md](https://github.com/catesandrew/recipe-parser/blob/master/docs/scraper-status.md).
- A text with more than one time gives the sum of the first hours and the first minutes, also when it is
  a range or says one time twice. `45 minutes to 1 1/2 hours` is 135 minutes, and `30 minutes to 1
hour`, `between 30 minutes and 1 hour` and `30 minutes/1 hour` are 90. So is `1 hour to 2 hours 30
minutes`, and `20 minutes active, 1 hour total` is 80. In such a text, and in `1 to 1½ hours`, the new amounts of 1.0.1 are not
  read: `45 minutes to 1½ hours` is 45 minutes, and `30 minutes to 1-1/2 hours` is 60.
- With the `generic` parser, `1/2 cup each of lemon and lime juice` stays one ingredient, because
  the names can share a word. So does any `each` with a name of more than one word, or with
  more than two names. Other alternatives that share a word, such as `sweet or smoked paprika`, become `sweet`
  and `smoked paprika`.
- The scrapers that read JSON-LD lose the headings of ingredient groups, except a line
  that ends in a colon.
- `1 14-ounce can black beans` gets the quantity `1 to 14` and the description
  `-ounce can black beans`. Its normalized amount is `uncertain`. So is that
  of `2 12 oz steaks`, which gets the quantity `2 to 12`, and of any other range of a
  volume or a mass whose end is at least 4 times its start, or that a counted unit follows,
  as in `2 6 oz fillets`.
- `1 1/2 14-ounce cans tomatoes`, without the character `½`, still gets the quantity `1 1/2 to 14`, also
  with the `generic` parser. Its amount is `uncertain`.
- `4 6 oz steaks` gets the quantity `4 to 6`, exactly like `4-6 oz steaks`. Its normalized
  amount is therefore a range of 4 to 6 oz, and that of `2 3 lb chickens` 2 to 3 lb.
- With the Serious Eats rules, `zest and juice of 1 orange` splits into `zest` and
  `juice of 1 orange`. Only lemons and limes give both their name.
- In `2 inch piece ginger and turmeric`, the second ingredient gets the quantity `2`
  instead of `1`.
- With the `generic` parser, `1 cup each mac and cheese` and `1/4 cup each sweet and sour` are split
  in two, as if they were two ingredients.
- A page with 10,000 ingredient lines of almost 500 characters takes `fn` and `ci` about 5
  seconds. The time grows with the number of lines, and `MAX_ELEMENTS` limits that.
- The direction of a second ingredient with its own quantity is lost or misplaced.
  `1 cup sugar and 2 cups finely chopped walnuts` loses `finely chopped`, and
  `1 cup oil or 2 tablespoons butter, melted` gives `melted` to the oil. `getAllPieces`
  in `src/parsing/base-recipe-parser.ts` adds an array where a single piece is expected.
- The Food Network rules, which are mostly those of the other sites, parse some lines
  poorly:
  - `4 hard-cooked eggs whites and yolks separated and pressed through a fine sieve`
    loses `hard-cooked`.
  - `Juice of 1 lemon` is not split into an ingredient and a direction.
  - `Salt` becomes `kosher salt`.
  - `freshly grated nutmeg` keeps `freshly grated` in the description.
  - `(or more)` gives an alternative ingredient with the name `more`.

`npm audit` reports advisories for parse5 and css-what, which cheerio 1.x depends on.
There is no fix that is not a breaking change: npm only offers cheerio 0.22.

[1.0.1]: https://github.com/catesandrew/recipe-parser/releases/tag/v1.0.1
[1.0.0]: https://github.com/catesandrew/recipe-parser/releases/tag/v1.0.0
