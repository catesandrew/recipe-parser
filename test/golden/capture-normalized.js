// The inputs of normalized-ingredients.json, and the function that runs the code.
// Run `node test/golden/capture-normalized.js` by hand to rewrite the file, only for an
// intended change, and review the diff. `npm test` never writes it.
var fs = require('fs'),
    path = require('path'),
    recipeParser = require('../../');

exports.parsers = ['ci', 'se'];

exports.inputs = [
  // Abbreviated units
  '2 lb beef', '2 lbs. beef', '2 oz cheese', '2 g saffron', '2 kg potatoes', '2 ml vanilla', '2 l stock',
  '2 tsp salt', '2 tbsp butter', '2 Tbsp. butter', '2 T butter', '2 t salt', '2 c flour', '2 c. sugar',
  '2 fl oz rum', '2 fl. oz. rum', '2 pt cream', '2 qt stock', '2 pkg yeast', '2 doz eggs', '250g flour', '250ml milk',
  // Written units
  '2 cups flour', '1/2 teaspoon salt', '1 1/2 pounds beef', '8 ounces milk', '2 fluid ounces rum', '1 pinch salt',
  '2 dozen eggs', '1 head lettuce', '4 cloves garlic, minced',
  // Things to count, and no amount
  '2 limes, cut into wedges', '2 large eggs', '2 T-bone steaks', 'kosher salt, to taste', 'Cooking spray',
  'salt and pepper',
  // Fractions and ranges
  '1\u00bd cups milk', '1\u00bd lb beef', '\u00bd lime', '\u00bd tsp salt', '1-2 lb beef', '1 to 2 cups milk',
  '100 to 150 g flour', '1\u00bd-2 cups milk', '\u00bc to \u00bd tsp salt', '3 pounds \u00bd-inch-thick steaks',
  '2 \u00bd-inch pieces ginger', '1 2-inch piece ginger',
  // Compound amounts
  '1 lb 4 oz beef', '1 lb, 4 oz beef', '1 pound 4 ounces beef', '2 cups, 3 tbsp milk', '2 cups plus 3 tbsp milk',
  '1 cup and 2 tablespoons milk', '1 cup minus 1 tbsp flour', '1 cup to 2 cups milk', '1 cup/240 ml milk',
  '2 lb/900 g beef', '1 lb (450 g) beef',
  // Package sizes
  '2 (14 oz) cans tomatoes', '2 14 oz cans tomatoes', '1 14-oz can tomatoes', '10 ounce bag tortilla chips',
  '1 package 10 ounces spinach', '2 x 400g tins tomatoes', '2x400g tins tomatoes', '2 x 400g', '2x400g',
  // Not clear
  '1 quarter cup milk', 'a quarter cup milk', 'two thirds cup milk', '1e3 g flour', '1 000 g flour', '1,000 g flour',
  '1 1/2 1/2 cups milk', '1 1/0 cups milk', '2% milk', '2 T bone steaks', '2 T', '2 c',
  // A list and a group
  '2 lb beef and pork', '2 cups butter or margarine'
];

exports.capture = function() {
  return exports.parsers.flatMap(function(parser) {
    return exports.inputs.map(function(input) {
      var result = recipeParser.normalizeIngredient(recipeParser.parseIngredient(parser, input));
      return { parser: parser, input: input, result: result };
    });
  });
};

if (require.main === module) {
  fs.writeFileSync(
    path.join(__dirname, 'normalized-ingredients.json'),
    JSON.stringify(exports.capture(), null, 2) + '\n'
  );
}
