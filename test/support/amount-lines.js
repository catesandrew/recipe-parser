// Lines with amounts, for a comparison with the parser from before src/parsing/amounts.ts.
// Each one has the text that the old parser must read in the same way: the line itself, or
// for a line with a clear new amount, that amount as `1 1/2` or `1000`.

// The new shapes, and how the old parser reads them.
var targeted = [
      ['1\u00bd', '1 1/2'], ['1 \u00bd', '1 1/2'], ['\u00bd', '1/2'], ['2\u00bc', '2 1/4'], ['10\u215e', '10 7/8'],
      ['1-1/2', '1 1/2'], ['2-3/4', '2 3/4'], ['1-\u00bd', '1 1/2'], ['1 and 1/2', '1 1/2'], ['1 and \u00bd', '1 1/2'],
      ['1,000', '1000'], ['1,250.5', '1250.5'], ['12,000', '12000'],
      ['1\u00bd-2', '1 1/2-2'], ['1 to 1\u00bd', '1 to 1 1/2'], ['\u00bd to \u00be', '1/2 to 3/4'],
      ['1-1/2 to 2-1/2', '1 1/2 to 2 1/2'], ['1,000 to 1,500', '1000 to 1500'], ['1 to 1 and 1/2', '1 to 1 1/2']
    ],
    // Amounts that stay as they are.
    others = [
      '1', '2', '1/2', '1 1/2', '1.5', '1-2', '1 to 2', '1/2-1', '1-3/2', '1 and 3/2', '0-1/2', '1,5', '1,50', '0,500', '1,0000',
      '1,000,5', '1234,567', '\u00bd2', '\u00bd/3', '\u00bd\u00bc', '1-1/2/3', '1-1/2 1', '1 2/', 'x1\u00bd', 'some 1\u00bd'
    ],
    // What makes a size of the amount, or is not clear.
    unsafe = [
      '-inch', ' -inch', '-inch pieces', '-inch piece', '-inch cubes', '-inch-thick', ' inch', ' inches', ' inch pieces',
      ' inch-thick', ' in', '"', '" piece', '" pieces', '" cubes', "'", '-foot', ' foot-long', ' feet', '-cm', ' cm', ' cm-thick', ' mm',
      '-pound', '-lb', ' pound-size', '-ounce', '-ounce package', ' ounce package', ' oz can', '-oz', '-quart', '-cup', '-g', '-thick',
      '-bone-in', ' piece', ' pieces', ' cubes', ' slices', ' strips', ' chunks', ' (14-ounce) cans', ' (2-inch) pieces', ' 14-ounce cans',
      ' 2%', ' x 2', ' to-go', ' or 2 cups', ' and 2 cups', ' plus 1 cup', ', about 2 cups', '%', '.', ' + 1 cup', '*'
    ],
    safe = [
      '', ' cups', ' cup', ' tablespoons', ' tsp', ' pounds', ' pound', ' lb', ' ounces', ' oz', ' grams', ' g', ' quarts', ' cloves',
      ' cans', ' (14-ounce) cans', ' large', ' heaping cups', ' pinches'
    ],
    foods = [
      'ginger', 'lobster', 'beef', 'hot dogs', 'milk', 'hard-boiled eggs', 'bone-in chicken breasts', 'half-and-half',
      'sun-dried tomatoes', 'skin-on salmon', 'thick-cut bacon', 'long-grain rice', 'low-fat yogurt', 'limes', 'steaks'
    ],
    tails = ['', '', '', ', chopped', ', cut into 1\u00bd-inch pieces', ' (about 1\u00bd-inch)', ', 1-1/2" thick', ' or 1 lime', ' and salt'],
    // The amount is read after these.
    starts = ['', '', '', 'about ', '2 cups sugar and ', '1 cup cream or ', 'salt, ', ' '],
    // The lines of the review that found the sizes.
    handAmounts = ['1\u00bd', '1 1/2', '1-1/2', '\u00bd', '2', '1 and 1/2', '1,000', '1.5'],
    handNames = [
      'sun-dried tomatoes','half-and-half','cups low-fat milk','skin-on chicken thighs','cups all-purpose flour','-inch piece ginger','-inch cubes beef','(14-ounce) cans beans','-pound lobster','pound pork loin','hard-boiled eggs','bone-in chicken breasts','long-grain rice','thick-cut bacon slices','wide-mouth jars','foot-long hot dogs','inch-thick steaks','-inch pieces ginger',' inch pieces ginger','-inch-thick steaks'],
    handLines = [
      '1,000 Island dressing', 'about 1,000 Islands dressing', '1,000 island dressing', '2,000 Calorie bars', '1,000-calorie bars',
      '1 cup milk or 1,000 Island dressing', '1 to 1,000 Island dressings',
      '1 and 1.5/2 cups milk', '1 and 1/2.5 cups milk', '1 or 1.5/2 cups milk', '2 1/2 and 1.5/2 cups milk',
      'milk or 1 and 1/2.5 cups cream', '1 and 1 1.5/2 cups milk', '1 and about 1.5/2 cups milk',
      '1 (15-oz) and 1.5/2 cups milk', '1/2 - and 1.5/2 cups milk', '2and 1.5/2 cups milk',
      '1\u00bd long-stemmed artichokes',
      '\u00bd thick-skinned orange',
      '2 \u00bd-inch pieces ginger',
      '2 1\u00bd-inch-thick steaks',
      '2 1/2-inch pieces ginger',
      '1 \u00bd-inch piece ginger',
      '1 1/2-inch piece ginger',
      '2 1/2 inch pieces ginger',
      '1\u00bd to 2-inch piece ginger',
      '1\u00bd-2-inch piece ginger',
      '\u00bd-to-1-pound lobsters',
      '\u00bd g-force powder',
      '1\u00bd to-go cups',
      '1\u00bd-ounce package yeast',
      '1\u00bd -inch piece ginger',
      '1\u00bd" piece ginger',
      '1-1/2" pieces ginger',
      '1\u00bd inches ginger',
      '1\u00bd-quart pot',
      '1\u00bd pound-cakes',
      '1\u00bd ounce-weight dark chocolate',
      '1\u00bd inch-long carrots',
      '1\u00bd or 2-pound chicken',
      '1\u00bd oz-ball mozzarella',
      '2 cups half-and-half, 1,000 g',
      '1 to 1\u00bd cups low-fat milk',
      '1\u00bd\u20132 cups half-and-half',
      '1 cup sun-dried tomatoes, cut into 1\u00bd-inch pieces',
      '1 (1\u00bd-inch) piece ginger',
      '3 1-inch pieces ginger',
      '1\u00bd T-bone steaks',
      '1\u00bd 5-ounce cans tuna',
      '1\u00bd (5-ounce) cans tuna',
      '1\u00bd 7-up',
      '1\u00bd 2% milk',
      '1\u00bd all-beef hot dogs',
      '\u00bd extra-large egg',
      '1-1/2 to 2-inch pieces ginger',
      '1\u00bd cm-thick slices bread',
      '2-1/2 pound chicken',
      '2-1/2-pound chicken'
    ];

