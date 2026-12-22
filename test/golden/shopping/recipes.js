// The inputs of the shopping list goldens. The lines are made up, and go through the
// real parsers, so the goldens show what a user of the package gets.
var recipeParser = require('../../../');

// `id`, the site whose rules parse the lines, and the ingredients. A name with lines
// under it is a section of the recipe.
var sources = [
  { id: 'skillet-chili', site: 'se', lines: [
    '1 pound ground beef',
    '1 large onion, finely chopped',
    '4 garlic cloves, minced',
    '2 tablespoons chili powder',
    '2 teaspoons ground cumin',
    '1 (28-ounce) can diced tomatoes',
    '2 (15-ounce) cans kidney beans, drained and rinsed',
    '2 cups low-sodium chicken stock',
    '1 cup shredded cheddar cheese',
    'Kosher salt and freshly ground black pepper',
    '1 lime, cut into wedges'
  ] },
  { id: 'pancakes', site: 'ci', lines: [
    '2 cups all-purpose flour',
    '2 tablespoons sugar',
    '2 teaspoons baking powder',
    '1/2 teaspoon table salt',
    '1 1/2 cups milk',
    '2 large eggs',
    '4 tablespoons unsalted butter, melted',
    '1 cup fresh blueberries',
    'Maple syrup'
  ] },
  { id: 'roast-salmon', site: 'se', lines: [
    '4 (6-ounce) salmon fillets',
    '2 tablespoons extra-virgin olive oil',
    { name: 'For the sauce', lines: [
      '1/2 cup sour cream',
      '1 tablespoon fresh lemon juice',
      '1 to 2 garlic cloves, minced',
      '2 tablespoons chopped dill'
    ] },
    '1 cup frozen peas',
    '2 pounds Yukon Gold potatoes',
    'Kosher salt and freshly ground black pepper'
  ] },
  { id: 'tomato-pasta', site: 'ci', lines: [
    '1 pound spaghetti',
    '1 (28-ounce) can crushed tomatoes',
    '1 (14.5-ounce) can diced tomatoes',
    '1/4 cup extra virgin olive oil',
    '3 garlic cloves, minced',
    '2 medium onions, chopped',
    '1/4 cup fresh basil leaves, torn',
    '1/2 teaspoon dried oregano',
    '1/2 cup dry red wine',
    'butter or margarine',
    'Water'
  ] },
  { id: 'butter-cookies', site: 'ci', lines: [
    '200 g all-purpose flour',
    '8 ounces unsalted butter, softened',
    '1/2 cup sugar',
    '1 egg',
    '1 teaspoon vanilla extract',
    '1 pinch table salt',
    '1/2 cup candied violets',
    'Cooking spray'
  ] }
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

// The table decides about most of these. The classifier decides about the last line.
exports.names = [
  'onions', 'fresh basil', 'cilantro leaves', 'garlic cloves', 'red bell pepper', 'lemon juice', 'jalape\u00f1os',
  'crusty bread', 'hamburger buns', 'corn tortillas',
  'ground beef', 'boneless, skinless chicken thighs', 'thick-cut bacon',
  'salmon fillets', 'large shrimp', 'oil-packed anchovies',
  'unsalted butter', 'half-and-half', 'heavy cream', 'large eggs', 'Parmigiano-Reggiano cheese',
  'frozen peas', 'vanilla ice cream', 'frozen puff pastry',
  'all-purpose flour', 'light brown sugar', 'baking powder', 'dried cranberries', 'black beans', 'peanuts',
  'diced tomatoes', 'chicken stock', 'tomato paste', 'coconut milk',
  'olive oil', 'soy sauce', 'peanut butter', 'red wine vinegar', 'Dijon mustard',
  'kosher salt', 'freshly ground black pepper', 'garlic powder', 'dried thyme', 'bay leaves', 'red pepper flakes',
  'whole cloves', 'dry white wine', 'orange juice', 'water',
  'escarole', 'arrowroot', 'watercress', 'wheat berries', 'bay seasoning', 'parchment paper', 'xyzzy',
  'hot dogs', 'hot dog buns', 'water chestnuts', 'cream of mushroom soup', 'mushrooms', 'tuna steaks', 'tuna in oil',
  'potato chips', 'pumpkin pie spice', 'lemon extract', 'apple butter', 'canned tomatoes', 'crushed pineapple',
  'diced green chiles', 'chipotle chiles in adobo sauce', 'tomatoes with green chiles', 'cream of tartar'
];
