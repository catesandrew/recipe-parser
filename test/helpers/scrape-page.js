// Scrapes one hostile page with each scraper, and writes the CPU time and what was read as
// JSON. scrape-time.js runs this in its own process, which it can stop: a scrape that takes
// minutes blocks the timeout of a test.
//
// node test/helpers/scrape-page.js <page> [scaling]

const { budget } = require('./cpu-budget');
const recipeParser = require('../../dist/index.js');

const MEBIBYTE = 1024 * 1024;

const paragraph = {
  se: '<div class="hrecipe"><div class="content-unit"><div class="summary"><p>',
  fn: '<div class="ingredients"><ul><li itemprop="ingredients">1 egg</li><li>',
  ci: '<div class="why"><div class="full"><p>',
  generic:
    '<div itemscope itemtype="https://schema.org/Recipe"><b itemprop="name">Test</b><p itemprop="description">',
};

const nested = (id) => paragraph[id] + '<b><p>'.repeat(249);

const steps = (count) =>
  '<script type="application/ld+json">' +
  JSON.stringify({
    '@type': 'Recipe',
    name: 'Test',
    recipeIngredient: ['1 egg'],
    recipeInstructions: Array.from({ length: count }, () => ({
      '@type': 'HowToStep',
      text: 'word '.repeat(4000),
    })),
  }) +
  '</script>';

// If what is long were cut out of the HTML, a parser would read the rest in another way.
// `<script />` has no text, so the nested tags in the script would become elements.
const LONG = 'y'.repeat(2 * MEBIBYTE);
const hidden = (depth) => '<div>'.repeat(depth) + '<p>Hidden</p>';
const gaps = {
  'script, a slash and a long name': '<script /' + LONG + '>' + hidden(600),
  'script, a slash and a long name, 40,000 levels':
    '<script /' + LONG + '>' + hidden(40_000),
  'script, a slash and a long value':
    '<script /a="' + LONG + '">' + hidden(40_000),
  'a long name before a value': '<a ' + LONG + '="' + hidden(600) + '">',
  // The nested tags in these are elements, so the page is over a limit.
  'script, a long name and a slash':
    '<script ' + LONG + '/></script>' + hidden(600),
  'a long value and a slash': '<a x=' + LONG + '/>' + hidden(600),
  'a slash and a long value': '<a / x=' + LONG + '>' + hidden(600),
  'a long value before =': '<a x="' + LONG + '"="' + hidden(600) + '">',
  'a long value before a quote':
    "<a x='" + LONG + "'\"" + hidden(600) + '">',
};

// Where the 2014 markup of each site has an ingredient line.
const line = {
  se: '<div class="hrecipe"><div class="content-unit"><div class="ingredients"><ul><li><span>',
  fn: '<div class="ingredients"><ul><li itemprop="ingredients">',
  ci: '<div class="ingredients"><ul><li itemprop="ingredients">',
  generic: '<p>',
};
const seSteps =
  '<div class="hrecipe"><div class="procedure"><ol class="instructions"><li>';
const ciSteps =
  '<div class="instructions"><ol><li itemprop="recipeInstructions"><div>';
const asides = '<div class="asides"><div class="aside">';

// These took from 4 seconds to minutes, or more than 1 GB of memory. The scrapers find no
// summary in them.
const repeated = {
  'an ingredient line of 1 MB of (': (id) => line[id] + '('.repeat(1_000_000),
  'an ingredient line of 100,000 ()': (id) => line[id] + '() '.repeat(100_000),
  'a caption of 3.6 MB in 1000 notes': () =>
    asides + '<p>' + ('ab '.repeat(300_000) + '<i></i>').repeat(4) + '</p>' +
    '<div class="page-item"></div>'.repeat(990),
  'a heading of 1 MB in 1000 notes': () =>
    asides + '<h4>' + 'ab '.repeat(340_000) + '</h4></div>' +
    '<div class="aside"><div class="page-item"></div></div>'.repeat(990),
  'a header of 1 MB in 900 directions': () =>
    seSteps + '<div class="procedure-text"><strong>' + 'aB1 '.repeat(250_000) +
    '</strong><p>x</p></div>' + '<div class="procedure-text"></div>'.repeat(900),
  '100,000 spaces after a colon': () =>
    seSteps + '<div class="procedure-text"><strong>H</strong><p>H:' +
    '&#32;'.repeat(100_000) + 'a<br>b',
  '100,000 spaces after a number': () =>
    ciSteps + '1.' + '&#32;'.repeat(100_000) + 'a<br>b',
  'a tag with 1.9 million attributes': (id) =>
    line[id].slice(0, -1) + ' ' +
    Array.from({ length: 1_900_000 }, (_, i) => i.toString(36)).join(' ') + '>',
};

