import { keyOf } from '../shopping/shopping-list';

/**
 * Two names of one product. The first one is canonical, so it is never the second of
 * another pair. Names of similar products, such as `flour` and `all-purpose flour`, do
 * not belong here. Neither do names that also mean something else, such as `coriander`,
 * which is a spice too.
 */
export const aliases: readonly (readonly [string, string])[] = [
  ['all-purpose flour', 'plain flour'],
  ['arugula', 'rocket'],
  ['baking soda', 'bicarbonate of soda'],
  ['basil', 'basil leaves'],
  ['beet', 'beetroot'],
  ['bell pepper', 'capsicum'],
  ['canola oil', 'rapeseed oil'],
  ['celery root', 'celeriac'],
  ['cheddar cheese', 'cheddar'],
  ['chicken', 'whole chicken'],
  ['chickpea', 'garbanzo bean'],
  ['cilantro', 'cilantro leaves'],
  ['cilantro', 'coriander leaves'],
  ['cornstarch', 'cornflour'],
  ['eggplant', 'aubergine'],
  ['fava bean', 'broad bean'],
  ['garlic', 'garlic clove'],
  ['golden raisin', 'sultana'],
  ['ground beef', 'beef mince'],
  ['hazelnut', 'filbert'],
  ['heavy cream', 'heavy whipping cream'],
  ['jalapeno', 'jalapeno pepper'],
  ['ketchup', 'catsup'],
  ['lima bean', 'butter bean'],
  ['mint', 'mint leaves'],
  ['mozzarella cheese', 'mozzarella'],
  ['navy bean', 'haricot bean'],
  ['parmesan cheese', 'parmesan'],
  ['parsley', 'parsley leaves'],
  ['powdered sugar', "confectioners' sugar"],
  ['powdered sugar', 'icing sugar'],
  ['romaine lettuce', 'cos lettuce'],
  ['romaine lettuce', 'romaine'],
  ['rutabaga', 'swede'],
  ['scallion', 'green onion'],
  ['scallion', 'spring onion'],
  ['self-rising flour', 'self-raising flour'],
  ['shrimp', 'prawn'],
  ['skim milk', 'nonfat milk'],
  ['snow pea', 'mangetout'],
  ['soy sauce', 'soya sauce'],
  ['superfine sugar', 'caster sugar'],
  ['whole wheat flour', 'wholemeal flour'],
  ['yogurt', 'yoghurt'],
  ['zucchini', 'courgette'],
];

/**
 * What the parsers make of names that start with `to`, which they read as the `to` of a
 * range: `2 tomatoes` has the description `matoes`.
 */
export const cutNames: readonly (readonly [string, string])[] = [
  ['tofu', 'fu'],
  ['tomatillo', 'matillo'],
  ['tomato', 'mato'],
  ['tortilla', 'rtilla'],
];

const canonicalKeys: ReadonlyMap<string, string> = new Map(
  [...aliases, ...cutNames].map(([name, alias]) => [keyOf(alias), keyOf(name)]),
);

/** The key of the shopping list, but the same one for all names of a product. */
export function productKey(name: string): string {
  const key = keyOf(name);
  return canonicalKeys.get(key) ?? key;
}
