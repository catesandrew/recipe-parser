import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var fs = require('fs'),
    path = require('path'),
    cpu = require('./helpers/cpu-budget'),
    extract = require('../dist/sites/jsonld/extractor').extract,
    limits = require('../dist/sites/jsonld/limits'),
    values = require('../dist/sites/jsonld/values');

// Offline only. Every page in fixtures/jsonld/ is synthetic.

var read = function(name) {
  return fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'jsonld', name + '.html'), 'utf8');
};

var block = function(json) {
  return '<script type="application/ld+json">' + (typeof json === 'string' ? json : JSON.stringify(json)) + '</script>';
};

// A page with a recipe that has these fields.
var recipe = function(fields) {
  return block(Object.assign({ '@type': 'Recipe', name: 'Test' }, fields));
};

// The fields that a fixture is about.
var expected = {
  'bare-object': {
    title: 'Lemon Lentil Soup',
    authors: ['Pat Example'],
    datePublished: '2024-03-05T08:00:00+00:00',
    servings: '4 servings',
    image: 'https://img.example.com/soup.jpg',
    summaries: ['A bright weeknight soup.'],
    procedures: [{ text: 'Warm the oil.' }, { text: 'Simmer the lentils for 1 hour.' }, { text: 'Season and serve.' }],
    prepTime: { text: 'PT10M', minutes: 10 },
    cookTime: { text: 'PT1H10M', minutes: 70 },
    totalTime: { text: 'PT1H20M', minutes: 80 },
    categories: ['Soup'],
    cuisines: ['Mediterranean'],
    keywords: ['lentils', 'lemon', 'weeknight']
  },
  'array-root': {
    title: 'Oat Bars',
    authors: ['Pat Example', 'Sam Sample'],
    servings: '12 bars',
    image: '/images/bars-1x1.jpg',
    procedures: [{ text: 'Line a pan.' }, { text: 'Mix everything.' }, { text: 'Chill for 2 hours.' }],
    categories: ['Snack', 'Dessert'],
    cuisines: ['American', 'British'],
    keywords: ['oats', 'no bake']
  },
  'graph-yoast': {
    title: 'Skillet Pie',
    authors: ['Jo Placeholder'],
    servings: '6',
    image: 'https://example.com/pie.jpg',
    procedures: [
      { text: 'Brown the beef in a large skillet.' },
      { text: 'Top with the potatoes and bake.', header: 'Bake it', image: 'https://example.com/step-2.jpg' }
    ]
  },
  'article-nested': {
    title: 'Bean Dip',
    procedures: [{ text: 'Blend until smooth.' }]
  },
  'main-entity-of-page': {
    title: 'Iced Tea',
    servings: '8',
    image: undefined,
    procedures: [{ text: 'Steep the tea.' }]
  },
  'howto-sections': {
    ingredients: [
      { heading: 'For the cake' }, { text: '2 cups flour' }, { text: '1 cup sugar' },
      { heading: 'For the frosting' }, { text: '1/2 cup butter or margarine' }
    ],
    procedures: [
      { text: 'Mix the batter.', header: 'Cake' },
      { text: 'Bake for 30 minutes. Rotate the pan once.' },
      { text: 'Beat the butter.', header: 'Frosting' }
    ]
  },
  'item-list': {
    ingredients: [{ text: '3 cups flour' }, { text: '1 teaspoon salt' }],
    procedures: [{ text: 'Knead.' }, { text: 'Grill.' }]
  },
  'durations': {
    prepTime: { text: 'P0Y0M0DT0H35M0.000S', minutes: 35 },
    cookTime: undefined,
    totalTime: { text: 'P1DT2H30M', minutes: 1590 }
  },
  'image-object': {
    authors: ['Pat Example'],
    image: '//cdn.example.com/salad.jpg?w=1200&h=800'
  },
  'entities': {
    title: 'Mac & Cheese – Grandma\'s',
    summaries: ['Creamy & quick.', 'Serves a crowd.'],
    ingredients: [{ text: '1 1/2 cups macaroni' }, { text: '½ cup milk' }, { text: '8 oz cheddar (shredded)' }],
    procedures: [{ text: 'Boil at 212°F.' }, { text: 'Stir in the cheese slowly.' }]
  },
  'plugin-full': {
    datePublished: '2023-11-20',
    servings: '10 servings',
    video: 'https://video.example.com/granola.mp4',
    nutrition: { servingSize: '1 cup', calories: '320 kcal', proteinContent: '8 g', sodiumContent: '95' },
    rating: { value: 4.8, count: 126 },
    procedures: [{ text: 'Step one text.' }, { text: 'Bake until golden.' }]
  },
  'malformed-then-valid': {
    title: 'Rice Pudding',
    ingredients: [{ text: '1 cup rice' }, { text: '4 cups milk' }],
    procedures: [{ text: 'Simmer gently.' }]
  },
  'related-cards': {
    title: 'Main Stew',
    ingredients: [{ text: '2 pounds beef' }]
  },
  'microdata': {
    title: 'Corn & Bean Salad',
    authors: ['Pat Example'],
    datePublished: '2015-06-01',
    servings: '6 servings',
    image: '/img/salad.jpg',
    ingredients: [{ text: '2 cups corn' }, { text: '1 can black beans, drained' }],
    procedures: [{ text: 'Drain the beans.' }, { text: 'Toss everything.' }],
    totalTime: { text: 'PT25M', minutes: 25 },
    categories: ['Salads'],
    nutrition: { calories: '210 calories' },
    rating: { value: 4.5, count: 12 }
  }
};

