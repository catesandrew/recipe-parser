# Scraper status

On 2026-12-22 the Serious Eats and Food Network scrapers were checked on one real recipe
page each. The user saved both pages from their own browser. The selectors of 2014
matched nothing on either page, so both extractors now read the schema.org `Recipe` in
the JSON-LD of the page. One page per site does not show that every page works.

| Site                                                  | Scraper | Date checked | Source                               | URL pattern                                 | Decision                                                     |
| ----------------------------------------------------- | ------- | ------------ | ------------------------------------ | ------------------------------------------- | ------------------------------------------------------------ |
| Serious Eats                                          | `se`    | 2026-12-22   | Saved by the user from their browser | `www.seriouseats.com/<slug>`                | Fixed. Reads JSON-LD.                                        |
| Food Network                                          | `fn`    | 2026-12-22   | Saved by the user from their browser | `www.foodnetwork.com/recipes/<chef>/<slug>` | Extractor fixed. Reads JSON-LD. The ingredient parser fails. |
| Cook's Illustrated, America's Test Kitchen and others | `ci`    | Not checked  | None                                 | Not checked                                 | Paywalled, not checked. Kept, unverified and experimental.   |

America's Test Kitchen is behind a paid membership. Its scraper still has the selectors
of 2014.

## Fields

"Before" is the result of the selectors of 2014 on the same page.

| Field             | Serious Eats before | Serious Eats now | Food Network before | Food Network now |
| ----------------- | ------------------- | ---------------- | ------------------- | ---------------- |
| Title             | No                  | Yes              | No                  | Yes              |
| Summary           | No                  | Yes              | Not supported       | Yes              |
| Date published    | No                  | Yes              | Not supported       | Not supported    |
| Ingredient lines  | No                  | Yes, 16          | No                  | Yes, 7           |
| Group headings    | No                  | None on the page | No                  | None on the page |
| Directions        | No                  | Yes, 6           | Not supported       | Yes, 4           |
| Prep, total times | No                  | Yes              | Not supported       | Yes              |
| Yield             | No                  | Yes              | No                  | Yes              |
| Main image        | No                  | Yes, no alt text | No                  | Yes, no alt text |
| Tags              | No                  | Yes, 4           | No                  | Yes, 11          |

What is still missing:

- **Food Network ingredient lines.** The `fn` parser no longer throws, so all 7 lines of
  the page are parsed. Some lines parse poorly; see the known issues in the changelog.
- **Group headings.** `recipeIngredient` is a flat list. A line that ends in a colon
  becomes a heading. Otherwise the lines of a group are kept, but its heading is lost. Neither page had groups, so their markup is
  not known.
- **Cook time, category and cuisine.** Both pages have all three. The extractors do not
  read them.
- **Some alternatives.** The `se` parser reads all 16 Serious Eats lines, but it keeps
  only the second of two kinds of stock joined by "or", and drops a note in
  parentheses at the end of a line that already has one. When "or" joins two cuts, as in
  the invented line `4 lamb shank or neck bones`, the line becomes an `Or` group whose
  first item is cut short: `lamb shank`, without the `bones`.

## The JSON-LD blocks

This is the shape only. Each page has one `<script type="application/ld+json">`, which
holds an array. On Serious Eats the array has only the recipe. On Food Network the recipe
is first, and a `BreadcrumbList` follows it. Neither page uses `@graph`.

| Property                                 | Serious Eats                             | Food Network                              |
| ---------------------------------------- | ---------------------------------------- | ----------------------------------------- |
| `@type`                                  | Array: `Recipe`, `NewsArticle`           | String: `Recipe`                          |
| `name`, `description`                    | String                                   | String                                    |
| `image`                                  | One `ImageObject`                        | Array of 3 `ImageObject`s, one per shape  |
| `author`                                 | Array of `Person`                        | Array of `Person`                         |
| `datePublished`                          | ISO 8601 with offset                     | ISO 8601 with milliseconds and offset     |
| `recipeIngredient`                       | Array of strings                         | Array of strings                          |
| `recipeInstructions`                     | Array of `HowToStep`, with only `text`   | Array of `HowToStep`, with only `text`    |
| `recipeYield`                            | String, a bare number                    | String, a number and a unit               |
| `prepTime`, `cookTime`, `totalTime`      | Short: `PT53M`                           | Long: `P0Y0M0DT0H30M0.000S`               |
| `keywords`                               | String, separated by a comma and a space | String, separated by commas               |
| `recipeCategory`, `recipeCuisine`        | Array of strings                         | String                                    |
| `nutrition`, `aggregateRating`, `review` | Absent                                   | Present. A `reviewBody` can contain HTML. |
| `mainEntityOfPage`                       | `WebPage` object with a `breadcrumb`     | `true`                                    |