// `count` lines that are the same for a seed, as [line, text for the old parser].
exports.generate = function(count, seed) {
  var pick = function(list) {
    seed = (Math.imul(seed, 1103515245) + 12345) >>> 0;
    return list[Math.floor(seed / 4294967296 * list.length)];
  };

  return Array.from({ length: count }, function() {
    var start = pick(starts), kind = pick(['safe', 'unsafe', 'unsafe', 'other']),
        amount = kind === 'other' ? pick(others) : pick(targeted),
        size = kind === 'unsafe' ? pick(unsafe) : pick(safe),
        end = size + (/^$|[^ -]$/.test(size) ? ' ' : '') + pick(foods) + pick(tails);

    // The parentheses are not a word.
    if (kind === 'safe' && !size.includes('(')) { return [start + amount[0] + end, start + amount[1] + end]; }
    amount = Array.isArray(amount) ? amount[0] : amount;
    return [start + amount + end, start + amount + end];
  });
};

// The names that are not a size, so that the amount before them is clear.
var clearName = /^(?!foot|inch)[a-z]/,
    clearLines = {
      '1\u00bd long-stemmed artichokes': '1 1/2 long-stemmed artichokes',
      '\u00bd thick-skinned orange': '1/2 thick-skinned orange',
      '2 cups half-and-half, 1,000 g': '2 cups half-and-half, 1000 g',
      '1 to 1\u00bd cups low-fat milk': '1 to 1 1/2 cups low-fat milk',
      '1\u00bd\u20132 cups half-and-half': '1 1/2\u20132 cups half-and-half',
      '1\u00bd T-bone steaks': '1 1/2 T-bone steaks',
      '1\u00bd all-beef hot dogs': '1 1/2 all-beef hot dogs',
      '\u00bd extra-large egg': '1/2 extra-large egg',
      '2-1/2 pound chicken': '2 1/2 pound chicken'
    };

