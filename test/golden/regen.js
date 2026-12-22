// Rewrites the golden files from current behavior. Run by hand, never from
// `npm test`: node test/golden/regen.js
// Only do this for an intended behavior change, and review the diff.
var fs = require('fs'),
    path = require('path'),
    capture = require('./capture');

function write(name, data) {
  fs.writeFileSync(path.join(__dirname, name), data);
}

function writeJson(name, value) {
  write(name, JSON.stringify(value, null, 2) + '\n');
}

writeJson('food-network-ingredients.json', capture.foodNetworkInputs.map(capture.captureFoodNetwork));
writeJson('categories.json', capture.classifierInputs.map(capture.captureCategories));

var hooks = [];
capture.hookParsers.forEach(function(parserName) {
  capture.hookInputs.forEach(function(input) {
    hooks.push(capture.captureHooks(parserName, input));
  });
});
writeJson('hooks.json', hooks);

Object.keys(capture.recipes).forEach(function(name) {
  writeJson('mac-gourmet-' + name + '.json', capture.normalize(capture.exportObject(name)));
  write('mac-gourmet-' + name + '.plist', capture.captureSavedPlist(name)[0].data);
});
