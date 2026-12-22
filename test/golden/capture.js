// Inputs and capture functions shared by the golden tests and regen.js.
//
// These run the build in dist/. `npm test` rebuilds it first.
var recipeParser = require('../../'),
    CategoryClassifier = require('../../dist/category-classifier'),
    fs = require('fs'),
    path = require('path'),
    util = require('../../dist/util'),
    log = require('../../dist/log'),
    _ = util._;

var normalize = exports.normalize = function(value) {
  return JSON.parse(JSON.stringify(value));
};

exports.read = function(name) {
  return fs.readFileSync(path.join(__dirname, name), 'utf8');
};

exports.readJson = function(name) {
  return JSON.parse(exports.read(name));
};

// Run fn with the parser log silenced.
var quietly = function(fn) {
  var muted = log.muted;
  log.muted = true;
  try {
    return fn();
  } finally {
    log.muted = muted;
  }
};

// Record the returned value, or the error type. The message is left out because
// its wording belongs to V8.
var attempt = function(fn) {
  try {
    return { value: fn() };
  } catch (e) {
    return { throws: e.name };
  }
};

//
// Food Network parser
//
exports.foodNetworkInputs = [
  '1 cup all-purpose flour',
  '2 1/2 cups whole milk',
  '1/2 teaspoon baking soda',
  '1 to 2 tablespoons olive oil',
  '2-3 large carrots, peeled and diced',
  '1.5 pounds ground beef',
  '3 (10-ounce) bags flat-leaf spinach, stems removed',
  '1 can (14 1/2 ounces) diced tomatoes, drained',
  '2 cans tomato sauce (8 ounces each)',
  '(10-ounce) bag frozen peas',
  'Salt',
  'table salt',
  'Kosher salt and freshly ground black pepper',
  '1/4 teaspoon black pepper, ground',
  '1 teaspoon white pepper (freshly ground)',
  '1 cup butter or margarine',
  '2 teaspoons black peppercorns (or cracked white peppercorns)',
  '3 ounces fresh strawberries (or thawed if frozen)',
  '1 medium clove garlic pressed through a garlic press or minced to paste',
  '2 cloves garlic, minced',
  '4 hard-cooked eggs whites and yolks separated and pressed through a fine sieve',
  '1 pound medium new potatoes boiled until tender and sliced thick',
  '1 tablespoon juice from 1 lemon',
  '2 lemons cut into wedges',
  '1 pound pork cut into 2 inch pieces',
  '1 tomato cut into a medium dice (peeling and seeding optional)',
  '1/4 cup flour plus extra for dusting',
  'All-purpose flour for work surface',
  '1 cup packed light brown sugar',
  '2 cups sifted cake flour',
  '1 cup coarsely chopped walnuts',
  '4 thin-sliced scallions',
  '1 cup blue cheese crumbled',
  '1 head romaine lettuce washed, dried, and shredded',
  '2 large eggs beaten lightly',
  '4 boneless, skinless chicken breasts (about 6 ounces each)',
  '1 (2-inch piece) fresh ginger, grated',
  '2 inch piece fresh ginger, peeled',
  'Vegetable cooking spray',
  'Crusty bread, for serving',
  'Lime wedges and sour cream, for serving',
  '1 cup chopped fresh cilantro leaves, about 1 bunch',
  '1\u20442 cup sugar',
  '1 pinch cayenne pepper, optional'
];

// FoodNetworkRecipeParser.adjustQtyDescriptionsDirections still reads the
// argument names the base parser used before it switched to plural lists, so
// parseIngredient throws on every input. Record that, plus each stage that does
// work. `adjusted` calls the hook with the names it expects, which is the only
// way to reach its replacement rules today.
exports.captureFoodNetwork = function(input) {
  return quietly(function() {
    var parser = recipeParser.getParser('fn');

    return normalize({
      input: input,
      parseIngredient: attempt(function() { return parser.parseIngredient(input); }),
      quantity: attempt(function() { return parser.getQuantity(input); }),
      measurement: attempt(function() { return parser.getMeasurement(input); }),
      descriptions: attempt(function() { return parser.getDescriptions(input); }),
      directions: attempt(function() { return parser.getDirectionsAndAlts(input); }),
      adjusted: attempt(function() {
        var measurementObj = parser.getMeasurement(input);
        var retval = parser.adjustQtyDescriptionsDirections({
          quantity: parser.getQuantity(input),
          measurementObj: measurementObj,
          descriptions: parser.getDescriptions(input).descriptions,
          directions: parser.getDirectionsAndAlts(input)
        });
        return { retval: retval, measurement: measurementObj.matched };
      })
    });
  });
};

//
// Category classifier. Each case is the list of descriptions of one recipe,
// which is how the scrapers call guessCategories.
//
exports.classifierInputs = [
  [],
  ['sugar'],
  ['heavy cream'],
  ['unknownium', 'xyzzy'],
  ['heavy cream', 'bittersweet chocolate', 'cocoa powder', 'light brown sugar'],
  ['ground beef', 'cumin', 'chili powder', 'tomatoes'],
  ['salmon', 'dill', 'lemon juice'],
  ['shrimp', 'cayenne', 'paprika', 'white wine'],
  ['active dry yeast', 'bread flour', 'honey', 'warm water'],
  ['carrots', 'celery', 'chicken stock', 'thyme', 'bay leaf'],
  ['romaine lettuce', 'Parmesan', 'anchovies', 'Worcestershire sauce'],
  ['cream cheese', 'sour cream', 'graham crackers', 'vanilla extract'],
  ['rum', 'lime juice', 'mint', 'ice'],
  ['soy sauce', 'ginger', 'sesame oil', 'rice wine vinegar', 'scallions'],
  ['potatoes', 'half-and-half', 'nutmeg'],
  ['bacon', 'eggs', 'cheddar cheese', 'chives'],
  ['black beans', 'jalapeno', 'cilantro', 'red onion'],
  ['apples', 'cinnamon', 'lemon juice', 'unsalted butter'],
  ['spaghetti', 'Parmesan', 'olive oil', 'basil', 'garlic'],
  ['Chicken Thighs', 'BUTTERMILK', 'Paprika'],
  ['honey', 'honey', 'honey'],
  ['pork shoulder', 'molasses', 'brown sugar', 'cider vinegar', 'dry mustard']
];