describe('schema.org extractor', function() {
  Object.keys(expected).forEach(function(name) {
    it('should extract ' + name, function() {
      var page = extract(read(name));

      Object.keys(expected[name]).forEach(function(field) {
        expect(page[field], field).toStrictEqual(expected[name][field]);
      });
    });
  });

  it('should return undefined without a recipe', function() {
    [read('no-recipe'), '', 'text', block('null'), block('"Recipe"'), block('[]'), block('{'), block({ '@type': 'Recipe' }),
      block({ name: 'No type' }), '<script type="application/ld+json">{"@type":"Recipe","name":"No end"}'
    ].forEach(function(html) {
      expect(extract(html), html).toBe(undefined);
    });
  });

  describe('shapes', function() {
    var json = JSON.stringify({ '@type': 'Recipe', name: 'Test' }),
        script = function(type, content) { return '<script type=' + type + '>' + content + '</script>'; };

    var pages = {
      'a type that is an http address': block({ '@type': 'http://schema.org/Recipe', name: 'Test' }),
      'a type that is an https address in a list': block({ '@type': ['Thing', 'https://schema.org/Recipe'], name: 'Test' }),
      'a script type with a charset': script('"application/ld+json; charset=utf-8"', json),
      'a script type in capitals without quotes': script('APPLICATION/LD+JSON', json),
      'a CDATA section': block('<![CDATA[' + json + ']]>'),
      'a CDATA section in comments': block('/*<![CDATA[*/\n' + json + '\n/*]]>*/'),
      'nested arrays': block([[null, [{ '@type': 'WebSite' }]], [[{ '@type': 'Recipe', name: 'Test' }]]]),
      'a graph': block({ '@graph': [{ '@type': 'WebSite', name: 'Site' }, { '@type': 'Recipe', name: 'Test' }] }),
      'a graph in an array': block([{ '@graph': [{ '@type': 'Recipe', name: 'Test' }] }])
    };
    Object.keys(pages).forEach(function(name) {
      it('should read ' + name, function() {
        expect(extract(pages[name]).title).toBe('Test');
      });
    });

    [
      ['a yield that is a number', { recipeYield: 4 }, 'servings', '4'],
      ['a yield that is an array', { recipeYield: ['4', '4 bowls'] }, 'servings', '4 bowls'],
      ['a yield that is an array of numbers', { recipeYield: [6] }, 'servings', '6'],
      ['an image that is a string', { image: 'https://example.com/a.jpg' }, 'image', 'https://example.com/a.jpg'],
      ['keywords in an array', { keywords: ['a', ' b ', ''] }, 'keywords', ['a', 'b']],
      ['steps in one string', { recipeInstructions: 'Mix.\nBake.' }, 'procedures', [{ text: 'Mix.' }, { text: 'Bake.' }]],
      ['steps in an array of strings', { recipeInstructions: ['Mix.', 'Bake.'] }, 'procedures', [{ text: 'Mix.' }, { text: 'Bake.' }]],
      ['steps in sections', { recipeInstructions: [
        { '@type': 'HowToSection', name: 'Cake', itemListElement: [{ '@type': 'HowToStep', text: 'Mix.' }, 'Bake.'] },
        { '@type': 'HowToStep', text: 'Serve.' }
      ] }, 'procedures', [{ text: 'Mix.', header: 'Cake' }, { text: 'Bake.' }, { text: 'Serve.' }]]
    ].forEach(function(test) {
      it('should read ' + test[0], function() {
        expect(extract(recipe(test[1]))[test[2]]).toStrictEqual(test[3]);
      });
    });
  });

  it('should add what another block says about the same recipe', function() {
    var rating = { '@id': '#soup', name: 'Other', aggregateRating: { ratingValue: 4.5, reviewCount: 12 } },
        soup = { '@type': 'Recipe', '@id': '#soup', name: 'Soup' },
        read = function() { return extract(Array.from(arguments, function(node) { return block(JSON.stringify(node)); }).join('')); };

    [read(soup, rating), read(rating, soup)].forEach(function(page) {
      expect(page.title).toBe('Soup');
      expect(page.rating).toStrictEqual({ value: 4.5, count: 12 });
    });
    expect(read(soup, Object.assign({}, rating, { '@id': '#pie' })).rating).toBe(undefined);
    // A node with a type of its own is something else.
    expect(read(soup, Object.assign({ '@type': 'Product' }, rating)).rating).toBe(undefined);
  });

  it('should leave out numbers that are not finite', function() {
    ['1e999', '-1e999', '[1e999]', '{"value":1e999}'].forEach(function(number) {
      var page = extract(block('{"@type":"Recipe","name":"Test","recipeYield":' + number + ',"keywords":[' + number + '],' +
        '"aggregateRating":{"ratingValue":' + number + '}}'));

      expect(page.servings, number).toBe(undefined);
      expect(page.keywords, number).toStrictEqual([]);
      expect(page.rating, number).toBe(undefined);
    });
  });

  it('should ignore microdata when there is JSON-LD', function() {
    expect(extract(recipe({}) + read('microdata')).title).toBe('Test');
  });

  it('should keep the steps of a list with bad items', function() {
    var page = extract(recipe({ recipeInstructions: [null, 3, true, {}, [], 'Step 1: Mix.', { '@type': 'HowToStep' }, '2. Bake.'] }));

    expect(page.procedures).toStrictEqual([{ text: 'Mix.' }, { text: 'Bake.' }]);
  });

  it('should accept only a date without markup', function() {
    expect(extract(recipe({ datePublished: 'March 5, 2024' })).datePublished).toBe('March 5, 2024');
    expect(extract(recipe({ datePublished: '2024<img src=x onerror=alert(1) ' })).datePublished).toBe(undefined);
  });

  it('should not read a heading named Or, which the exporter uses for alternatives', function() {
    expect(extract(recipe({ recipeIngredient: ['Or:', 'Sauce:'] })).ingredients)
      .toStrictEqual([{ text: 'Or:' }, { heading: 'Sauce' }]);
  });
});

