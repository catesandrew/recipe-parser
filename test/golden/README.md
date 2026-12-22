# Golden files

These files record what the code does today, bugs included. They guard the
TypeScript port: a refactor must leave them unchanged.

- `capture.js` holds the inputs and the functions that run the code.
- `regen.js` rewrites the golden files. `npm test` never runs it. Run it by hand
  with `node test/golden/regen.js`, only for an intended change, and review the diff.

The category averages are truncated floating point values. A new V8 or `natural`
version could shift them by one.

## Frozen suspected bugs

- `FoodNetworkRecipeParser.parseIngredient` throws a `TypeError` on every input.
  Its adjust hook reads the singular argument names the base parser used to send.
  The golden also records each earlier stage, and the hook called with the old
  names (`adjusted`), so its rules are covered.
- `1 tomato ...` parses as `mato`. The quantity pattern reads the leading `to` as
  a range separator.
- The plist export writes missing values as the bare text `undefined`.
- `util.writePlist` calls back a second time, with success, after a failed write.
- The category classifier returns nothing for fewer than two usable ingredients.
- Requiring a file in `lib/` before the package index can throw, because the
  parsers and the index require each other.

## Line coverage

Measured on 2026-12-21 with `npm run coverage` (c8 12, Node 24.21.0). No threshold
is enforced.

| File | Lines % |
| --- | --- |
| All files | 68.72 |
| base-recipe-parser.js | 99.04 |
| category-classifier.js | 98.98 |
| cooks-illustrated-parser.js | 91.96 |
| entities.js | 89.34 |
| food-network-parser.js | 99.35 |
| log.js | 49.67 |
| mac-gourmet-constants.js | 100 |
| mac-gourmet-export.js | 100 |
| recipe-parser.js | 100 |
| scrub-cooks-illustrated.js | 14.02 |
| scrub-food-network.js | 21.71 |
| scrub-serious-eats.js | 16.32 |
| serious-eats-parser.js | 94.57 |
| util.js | 46.62 |

The scrapers need saved HTML pages to test, so only their load-time code runs.