// Also as [line, text for the old parser].
exports.hand = handAmounts.flatMap(function(amount) {
  var plain = (targeted.find(function(row) { return row[0] === amount; }) || [amount, amount])[1];

  return handNames.map(function(name) {
    var end = (/^[- ]/.test(name) ? '' : ' ') + name;
    return [amount + end, (clearName.test(name) ? plain : amount) + end];
  });
}).concat(handLines.map(function(line) { return [line, clearLines[line] || line]; }));

exports.sizes = ['1\u00bd', '1 \u00bd', '\u00bd', '1-1/2', '1 and 1/2', '1 and \u00bd', '1,000'].flatMap(function(amount) {
  return unsafe.slice(0, 44).flatMap(function(size) {
    return ['ginger', 'lobster', 'beef', 'hot dogs'].map(function(food) { return amount + size + ' ' + food; });
  });
});

exports.COUNT = 200000;
exports.SEED = 7;
exports.BLOCK = 100;
exports.SITES = ['ci', 'se', 'fn'];

function hash(text) {
  return require('crypto').createHash('sha256').update(text).digest('hex').slice(0, 8);
}

// A hash of the results of each block of generated lines, for each site. `side` is 0 for the
// lines, and 1 for the texts for the old parser.
exports.hashBlocks = function(library, side) {
  var lines = exports.generate(exports.COUNT, exports.SEED);

  return exports.SITES.map(function(site) {
    var hashes = [];
    for (var i = 0; i < lines.length; i += exports.BLOCK) {
      hashes.push(hash(lines.slice(i, i + exports.BLOCK).map(function(row) {
        return JSON.stringify(library.parseIngredient(site, row[side]));
      }).join('\n')));
    }
    return hashes.join('');
  });
};

function namesIn(value) {
  if (Array.isArray(value)) { return value.flatMap(namesIn); }
  if (!value || typeof value !== 'object') { return []; }
  return (typeof value.name === 'string' ? [value.name] : []).concat(Object.values(value).flatMap(namesIn));
}

// The amounts of a line, the names on its shopping list, and the score of its recipe for
// somebody who has the foods in `have`, which are those names by default.
exports.follow = function(library, site, line, have) {
  var parsed = [].concat(library.parseIngredient(site, line)),
      recipe = { title: 'Dinner', ingredients: parsed },
      names = namesIn(library.buildShoppingList([recipe])),
      // The whole line, because the amount of a part can depend on the part before it.
      normalized = [library.normalizeIngredient(library.parseIngredient(site, line))].flat().flatMap(function(item) {
        return item.ingredients || item;
      });

  return {
    amounts: normalized.map(function(item) {
      var value = item.normalized || {};
      return value.uncertain ? 'uncertain' : JSON.stringify([value.amount, value.unit]);
    }),
    names: names,
    scores: library.recommend(have || names, [recipe]).map(function(found) { return found.score; })
  };
};
