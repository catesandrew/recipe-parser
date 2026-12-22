// Rewrites the shopping list goldens from current behavior. Run by hand, never from
// `npm test`: npm run build && node test/golden/shopping/regen.js
// Only do this for an intended behavior change, and review the diff. Then update the
// checksums as scripts/check-goldens.sh says.
var fs = require('fs'),
    path = require('path'),
    recipeParser = require('../../../'),
    findAisle = require('../../../dist/shopping/aisles').findAisle,
    inputs = require('./recipes');

function writeJson(name, value) {
  fs.writeFileSync(path.join(__dirname, name), JSON.stringify(value, null, 2) + '\n');
}

writeJson('shopping-list.json', recipeParser.buildShoppingList(inputs.recipes()));
writeJson('scenarios.json', Object.fromEntries(['ci', 'se'].map(function(site) {
  return [site, inputs.scenarios.map(function(lines) {
    return inputs.summarize(recipeParser.buildShoppingList(inputs.scenarioRecipes(site, lines)));
  })];
})));
writeJson('aisles.json', Object.fromEntries(inputs.names.map(function(name) {
  return [name, findAisle(name)];
})));