A duration can also be in seconds, fractions or weeks: `PT5400S`, `PT1.5H`, `P1W`. A
week counts as 7 days, and a day as 24 hours. Years and months have no fixed length, so a
duration with one of them is left out, unless it is zero.

`src/sites/jsonld/extractor.ts` reads the JSON-LD for these two scrapers and for the
`generic` one. It also reads shapes that neither page has, such as `@graph`,
`HowToSection`, instructions and images that are plain strings, and a yield that is a
number or an array.

## Sites that the generic scraper reads

On 2026-12-22 the `generic` scraper was run on one saved page of each of these sites. The
source of every page is the same: saved by the user from their browser. These sites have no
scraper of their own. `scraperForUrl` returns `generic` for every host that it does not know.

| Site                     | JSON-LD blocks                                                    | Recipe in  | `@type`                        | Steps                         | `recipeYield`       | `image`                  |
| ------------------------ | ----------------------------------------------------------------- | ---------- | ------------------------------ | ----------------------------- | ------------------- | ------------------------ |
| Allrecipes               | 1                                                                 | An array   | Array: `Recipe`, `NewsArticle` | `HowToStep`                   | Array: number, text | One `ImageObject`        |
| BBC Good Food            | 4: `VideoObject`, `Recipe`, `BreadcrumbList`, a node with no type | The second | String                         | `HowToStep`                   | Number              | Array of 1 `ImageObject` |
| Budget Bytes             | 1                                                                 | `@graph`   | String                         | `HowToStep` with a name       | Array: number, text | Array of 4 URLs          |
| Epicurious               | 1                                                                 | The object | String                         | `HowToStep`                   | String              | Array of 3 URLs          |
| King Arthur Baking       | 1                                                                 | `@graph`   | String                         | `HowToStep`, then `HowToTip`  | Array: number, text | One `ImageObject`        |
| Minimalist Baker         | 1                                                                 | `@graph`   | String                         | `HowToStep` with a name       | Array: number, text | Array of 4 URLs          |
| RecipeTin Eats           | 2: the `@graph`, `NewsArticle`                                    | The first  | String                         | `HowToStep` with a name       | Array: number       | Array of 4 URLs          |
| Sally's Baking Addiction | 1                                                                 | `@graph`   | String                         | `HowToStep`, some with a name | Array: number, text | Array of 4 URLs          |

The `@graph` of King Arthur Baking has only the recipe. The others also have an `Article`, a
`WebPage`, an `ImageObject`, a `BreadcrumbList`, a `WebSite`, a `Person` and, except on
RecipeTin Eats, an `Organization`. On Budget Bytes and RecipeTin Eats the author of the recipe
is a reference to that `Person`. No page has a `HowToSection` or a `FAQPage`.

Every page gives a title, a summary, a date, the ingredients, the directions, a yield, an
image, an author and tags. The other fields:

| Site                     | Directions     | Prep, cook, total | Category | Rating | Nutrition | Video |
| ------------------------ | -------------- | ----------------- | -------- | ------ | --------- | ----- |
| Allrecipes               | 13             | Yes               | Yes      | Yes    | Yes       | No    |
| BBC Good Food            | 12             | Yes               | Yes      | Yes    | Yes       | No    |
| Budget Bytes             | 13             | Yes               | Yes      | No     | Yes       | No    |
| Epicurious               | 3              | No                | No       | Yes    | No        | No    |
| King Arthur Baking       | 16, and 2 tips | Yes               | No       | Yes    | Yes       | No    |
| Minimalist Baker         | 7              | Yes               | Yes      | Yes    | Yes       | No    |
| RecipeTin Eats           | 8              | Yes               | Yes      | Yes    | Yes       | No    |
| Sally's Baking Addiction | 8              | Yes               | Yes      | Yes    | No        | Yes   |

