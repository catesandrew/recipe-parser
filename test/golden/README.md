# Golden files

These files record what the code does today, bugs included. A refactor must leave
them unchanged.

- `capture.js` holds the inputs and the functions that run the code.
- `regen.js` rewrites the golden files. `npm test` never runs it. Run it by hand
  with `node test/golden/regen.js`, only for an intended change, and review the diff.

- `plist-cases.js` holds the inputs of the plist serializer, and `plist-cases.json`
  what the node-plist fork wrote for them. The fork is no longer a dependency, so
  `regen.js` does not write this file. The serializer now differs from it on purpose:
  it strips characters that XML forbids, and throws for NaN, infinity, invalid dates
  and binary data. `test/plist.js` allows for that.
- `GOLDEN.sha256` holds the checksum of every golden file. CI runs
  `npm run check:goldens`, which fails when a file differs or is not listed.
  `scripts/check-goldens.sh` says how to update it.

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
- The category classifier returns nothing for fewer than two usable ingredients.

## Line coverage

`npm run coverage` measures the build in `dist/`. It fails when the parsers fall below
the thresholds in `vitest.config.mjs`.