exports.captureCategories = function(descriptions) {
  return normalize({
    input: descriptions,
    categories: new CategoryClassifier().guessCategories(descriptions)
  });
};

//
// Hook order
//
exports.hookParsers = ['ci', 'se', 'fn'];

exports.hookInputs = [
  '1 cup all-purpose flour',
  '1 cup butter or margarine',
  'salt and pepper',
  '1/2 cup walnuts (toasted), chopped',
  '2 teaspoons black peppercorns (or cracked white peppercorns)',
  '3 ounces fresh strawberries (or thawed if frozen)',
  '10 ounce bag tortilla chips'
];

// The template method behind each event name in hooks.json. The names date from
// when the site parsers subscribed to Backbone events.
var hookMethods = exports.hookMethods = {
  'description:strip-parentheses': 'stripParentheses',
  'description:split-on-and': 'adjustAndSplit',
  'description:split-on-or': 'adjustOrSplit',
  'adjust:qty-desc-direc': 'adjustPieces'
};

// Trace each hook call: event name, arguments, and what the site parser returned.
// Values are copied at call time because hooks mutate arguments.
exports.captureHooks = function(parserName, input) {
  return quietly(function() {
    var parser = recipeParser.getParser(parserName),
        trace = [];

    _.each(hookMethods, function(name, event) {
      var method = parser[name];

      parser[name] = function() {
        var call = { event: event, args: normalize(_.toArray(arguments)) },
            retval;

        trace.push(call);
        retval = method.apply(parser, arguments);
        call.returned = normalize({ err: null, retval: retval });
        return retval;
      };
    });

    var result = attempt(function() { return parser.parseIngredient(input); });

    return normalize({
      parser: parserName,
      input: input,
      trace: trace,
      result: result
    });
  });
};

//
// MacGourmet exporter
//
exports.recipes = {
  full: {
    title: 'Chili & "Beans" <Best>',
    categories: [{ id: 12, name: 'Beans' }, { id: 34, name: 'Stews' }],
    course: { id: '5', name: 'Side Dish' },
    procedures: [
      { header: 'Prep', text: '  Soak   beans\n\n overnight. ', image: { src: 'http://example.com/a.jpg', data: 'UFJPQw==' } },
      { text: 'Simmer until tender.' },
      { header: 'Blank steps are dropped', text: '   ' }
    ],
    image: { src: 'http://example.com/main.jpg', data: 'TUFJTg==' },
    ingredients: [
      { quantity: '1 1/2', measurement: 'cups', description: 'dried beans', direction: 'soaked at 160 degrees F', alt: '3/4 pound' },
      { description: 'kosher salt' },
      { quantity: '1', measurement: 'can', description: 'tomatoes', alt: '14 1/2 ounces' },
      {
        description: 'Or',
        isDivider: true,
        ingredients: [
          { quantity: '2', measurement: 'tablespoons', description: 'butter', direction: 'melted' },
          { quantity: '2', measurement: 'tablespoons', description: 'olive oil' }
        ]
      },
      {
        description: 'Garnish',
        isDivider: true,
        ingredients: [
          { quantity: '1/4', measurement: 'cup', description: 'cilantro' },
          [{ description: 'lime' }, { description: 'sour cream' }]
        ]
      }
    ],
    tags: ['chili', 'winter'],
    notes: [
      { text: 'Keeps three days.' },
      { text: 'Freezes well.', order: 7, kind: 3, image: { src: 'http://example.com/n.jpg', data: 'Tk9URQ==' } }
    ],
    times: [
      { kind: 1, hours: 2, minutes: 30 },
      { kind: 2, hours: 0, minutes: 45 }
    ],
    publicationPage: 'http://example.com/print',
    parsedUrl: { protocol: 'http:', host: 'example.com', pathname: '/chili', search: '?x=1' },
    summaries: ['First.', 'Second.'],
    servings: 'Serves 4'
  },
  // Only what exportRecipe needs to avoid throwing.
  minimal: {
    title: 'Bare',
    ingredients: [],
    parsedUrl: {}
  }
};

exports.exportObject = function(name) {
  return recipeParser.getExporter('mgd')
    .exportRecipe(exports.recipes[name], 'Serious Eats');
};

// Run util.savePlistToFile with fs.writeFile stubbed, so nothing reaches disk.
// HOME is faked as well, so a missed stub could not write to the real Desktop.
exports.captureSavedPlist = function(name) {
  var writeFile = fs.writeFile,
      home = process.env.HOME,
      writes = [];

  fs.writeFile = function(file, data, options, callback) {
    writes.push({ file: file, data: data });
    callback(null);
  };
  process.env.HOME = '/nonexistent-home';
  try {
    util.savePlistToFile(exports.exportObject(name));
  } finally {
    fs.writeFile = writeFile;
    process.env.HOME = home;
  }
  return writes;
};
