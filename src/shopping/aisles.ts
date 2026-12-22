import CategoryClassifier from '../category-classifier';
import { nameWords, shorten } from './names';

/** The aisles, in the order of a shopping list. */
export const aisles = [
  'Produce',
  'Bakery',
  'Meat',
  'Seafood',
  'Dairy',
  'Frozen',
  'Pantry and Baking',
  'Canned',
  'Condiments',
  'Spices',
  'Beverages',
  'Other',
] as const;

/** A part of a grocery store. */
export type Aisle = (typeof aisles)[number];

const herbs =
  'basil, chive, cilantro, dill, marjoram, mint, parsley, rosemary, sage, tarragon, thyme';

// The keywords of each aisle. The keyword with the most words wins, and then the last
// one in the name: `garlic powder` is not garlic, and `chicken stock` is not chicken.
const keywords: Record<Exclude<Aisle, 'Other'>, string> = {
  Produce: `${herbs}, apple, apricot, artichoke, arugula, asparagus, avocado, banana, banana pepper,
    beet, bell pepper, berry, blackberry, blueberry, bok choy, broccoli, brussels
    sprout, cabbage, cantaloupe, carrot, cauliflower, celery, chard, cherry, chile,
    chile pepper, chili, chili pepper, chilies, clementine, collard, coriander leaf,
    corn, cranberry, cremini, cucumber, curry leaf, eggplant, endive, fennel, fig, garlic, garlic
    clove, ginger, grape, grapefruit, green bean, green pepper, habanero, habanero
    pepper, hot pepper, jalapeno, jalapeno pepper, kale, kiwi, leek, lemon, lemon juice, lemongrass,
    lettuce, lime, lime juice, mango, melon, mushroom, mustard green, nectarine, okra, onion, orange, orange pepper,
    parsnip, pea, peach, pear, pimiento, pimiento pepper, pineapple, plum, poblano, poblano pepper, pomegranate,
    potato, pumpkin, radicchio, radish, raspberry, red pepper, rhubarb, roasted pepper, rutabaga,
    scallion, serrano, serrano pepper, shallot, shiitake, spinach, sprout, squash,
    strawberry, sweet pepper, sweet potato, tofu, tomatillo, tomato, turnip, vegetable pepper, watercress,
    watermelon, yam, yellow pepper, zest, zucchini`,
  Bakery: `bagel, baguette, bread, brioche, bun, ciabatta, croissant, english muffin,
    hamburger bun, hot dog bun, hot dog roll,
    naan, pita, roll, tortilla`,
  Meat: `bacon, beef, brisket, chicken, chorizo, duck, ham, hot dog, lamb, meatloaf mix,
    pancetta, pepperoni, pork, prosciutto, salami, sausage, sirloin, steak, turkey,
    veal, venison`,
  Seafood: `anchovy, bass, catfish, clam, cod, crab, fish, flounder, halibut, lobster,
    mussel, octopus, oyster, salmon, salmon steak, scallop, shrimp, snapper, sole,
    squid, swordfish, swordfish steak, tilapia, trout, tuna, tuna steak`,
  Dairy: `butter, buttermilk, cheddar, cheese, cream, creme fraiche, egg, egg white,
    egg yolk, feta, ghee, gorgonzola, gruyere, half and half, kefir, margarine,
    mascarpone, milk, mozzarella, parmesan, parmigiano reggiano, pecorino, ricotta,
    yogurt`,
  Frozen: 'ice, ice cream, phyllo, phyllo dough, puff pastry, sherbet, sorbet',
  'Pantry and Baking': `almond, almond flour, baking powder, baking soda, barley, bean,
    bread crumb, breadcrumb, bulgur, cashew, chickpea, chip, chocolate, chocolate chip, cocoa,
    cocoa powder, coconut, corn syrup, cornmeal, cornstarch, couscous, cracker, cream of
    tartar, extract, dried apricot, dried cherry, dried cranberry, dried fig, dried fruit,
    fettuccine, flour, gelatin, grits, hazelnut, honey, lard, lentil, linguine,
    macaroni, marshmallow, molasses, noodle, nut, oat, oatmeal, orzo, panko, pasta,
    peanut, pecan, penne, pine nut, pistachio, polenta, popcorn, powdered milk, quinoa,
    raisin, rice, semolina, sesame seed, shortening, spaghetti, split pea, sugar, syrup,
    tapioca, vanilla, vanilla extract, walnut, wheat berry, yeast`,
  Canned: `bouillon, broth, chopped tomato, coconut cream, coconut milk, condensed milk, crushed
    pineapple, crushed tomato, diced green chile, diced tomato, evaporated milk, peeled
    tomato, pumpkin puree, soup, stock, tomato paste, tomato puree, tomato sauce, water
    chestnut`,
  Condiments: `almond butter, apple butter, apple cider vinegar, caper, chile paste, chili paste, cooking spray, curry paste, dressing,
    horseradish, hot pepper sauce, jam, jelly, ketchup, marmalade, mayonnaise, mirin, miso, mustard, oil,
    olive, peanut butter, pickle, relish, salsa, sauce, sriracha, tahini, vinegar`,
  Spices: `${herbs.replace(/\w+/g, 'dried $&')}, allspice, allspice berry, anise, bay
    leaf, caraway, cardamom, cayenne, celery seed, chile flake, chile powder, chili flake, chili
    powder, cinnamon, clove, coriander, cumin, curry, curry powder, dried minced onion, dried onion, dry mustard, fennel seed,
    garlic powder, garlic salt, ginger powder, granulated garlic, ground chili, ground ginger, ground mustard, ground red pepper, juniper
    berry, mustard powder, mustard seed, nutmeg, onion flake, onion powder, oregano,
    paprika, powdered ginger, pepper, pepper flake, peppercorn, pie spice, poppy seed, crushed red pepper, saffron, salt, seasoning, spice,
    star anise, turmeric`,
  Beverages: `apple cider, beer, bourbon, brandy, champagne, club soda, coconut water,
    coffee, cognac, espresso, gin, ginger ale, juice, rum, sake, sherry, soda, tea,
    tequila, vermouth, vodka, water, whiskey, wine`,
};

