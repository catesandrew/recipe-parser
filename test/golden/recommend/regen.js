// Rewrites the recommendation golden from current behavior. Run by hand, never from
// `npm test`: npm run build && node test/golden/recommend/regen.js
// Only do this for an intended behavior change, and review the diff. Then update the
// checksums as scripts/check-goldens.sh says.
var fs = require('fs'),
    path = require('path'),
    recommend = require('../../../').recommend,
    inputs = require('./recipes');

var results = Object.fromEntries(Object.entries(inputs.cases).map(function([name, { have, options }]) {
  return [name, recommend(have, inputs.recipes(), options)];
}));

fs.writeFileSync(path.join(__dirname, 'recommendations.json'), JSON.stringify(results, null, 2) + '\n');