// Each page has a size, which `scaling` divides by 4.
const pages = {
  'one paragraph of 100 KB': [100_000, (n, id) => paragraph[id] + 'word '.repeat(n / 5)],
  'one paragraph of 200 KB': [200_000, (n, id) => paragraph[id] + 'word '.repeat(n / 5)],
  'a word of 200 KB': [200_000, (n, id) => paragraph[id] + 'x'.repeat(n)],
  'a comment of 1 MB': [MEBIBYTE, (n, id) => paragraph[id] + 'Test<!--' + 'x'.repeat(n) + '-->'],
  'nested, a comment of 1 MB': [MEBIBYTE, (n, id) => nested(id) + '<!--' + 'x'.repeat(n) + '-->'],
  'nested, a comment of 10 MB': [10 * MEBIBYTE - 3000, (n, id) => nested(id) + '<!--' + 'x'.repeat(n) + '-->'],
  'nested, a comment of entities': [9_000_000, (n, id) => nested(id) + '<!--' + '&#x41; '.repeat(n / 7) + '-->'],
  'nested, an attribute of 9 MB': [9 * MEBIBYTE, (n, id) => nested(id) + '<i title="' + 'x'.repeat(n) + '">'],
  'nested, an attribute of entities': [9_000_000, (n, id) => nested(id) + '<i title="' + '&amp;amp; '.repeat(n / 10) + '">'],
  'nested, an attribute of fractions': [9_000_000, (n, id) => nested(id) + '<i title="' + '1/2 degrees F '.repeat(n / 14) + '">'],
  'nested, attributes below the limit': [9_000_000, (n, id) => nested(id) + ('<i title="' + '&amp;amp; '.repeat(n / 90) + '"></i>').repeat(9)],
  'nested, a script of 9 MB': [9 * MEBIBYTE, (n, id) => nested(id) + '<script>' + 'x'.repeat(n) + '</script>'],
  'nested, a declaration of 9 MB': [9 * MEBIBYTE, (n, id) => nested(id) + '<?' + 'x'.repeat(n) + '>'],
  '48 steps of 20,000 characters': [48, steps],
};

// The backgrounds of an image that `ci` reads.
const backgrounds = {
  '1,000,000 parentheses': '('.repeat(1_000_000),
  '1,000,000 commas': ','.repeat(1_000_000),
  '100,001 quotes': '"'.repeat(100_001),
  '100,000 quotes and another one': '""'.repeat(50_000) + "'",
  '60 quotes and another one': '""'.repeat(30) + "'",
  'a quote, parentheses and commas': '"' + '(,'.repeat(50_000),
};
for (const [name, value] of Object.entries(backgrounds)) {
  pages['an image style of ' + name] = [
    1,
    () =>
      '<div class="recipe-image"><div class="image" style="background: ' +
      value.replaceAll('"', '&quot;') +
      '">x</div></div>',
  ];
}
for (const [name, gap] of Object.entries(gaps)) {
  pages[name] = [1, (n, id) => paragraph[id] + 'Test</p>' + gap];
}

for (const [name, create] of Object.entries(repeated)) {
  pages[name] = [1, (n, id) => create(id)];
}

async function scrape(id, html) {
  const start = process.cpuUsage();
  const [recipe] = await recipeParser
    .getScraper(id)
    .scrape('https://example.com/a', recipeParser.getParser(id), {
      fetch: async () => new Response(html),
    });
  const { user, system } = process.cpuUsage(start);
  return { recipe, ms: (user + system) / 1000 };
}

async function fastest(id, html) {
  const times = [];
  for (let i = 0; i < 3; i++) times.push((await scrape(id, html)).ms);
  return Math.min(...times);
}

async function main([page, scaling]) {
  const [size, create] = pages[page];
  const result = {};
  const slowness = budget(1);

  for (const id of ['se', 'fn', 'ci', 'generic']) {
    const html = create(size, id);
    if (scaling) {
      result[id] = {
        ms: await fastest(id, html),
        quarter: await fastest(id, create(size / 4, id)),
      };
      continue;
    }
    const { recipe, ms } = await scrape(id, html);
    result[id] = {
      ms,
      slowness,
      found: Boolean(recipe),
      title: recipe?.title,
      image: recipe?.image,
      summaries: recipe?.summaries?.map((text) => text.length),
      procedures: recipe?.procedures?.map(({ text }) => text.length),
      ingredients: recipe?.ingredients.length,
    };
  }
  // The most memory that the process used, in KiB.
  const rss = process.resourceUsage().maxRSS;
  process.stdout.write(JSON.stringify({ result, rss }));
}

if (require.main === module) main(process.argv.slice(2));

module.exports = {
  pages: Object.keys(pages),
  repeated: Object.keys(repeated),
  gaps,
};