// The keys are words as `nameWords` gives them.
const aislesByKeyword = new Map<string, Aisle>(
  aisles.flatMap((aisle) =>
    aisle === 'Other'
      ? []
      : keywords[aisle]
          .split(',')
          .map((keyword): [string, Aisle] => [
            nameWords(keyword).join(' '),
            aisle,
          ]),
  ),
);

const maxKeywordWords = Math.max(
  ...[...aislesByKeyword.keys()].map((keyword) => keyword.split(' ').length),
);

// The classifier guesses the categories of a recipe, not an aisle. Only the categories
// that name a food say where to find an ingredient. `Desserts` does not.
const aislesByCategory: ReadonlyMap<string, Aisle> = new Map([
  ['Fruit', 'Produce'],
  ['Potatoes', 'Produce'],
  ['Squashes', 'Produce'],
  ['Vegetable', 'Produce'],
  ['Breads', 'Bakery'],
  ['Beef', 'Meat'],
  ['Chicken', 'Meat'],
  ['Duck', 'Meat'],
  ['Ham', 'Meat'],
  ['Lamb', 'Meat'],
  ['Pork', 'Meat'],
  ['Poultry', 'Meat'],
  ['Fish', 'Seafood'],
  ['Seafood', 'Seafood'],
  ['Cheese', 'Dairy'],
  ['Eggs', 'Dairy'],
  ['Beans', 'Pantry and Baking'],
  ['Grains', 'Pantry and Baking'],
  ['Nuts', 'Pantry and Baking'],
  ['Oats', 'Pantry and Baking'],
  ['Pasta', 'Pantry and Baking'],
  ['Rices', 'Pantry and Baking'],
  ['Condiments', 'Condiments'],
  ['Seasonings', 'Spices'],
  ['Spice Rubs', 'Spices'],
  ['Beverages', 'Beverages'],
  ['Mixed Drinks', 'Beverages'],
]);

function lookUp(words: readonly string[]): Aisle | undefined {
  const longest = Math.min(words.length, maxKeywordWords);
  for (let length = longest; length > 0; length--) {
    for (let start = words.length - length; start >= 0; start--) {
      const aisle = aislesByKeyword.get(
        words.slice(start, start + length).join(' '),
      );
      if (aisle) return aisle;
    }
  }
  return undefined;
}

function classify(name: string): Aisle {
  // A single vote gives no category when more than 3 share the top score. The best guess
  // is enough here, so let this ingredient vote twice.
  const guesses = new CategoryClassifier().guessCategories([name, name]);
  return aislesByCategory.get(guesses.at(0)?.id ?? '') ?? 'Other';
}

// What is also sold in a can, but elsewhere without one.
const freshOrDry: ReadonlySet<Aisle | undefined> = new Set([
  undefined,
  'Produce',
  'Meat',
  'Seafood',
  'Pantry and Baking',
]);

// What follows only describes the food: 'oil' in 'tuna in oil', 'chiles' in 'tomatoes with
// green chiles'.
const description = / (?:in|with) /i;
const canLiquid =
  /^ in (?:[a-z-]+ ){0,3}(?:adobo|brine|juice|oil|sauce|syrup|water)\b/i;

/**
 * Find the aisle of an ingredient. `isCanned` tells that it is bought in cans, and so does
 * the word `canned` or a liquid, as in `tuna in oil`. Only the first 200 characters of the
 * name count, up to ` in ` or ` with `.
 */
export function findAisle(fullName: string, isCanned = false): Aisle {
  const short = shorten(fullName);
  if (/\bfrozen\b/i.test(short)) return 'Frozen';

  const end = description.exec(short)?.index ?? short.length;
  const name = short.slice(0, end);
  const inCan =
    isCanned || /\bcanned\b/i.test(name) || canLiquid.test(short.slice(end));

  const aisle = lookUp(nameWords(name));
  if (inCan && freshOrDry.has(aisle)) return 'Canned';
  return aisle ?? classify(name);
}