// The timeout is above the guard, so that a slow page fails with the time that it took.
describe('schema.org extractor with hostile input', { timeout: 60000 }, function() {
  // Only a guard against catastrophic work: each page takes well under a second, also on
  // a slow machine. It is CPU time in ms, which other processes hardly change. Where a limit bounds the work, the tests check what was read instead.
  var guard = cpu.budget(10000),
      timed = function(html) {
        var page = cpu.timed(function() { return extract(html); });
        expect(page.ms).toBeLessThan(guard);
        return page.result;
      },
      anyValues = [null, true, false, 0, -1, 1e308, '', ' ', 'text', '<b>', '&#xFFFFFFF;', '\u0000', [], [[]], [[['x']]], [null],
        {}, { '@id': 'x' }, { '@list': 5 }, { '@value': {} }, { name: [] }, { name: { name: 'x' } }, { url: 5 },
        { itemListElement: 5 }, { item: { item: {} } }, { '@type': 'HowToStep', text: [] }, { '@type': [5, null] }];
  var fields = ['@type', '@id', 'name', 'headline', 'author', 'datePublished', 'recipeYield', 'yield', 'image', 'video',
    'description', 'recipeIngredient', 'ingredients', 'recipeInstructions', 'prepTime', 'cookTime', 'totalTime',
    'recipeCategory', 'recipeCuisine', 'keywords', 'nutrition', 'aggregateRating'];

  it('should accept any type in any field', function() {
    fields.forEach(function(field) {
      anyValues.forEach(function(value) {
        var node = { '@type': 'Recipe', name: 'Test', recipeIngredient: ['1 egg'] };
        node[field] = value;
        var page = extract(block(node));
        // Only another type, or no content, makes it no recipe.
        if (field !== '@type') { expect(page, field).toBeTypeOf('object'); }
      });
    });
  });

  it('should not throw on random JSON, whole or cut', function() {
    var seed = 11,
        random = function(max) {
          seed = (seed * 16807) % 2147483647;
          return seed % max;
        },
        generate = function(depth) {
          var kind = random(depth > 5 ? 1 : 4), node = {}, i;
          if (kind === 0) { return anyValues[random(anyValues.length)]; }
          if (kind === 1) { return Array.from({ length: random(4) }, function() { return generate(depth + 1); }); }
          if (random(2)) { node['@type'] = ['Recipe', 'HowToSection', 'HowToStep', 'ItemList'][random(4)]; }
          for (i = random(8); i > 0; i--) { node[fields[random(fields.length)]] = generate(depth + 1); }
          if (random(3) === 0) { node.itemListElement = generate(depth + 1); }
          return node;
        };

    for (var i = 0; i < 2000; i++) {
      var json = JSON.stringify(generate(0));
      extract(block(json));
      expect(extract(block(json.slice(0, -1 - random(json.length)) + '{'))).toBe(undefined);
    }
  });

  it('should not pollute a prototype', function() {
    var evil = '{"@type":"Recipe","name":"Evil","__proto__":{"polluted":1,"image":"x"},' +
          '"constructor":{"prototype":{"polluted":1}},"nutrition":{"__proto__":{"polluted":1,"calories":"1"}},' +
          '"author":{"@id":"__proto__"},"recipeIngredient":["__proto__","constructor"],"keywords":"__proto__"}',
        microdata = '<div itemscope itemtype="http://schema.org/Recipe"><b itemprop="name">Evil</b>' +
          '<div itemprop="__proto__" itemscope><b itemprop="polluted">1</b></div><b itemprop="constructor">1</b></div>',
        page = extract(block(evil));

    expect(page.title).toBe('Evil');
    expect(page.image).toBe(undefined);
    expect(page.nutrition).toBe(undefined);
    expect(page.ingredients).toStrictEqual([{ text: '__proto__' }, { text: 'constructor' }]);
    expect(extract(microdata).title).toBe('Evil');
    expect({}.polluted).toBe(undefined);
    expect(Object.keys(Object.prototype)).toStrictEqual([]);
  });

  it('should stop at the depth limit', function() {
    var nest = function(open, inner, close, depth) { return open.repeat(depth) + inner + close.repeat(depth); },
        inner = '{"@type":"Recipe","name":"Deep"}';

    expect(timed(block(nest('[', inner, ']', limits.MAX_DEPTH - 1))).title).toBe('Deep');
    expect(timed(block(nest('[', inner, ']', limits.MAX_DEPTH)))).toBe(undefined);
    expect(timed(block(nest('{"a":', inner, '}', 10000)))).toBe(undefined);
    expect(timed(block('['.repeat(900000)))).toBe(undefined);

    var steps = '{"@type":"Recipe","name":"Deep","recipeInstructions":' +
      nest('{"itemListElement":[', '"Mix."', ']}', 10000) + '}';
    expect(timed(block(steps)).procedures).toStrictEqual([]);
  });

  it('should follow references that form a cycle once', function() {
    var page = timed(block({ '@graph': [
      { '@type': 'Recipe', '@id': 'r', name: 'Loop', author: { '@id': 'a' }, image: { '@id': 'r' }, isPartOf: { '@id': 'r' },
        recipeInstructions: [{ '@id': 'r' }] },
      { '@id': 'a', '@type': 'Person', name: 'Ann', author: { '@id': 'r' }, image: { '@id': 'a' } }
    ] }));

    expect(page.title).toBe('Loop');
    expect(page.authors).toStrictEqual(['Ann']);
    expect(page.image).toBe(undefined);
  });

  it('should limit the text that references to a large node add', function() {
    var name = '&amp;'.repeat(4000),
        page = timed(block({ '@graph': [
          { '@id': 'a', name: name },
          { '@type': 'Recipe', name: 'Test', author: Array(999).fill({ '@id': 'a' }) }
        ] }));

    expect(page.authors.length).toBeGreaterThan(1);
    expect(page.authors.length * name.length).toBeLessThanOrEqual(limits.MAX_EXPANDED_CHARS);
  });

  describe('references from many recipes', function() {
    // The authors of a recipe that comes after `count` cards with a reference to `node`.
    // It has none if the cards used up a limit of the page.
    var authorsAfter = function(count, field, node) {
      var card = { '@type': 'Recipe', name: 'Card' };
      card[field] = { '@id': 'a' };
      return timed(block({ '@graph': [
        Object.assign({ '@id': 'a' }, node),
        { '@id': 'b', name: 'Ann' },
        Array(Math.ceil(count / 2)).fill(card),
        Array(Math.floor(count / 2)).fill(card),
        [{ '@type': 'Recipe', name: 'Last', recipeIngredient: ['1 egg'], author: { '@id': 'b' } }]
      ] })).authors;
    };

    it('should be limited in number', function() {
      expect(authorsAfter(limits.MAX_REFERENCES - 1, 'author', { name: 'x' })).toStrictEqual(['Ann']);
      expect(authorsAfter(limits.MAX_REFERENCES, 'author', { name: 'x' })).toStrictEqual([]);
    });

    [
      ['a long name', 'author', { name: '&amp;'.repeat(4000) }],
      // A page of 938 kB, which took 18 s.
      ['a list of long texts', 'nutrition', { calories: Array(200).fill('&amp;'.repeat(870)) }],
      ['a list of blank addresses', 'image', { url: Array(200).fill('&#32;'.repeat(800)) }],
      ['a long list of numbers', 'aggregateRating', { ratingValue: Array(200000).fill(1) }]
    ].forEach(function(test) {
      it('should be limited in size, for ' + test[0], function() {
        expect(authorsAfter(1, test[1], test[2])).toStrictEqual(['Ann']);
        expect(authorsAfter(990, test[1], test[2])).toStrictEqual([]);
      });
    });
  });

  it('should read a list no further than its first text', function() {
    var unread = { get name() { throw new Error('was read'); } };

    expect(values.firstText(['', { name: 'x' }, unread])).toBe('x');
  });

  it('should follow a reference to a node with very deep nesting', function() {
    var page = timed(block('{"@graph":[{"@id":"a","name":"Ann","x":' + '['.repeat(400000) + ']'.repeat(400000) +
      '},{"@type":"Recipe","name":"Test","author":{"@id":"a"}}]}'));

    expect(page.authors).toStrictEqual(['Ann']);
  });

  it('should limit lists and texts', function() {
    var page = timed(recipe({
      description: 'a'.repeat(500000),
      recipeIngredient: Array(20000).fill('1 egg'),
      recipeInstructions: Array(20000).fill('Mix.'),
      image: 'https://example.com/' + 'a'.repeat(limits.MAX_URL_LENGTH)
    }));

    expect(page.summaries[0]).toHaveLength(limits.MAX_TEXT_LENGTH);
    expect(page.ingredients).toHaveLength(limits.MAX_INGREDIENTS);
    expect(page.procedures).toHaveLength(limits.MAX_ARRAY_LENGTH);
    expect(page.image).toBe(undefined);
  });

  it('should skip a block over the limit, and read the next', function() {
    expect(timed(recipe({ description: 'a'.repeat(5000000) }) + recipe({ name: 'Next' })).title).toBe('Next');
    expect(timed(block('{}').repeat(limits.MAX_BLOCKS) + recipe({}))).toBe(undefined);
  });

  it('should take little time on hostile HTML', function() {
    expect(timed('<div>'.repeat(1000000) + recipe({})).title).toBe('Test');
    ['<script', '<!--', '<script type="application/ld+json">', '<script type="application/ld+json">{</script>'].forEach(function(part) {
      expect(timed(part.repeat(100000)), part).toBe(undefined);
    });
    [' ', '<', '&', '"', '\\', ']]>'].forEach(function(part) {
      timed(block(part.repeat(300000)));
      timed(recipe({ name: part.repeat(300000) }));
    });

    var item = '<div itemscope itemtype="http://schema.org/Recipe" itemprop="author">';
    timed(item.repeat(10000) + 'x');
    // The text of each element holds all the elements after it. Without the limit on
    // nodes, each of them would give a keyword.
    var keywords = timed(item + '<b itemprop="name">x</b>' + '<b itemprop="keywords">'.repeat(10000) + 'x').keywords;
    expect(keywords.length).toBeGreaterThan(1);
    expect(keywords.length).toBeLessThan(limits.MAX_NODES / 5000);
    expect(timed(item + '<b itemprop="name">x</b>' + '<i>'.repeat(limits.MAX_NODES))).toBe(undefined);
  });
});
