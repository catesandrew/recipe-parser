// Rewrites test/golden/jsonld/: what the generic scraper makes of each page in
// test/fixtures/jsonld/. Run it by hand after `npm run build`, only for an intended
// change, and review the diff.
var crypto = require('crypto'),
    fs = require('fs'),
    path = require('path'),
    recipeParser = require('../../');

var fixtures = path.join(__dirname, '..', 'fixtures', 'jsonld'),
    goldens = path.join(__dirname, 'jsonld');

// The recipes in JSON, which leaves out the fields that are undefined.
exports.capture = async function(name) {
  var html = fs.readFileSync(path.join(fixtures, name + '.html'), 'utf8'),
      recipes = await recipeParser.getScraper('generic').scrape(
        'https://example.com/recipes/' + name + '?ref=1',
        recipeParser.getParser('generic'),
        { fetch: async function() { return new Response(html); } }
      );
  return JSON.stringify(recipes, null, 2) + '\n';
};

exports.names = fs.readdirSync(fixtures).map(function(file) {
  return path.basename(file, '.html');
}).sort();

async function regen() {
  var sums = [];
  for (var name of exports.names) {
    var json = await exports.capture(name);
    fs.writeFileSync(path.join(goldens, name + '.json'), json);
    sums.push(crypto.createHash('sha256').update(json).digest('hex') + '  ' + name + '.json\n');
  }
  fs.writeFileSync(path.join(goldens, 'GOLDEN.sha256'), sums.join(''));
}

if (require.main === module) { regen(); }
