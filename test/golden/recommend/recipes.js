// The inputs of the recommendation golden. The lines are made up, and go through the
// real parsers, so the golden shows what a user of the package gets.
var recipeParser = require('../../../');

// `id`, the site whose rules parse the lines, and the ingredients. A name with lines
// under it is a section of the recipe.
var sources = [
  { id: 'scrambled-eggs', site: 'ci', lines: [
    '4 large eggs',
    '2 tablespoons unsalted butter',
    '1/4 cup whole milk',
    '1/4 teaspoon table salt',
    '1 tablespoon minced chives, optional'
  ] },
  { id: 'crepes', site: 'ci', lines: [
    '1 cup all-purpose flour',
    '2 large eggs',
    '1 1/4 cups whole milk',
    '3 tablespoons unsalted butter, melted',
    '1/2 teaspoon table salt'
  ] },
  { id: 'guacamole', site: 'se', lines: [
    '3 ripe avocados',
    '1 jalapeno, minced',
    '1/4 cup chopped cilantro leaves',
    '2 scallions, thinly sliced',
    '1 to 2 limes, juiced',
    'Kosher salt'
  ] },
  { id: 'fried-rice', site: 'se', lines: [
    '4 cups cooked white rice',
    '2 eggs',
    '4 green onions, sliced',
    '2 garlic cloves, minced',
    '1 tablespoon soy sauce',
    '1 cup frozen peas',
    '2 tablespoons vegetable oil'
  ] },
  { id: 'chili', site: 'ci', lines: [
    '1 1/2 pounds ground beef',
    '2 onions, chopped',
    '4 garlic cloves, minced',
    '2 tablespoons chili powder',
    '1 (28-ounce) can diced tomatoes',
    '2 (15-ounce) cans kidney beans, drained',
    { name: 'Garnish', lines: ['1/2 cup sour cream', '1 cup shredded cheddar cheese'] }
  ] },
  { id: 'hummus', site: 'se', lines: [
    '1 (15-ounce) can chickpeas, drained',
    '1/4 cup tahini',
    '1 garlic clove',
    '3 tablespoons fresh lemon juice',
    '1/4 cup extra-virgin olive oil',
    'Water'
  ] },
  { id: 'sugar-cookies', site: 'ci', lines: [
    '2 1/4 cups all-purpose flour',
    '1 cup sugar',
    '1/2 teaspoon baking soda',
    '12 tablespoons butter or margarine',
    '1 egg',
    '1 teaspoon vanilla extract'
  ] },
  { id: 'tomato-salad', site: 'ci', lines: [
    '4 tomatoes, sliced',
    '8 ounces mozzarella cheese, sliced',
    '1/2 cup fresh basil leaves',
    '2 tablespoons extra-virgin olive oil',
    'Table salt and ground black pepper'
  ] },
  { id: 'ratatouille', site: 'se', lines: [
    '1 large eggplant, cubed',
    '2 zucchini, sliced',
    '1 red bell pepper, diced',
    '1 onion, sliced',
    '3 garlic cloves, minced',
    '1/4 cup extra-virgin olive oil',
    'Chopped parsley, for garnish'
  ] },
  { id: 'salted-water', site: 'ci', lines: ['1 quart water', '1 tablespoon table salt'] }
];

exports.recipes = function() {
  return sources.map(function(source) {
    var parser = recipeParser.getParser(source.site),
        parse = function(line) {
          return typeof line === 'string' ? parser.parseIngredient(line) :
            { description: line.name, isDivider: true, ingredients: line.lines.map(parse) };
        };

    return { id: source.id, ingredients: source.lines.map(parse) };
  });
};

// The arguments of each case: what is there, and the options.
exports.cases = {
  'empty pantry': { have: [] },
  'full pantry': { have: [
    '1 dozen eggs', 'unsalted butter', '1 gallon whole milk', '5 pounds all-purpose flour', 'avocados',
    'jalape\u00f1os', 'coriander leaves', '1 bunch scallions', '6 limes', 'cooked white rice', 'garlic', 'soya sauce',
    'frozen peas', 'vegetable oil', '3 pounds ground beef', '3 onions', 'chili powder', '1 (28-ounce) can diced tomatoes',
    'kidney beans', 'garbanzo beans', 'tahini', 'lemon juice', 'extra-virgin olive oil', 'sugar', 'baking soda',
    'margarine', 'vanilla extract', '6 tomatoes', '1 pound mozzarella', 'basil', 'aubergine', 'courgettes',
    'red bell pepper'
  ] },
  'some of it': { have: [
    '2 eggs', '1 cup all-purpose flour', 'whole milk', '4 tablespoons unsalted butter', '1 green onion', '1 lime',
    '1 head garlic', 'white rice', 'sugar', 'tomatoes', '2 cans chickpeas', '1 onion'
  ] },
  'options': {
    have: ['2 eggs', '1 cup all-purpose flour', 'whole milk', 'garlic', 'onions'],
    options: { minCoverage: 0.2, maxMissing: 4, limit: 3, pantry: ['table salt', 'unsalted butter', 'vegetable oil'] }
  }
};
