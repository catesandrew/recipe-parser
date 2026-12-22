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

// Lines that are easy to merge or to split wrongly. Each line is a recipe of its own.
exports.scenarios = [
  [
    '1 cup flour', '8 tablespoons flour'
  ],
  [
    '200 g flour', '1 cup flour', '1 cup all-purpose flour', '2 cups bread flour'
  ],
  [
    '2 cloves garlic, minced', '1 teaspoon garlic powder', '1 head garlic', '3 garlic cloves'
  ],
  [
    '1 (14-ounce) can diced tomatoes', '2 (28-ounce) cans diced tomatoes', '1 (14-ounce) can diced tomatoes',
    '1 can crushed tomatoes', '2 tomatoes'
  ],
  [
    '2 tablespoons butter or margarine', '4 tablespoons butter', '1 stick unsalted butter'
  ],
  [
    '1 egg', '2 eggs', '1 tomato', '3 tomatoes', '1 bay leaf', '2 bay leaves', '1 potato', '4 potatoes'
  ],
  [
    '1 large onion', '2 onions', '1 small onion, chopped', '1 red onion', '1 cup chopped onion',
    '2 green onions', '3 scallions'
  ],
  [
    '1 pound ground beef', '2 pounds beef', '8 ounces frozen peas', '1 cup peas', '1 teaspoon ground ginger',
    '1 tablespoon grated ginger', '1 tablespoon minced fresh ginger', '1 teaspoon ground cumin',
    '1 teaspoon cumin seeds'
  ],
  [
    '1 teaspoon dried basil', '1/4 cup fresh basil', '1 teaspoon dried thyme', '2 sprigs thyme'
  ],
  [
    '8 ounces milk', '1 cup milk', '1 cup whole milk', '1 cup buttermilk', '1 cup coconut milk',
    '1 cup sweetened condensed milk'
  ],
  [
    '4 ounces cheddar cheese, shredded', '1 cup shredded cheddar cheese', '1/4 cup grated parmesan',
    '1 ounce parmesan'
  ],
  [
    '1 lb 4 oz beef', '2 lbs beef', '8 oz beef', '1-2 lbs beef', '1 cup minus 1 tbsp sugar', '1 cup sugar'
  ],
  [
    '1 cup crushed ice', '1 cup ice water', '1 teaspoon crushed red pepper', '1 red pepper',
    '1 teaspoon black pepper', '1 teaspoon crushed peppercorns', '1 cup shredded coconut', '1 coconut',
    '1 cup crushed pineapple', '1 pineapple', '1 cup sliced almonds', '1 cup almonds', '2 small red potatoes',
    '2 cups shredded wheat', '1 cup warm water', '1 cup toasted sesame oil', '1 tablespoon sesame oil',
    '1 cup packed brown sugar', '1 cup medium shrimp', '1 cup melted chocolate'
  ],
  [
    '1 lemon', '2 tablespoons lemon juice', '1 teaspoon lemon zest', 'juice of 1 lemon', '1 cup chicken broth',
    '1 chicken', '2 chicken breasts', '4 boneless chicken breasts', '1 cup cream', '1 cup heavy cream',
    '1 cup sour cream', '4 ounces cream cheese'
  ],
  [
    '1 pint cherry tomatoes', '1 cup molasses', '1 glass wine', '1 cup olives', '1 tablespoon olive oil',
    '1 cup extra-virgin olive oil', '1 bunch parsley', '1 dozen eggs', '3 large eggs', '6 egg whites', '1 bass',
    '1 cup dried cranberries', 'salt and pepper', '1 teaspoon salt', 'kosher salt, to taste'
  ],
  [
    '1 chili', '1 cup chile', '1 cup peas', '1 cup black-eyed peas', '2 leaves sage', '1 clove', '2 cloves',
    '1 cup sliced bread', '1 cup minced ham', '1 tablespoon minced onion', '1 cup small pasta',
    '1 cup small shells', '1 cup medium salsa', '1 cup sliced cheese', '1 cup warm milk', '2 fresh sausages',
    '2 sausages', '1 pound fresh pasta', '1 pound pasta', '1 pound fresh mozzarella', '1 pound mozzarella',
    '1 pound fresh tuna', '1 can tuna', '1 pound fresh yeast', '1 package yeast', '1 cup ground almonds'
  ],
  // Amounts that were wrong or lost.
  [
    '1 and 1/2 cups milk', '1 cup milk', '1 cup milk (whole)', '1 cup milk (skim)', '1 heaping cup flour', 'two cups flour',
    '1 (1-pound) can beans', '1 (16-ounce) can beans', '1 14-ounce can black beans', '1 cup shredded fresh mozzarella',
    '1 cup mozzarella', '1 cup sugar and a pinch of salt'
  ]
];

exports.scenarioRecipes = function(site, lines) {
  return lines.map(function(line, i) {
    return { id: String(i + 1).padStart(2, '0'), ingredients: [recipeParser.parseIngredient(site, line)] };
  });
};

// A shorter form of a list, with one text for each item.
exports.summarize = function(list) {
  var amount = function(value) { return typeof value === 'number' ? value : value.min + ' to ' + value.max; };

  return Object.fromEntries(list.aisles.map(function(aisle) {
    return [aisle.aisle, aisle.items.map(function(item) {
      var amounts = item.amounts.map(function(quantity) {
        var size = quantity.size ? ' of ' + amount(quantity.size.amount) + ' ' + quantity.size.unit : '';
        return amount(quantity.amount) + ' ' + quantity.unit + size;
      });
      return [item.name, amounts.join(' + ') || 'no amount', item.notes.join('; ') || 'no notes', item.sources.join(' ')]
        .join(' | ');
    })];
  }));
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
