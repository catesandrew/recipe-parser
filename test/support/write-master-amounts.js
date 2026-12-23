// Writes master-amounts.json, the results of the parser from before src/parsing/amounts.ts.
// Build commit 705a9c4 in another directory, and pass that directory:
//   node test/support/write-master-amounts.js <directory>
var fs = require('fs'),
    path = require('path'),
    lines = require('./amount-lines'),
    master = require(path.resolve(process.argv[2]));

var follow = {};
lines.SITES.forEach(function(site) {
  follow[site] = lines.hand.concat(lines.sizes.map(function(line) { return [line, line]; })).map(function(row) {
    var result = lines.follow(master, site, row[1]);
    return [master.parseIngredient(site, row[1]), result.amounts, result.names, result.scores];
  });
});
fs.writeFileSync(path.join(__dirname, '../fixtures/master-amounts.json'), JSON.stringify({
  blocks: lines.hashBlocks(master, 1),
  follow: follow
}) + '\n');