"No" means that the JSON-LD of the recipe does not have the field. BBC Good Food has a
video in a block of its own, which nothing links to the recipe. Its rating is in a block of
its own too, but with the `@id` of the recipe, so the scraper adds it. The two tips of King
Arthur Baking become notes.

The ingredient lines, with the `generic` parser. "With an amount" means that
`normalizeIngredient` gives a number:

| Site                     | Lines | With a name | With an amount | Lines that parse poorly |
| ------------------------ | ----: | ----------: | -------------: | ----------------------: |
| Allrecipes               |    18 |          18 |       16 (89%) |                       2 |
| BBC Good Food            |     4 |           4 |        3 (75%) |                       1 |
| Budget Bytes             |    11 |          11 |      11 (100%) |                       0 |
| Epicurious               |     7 |           7 |        4 (57%) |                       1 |
| King Arthur Baking       |     9 |           9 |        8 (89%) |                       0 |
| Minimalist Baker         |    11 |          11 |      11 (100%) |                       2 |
| RecipeTin Eats           |     8 |           8 |        7 (88%) |                       0 |
| Sally's Baking Addiction |    14 |          14 |      14 (100%) |                       2 |

That is 74 of 82 lines, or 90%. The other 8 lines have no number on the page either. The
last column was judged by hand, with 1.0.0. What was wrong in those 8 lines:

- **Words that two alternatives share.** `light or dark muscovado` becomes `light` and `dark
muscovado`. This was so on Allrecipes, BBC Good Food and Sally's Baking Addiction. Since
  1.0.1, both get the shared word, but only after `light`, `dark`, `salted`, `unsalted` and
  some colors. The pages were not checked again.
- **A unit word without a number.** `Sprinkles` at the start of a line is read as a unit.
- **Two ingredients with a comma between them.** In `Sea salt, cracked pepper` the pepper
  becomes the direction.
- **Alternatives in parentheses.** Of `(or sub rye or oat flour)` only the first one is kept,
  with the word `sub`.
- **A second pair of parentheses.** After `3 cups (410g) flour (sifted)` the second pair stays
  in the description.

An amount with two units, such as `300ml/½ pint milk`, is not read well either. The BBC Good
Food page has one, but after the first amount.

## The limits on the markup

`loadPage` in `src/sites/page.ts` gives the `se`, `fn` and `ci` extractors an empty
document for a page that is over one of these limits, which are in `src/sites/limits.ts`:

| Limit             | Counts                                                         |      Value | Serious Eats | Food Network |
| ----------------- | -------------------------------------------------------------- | ---------: | -----------: | -----------: |
| `MAX_NESTING`     | Levels of nested elements                                      |        512 |           17 |           27 |
| `MAX_ELEMENTS`    | Elements and comments                                          |     10,000 |        1,943 |        1,695 |
| `MAX_ATTRIBUTES`  | Attributes of all the elements together                        |    250,000 |        4,603 |        2,870 |
| `MAX_NESTED_TEXT` | Characters of text, each times the square of its nesting level | 60,000,000 |    1,512,297 |   13,668,632 |

The last two columns are the saved pages. Scripts and styles do not count as text. The
JSON-LD is read before that, from the text of the page, so `se` and `fn` still find a
recipe there.

Without the limits, 40,000 nested elements took from 3 seconds to more than a minute, and
50,000 `<p>` next to each other more than 20 seconds. One tag with 1.9 million attributes
took 4 seconds. The square is there because the text
of an element is decoded at each level inside it, and is read again for each selected
element around it.

`MAX_STEPS` limits what is read again from directions that are nested in each other: `se`
reads 1000 directions and paragraphs. The rest is left out.

`loadPage` and the extractors leave out what is over these limits, and read the rest:

| Limit                | Counts                                               |     Value |
| -------------------- | ---------------------------------------------------- | --------: |
| `MAX_NODE_LENGTH`    | Characters in one text, comment, attribute or script | 1,048,576 |
| `MAX_SUMMARIES`      | Paragraphs of the summary that `se` and `ci` read    |        20 |
| `MAX_SUMMARY_LENGTH` | Characters in all of these paragraphs together       | 1,000,000 |

These limits are for the texts that are parsed, or that a recipe can repeat. An `se` item
with more than one direction repeats its header and text, and a `ci` note without a heading,
caption or picture repeats the one before it:

| Limit                | Counts                                                      |     Value | What is over it      |
| -------------------- | ----------------------------------------------------------- | --------: | -------------------- |
| `MAX_LINE_LENGTH`    | Characters in an ingredient line                            |       500 | The line is left out |
| `MAX_HEADING_LENGTH` | Characters in a heading of ingredients, a header or caption |     1,000 | Cut, with `…`        |
| `MAX_STEP_LENGTH`    | Characters in a direction or note                           |    20,000 | Cut, with `…`        |
| `MAX_STEPS_LENGTH`   | Characters in all the directions of `se` together           | 1,000,000 | Left out             |
| `MAX_NOTES`          | Notes of `ci`                                               |       100 | Left out             |
| `MAX_SOURCE_LENGTH`  | Characters in the address of a picture that can repeat      |     4,096 | Left out             |

A long ingredient line is left out and not cut, because the amount in a part of it can be
wrong. Nothing reports that a line is missing. These limits are for the markup only; the
JSON-LD has those of the `generic` scraper, which cuts a line after 500 characters.

What is still slow, and is not going to be fixed for now:

- 10,000 ingredient lines of almost 500 characters, a page of 5 MB, take `fn` and `ci` about
  5 seconds and 500 MB. The time grows with the number of lines.
- `parseIngredient`, called without a scraper, has no limit on the length of a line. 20,000
  spaces in a line take about 3 seconds, and the time grows with the square of the spaces.

The longest script of the two saved pages has 107,015 characters, the longest attribute
5,227 and the longest text 837. A summary is only the text of its paragraph. `se` used to
serialize the HTML, with the comments and attributes in it: 250 nested paragraphs around
one attribute of 9 MB took 40 seconds and 2 GB of memory.

`ci` reads its image from a CSS background. A background of more than 4096 characters
(`MAX_BACKGROUND_LENGTH`) or 32 nested parentheses (`MAX_BACKGROUND_DEPTH`) gives no image.

`MAX_REPORT_LENGTH` is for what the command line prints, from every scraper: 2000
characters of each text, and then `…`. It does not change the recipe.

The `generic` scraper does not use `loadPage`. Its limits are in
`src/sites/jsonld/limits.ts`. It reads no microdata from a page with more than 100,000 tags.

## What the tests show

The tests in `test/scrapers.js` never contact a site. They run on two kinds of page in
`test/fixtures/`:

- `<site>.html` is hand-made with the markup of 2014. An extractor falls back to those
  selectors when a page has no JSON-LD recipe.
- `<site>-json-ld.html` is reduced from the real page: the same nesting, classes and
  JSON-LD shape, with invented text. The JSON-LD has as many ingredients, steps and tags
  as the real page. The HTML lists are cut to one item.

`test/fixtures/jsonld/site-*.html` are for the sites of the `generic` scraper. They have the
JSON-LD shape and keys of the real pages, but fewer items, and all their text, amounts,
addresses and dates are invented. `test/generic-scraper.js` compares the recipes with
`test/golden/jsonld/`.

## Automated requests

An earlier check on 2026-12-22 was run by a Claude agent, which requested only
`robots.txt` from each site. Serious Eats and America's Test Kitchen disallow recipe
pages for Claude agents, and Food Network answered 403. The comment in the `robots.txt`
of Serious Eats also prohibits automated scraping without written permission. No recipe
page was requested, so it is not known how the sites answer the `fetch` of a scraper.

## To check a site again

1. Save a recipe page that you may use from your own browser.
2. Run `npm run build`, and pass the HTML to `extract` in
   `dist/sites/<site>/extractor.js`.
3. Update the tables above.
4. If a field is missing, fix the extractor and commit a reduced fixture with invented
   text. Never commit the page itself.
