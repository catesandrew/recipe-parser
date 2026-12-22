import { createRequire } from 'node:module';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

var execFileSync = require('child_process').execFileSync,
    fs = require('fs'),
    os = require('os'),
    path = require('path'),
    PassThrough = require('stream').PassThrough,
    log = require('../dist/log'),
    fixtures = require('../dist/util/fixtures'),
    createConfirm = require('../dist/cli/confirm').createConfirm,
    nodeArguments = require('../dist/cli/launch').nodeArguments,
    run = require('../dist/cli/program').run;

var root = path.join(import.meta.dirname, '..'),
    pageUrl = 'http://example.com/recipe';

var fixture = function(name) {
  return fs.readFileSync(path.join(root, 'test', 'fixtures', name + '.html'), 'utf8');
};

// Run the CLI with every effect replaced, so nothing is fetched or written.
// `answers` are the replies to its questions.
var runWith = async function(args, options) {
  var calls = { fetched: [], plists: [], outputs: [], saved: [], justSaved: [], opened: [], questions: [], closed: 0 },
      answers = (options.answers || []).slice();

  await run(args, {
    fetch: async function(url) {
      calls.fetched.push(url);
      return options.respond(url);
    },
    createConfirm: function() {
      return Object.assign(async function(question) {
        calls.questions.push(question);
        return answers.shift();
      }, { close: function() { calls.closed++; } });
    },
    savePlist: async function(recipe, file, overwrite) {
      calls.plists.push(recipe);
      calls.outputs.push([file, overwrite]);
    },
    checkFixture: options.checkFixture || function() { return true; },
    saveIngredients: function(items, file) { calls.saved.push([items, file]); },
    saveJustIngredients: function(items, file) { calls.justSaved.push([items, file]); },
    openInBrowser: function(url) { calls.opened.push(url); }
  });
  return calls;
};

var respond = function(url) {
  return url === pageUrl ?
    new Response(fixture('serious-eats')) :
    new Response('IMG');
};

describe('scrub-recipe program', function() {
  beforeAll(function() {
    log.muted = true;
    vi.spyOn(console, 'log').mockImplementation(function() {});
    vi.spyOn(console, 'error').mockImplementation(function() {});
  });
  afterAll(function() {
    log.muted = false;
    vi.restoreAllMocks();
  });

  it('should export a recipe with its images, and save nothing else', async function() {
    var calls = await runWith(['--url', pageUrl], { respond: respond });

    expect(calls.fetched).toStrictEqual([
      pageUrl,
      'http://example.com/images/chili.jpg?w=500&h=300',
      'http://example.com/images/step-1.jpg'
    ]);
    expect(calls.plists).toHaveLength(1);
    expect(calls.plists[0].NAME).toBe('Skillet Chicken & Tortilla Chili');
    expect(calls.plists[0].SOURCE).toBe('Serious Eats');
    expect(calls.plists[0].IMAGE).toBe(Buffer.from('IMG').toString('base64'));
    expect([calls.saved, calls.justSaved, calls.questions, calls.opened]).toStrictEqual([[], [], [], []]);
  });

  it('should export a page of any site with -P generic', async function() {
    var calls = await runWith(['-u', pageUrl, '-P', 'generic'], {
      respond: function(url) {
        return new Response(url === pageUrl ? fixture('jsonld/bare-object') : 'IMG');
      }
    });

    expect(calls.fetched).toStrictEqual([pageUrl, 'https://img.example.com/soup.jpg']);
    expect(calls.plists[0].NAME).toBe('Lemon Lentil Soup');
    expect(calls.plists[0].SOURCE).toBe('example.com');
  });

  it('should reject, and export nothing, when a page has no recipe', async function() {
    var plists = [];

    await expect(run(['-u', pageUrl, '-P', 'generic'], {
      fetch: async function() { return new Response(fixture('jsonld/no-recipe')); },
      savePlist: function(recipe) { plists.push(recipe); }
    })).rejects.toThrow('has no schema.org Recipe');
    expect(plists).toStrictEqual([]);
  });

  it('should save the ingredients only with --save', async function() {
    var calls = await runWith(['-u', pageUrl, '-s'], { respond: respond });

    expect(calls.saved).toHaveLength(1);
    expect(calls.saved[0][0][0].saveIngredients).toHaveLength(7);
    expect(calls.saved[0][1]).toBe(path.join(root, 'test', 'data', 'serious-eats.js'));
    expect(calls.justSaved).toStrictEqual([]);
  });

  it('should fail before fetching when the fixture cannot be updated', async function() {
    var fetched = [];

    await expect(runWith(['-u', pageUrl, '-s'], {
      respond: function(url) { fetched.push(url); return respond(url); },
      checkFixture: function() { throw new Error('is not writable'); }
    })).rejects.toThrow('is not writable');
    expect(fetched).toStrictEqual([]);
  });

  it('should still export, and warn, when there is no fixture to save to', async function() {
    var warn = vi.spyOn(log, 'warn'),
        calls = await runWith(['-u', pageUrl, '-s', '-P', 'fn'], {
          respond: function(url) {
            return new Response(url === pageUrl ? fixture('food-network') : 'IMG');
          },
          // Food Network has no fixture in test/data/.
          checkFixture: fixtures.checkFixture
        });

    expect(calls.plists).toHaveLength(1);
    expect(calls.saved).toStrictEqual([]);
    expect(warn).toHaveBeenCalledWith(expect.stringMatching(/not saved: .*food-network\.js does not exist/));
  });

  it('should export before it saves', async function() {
    var order = [];

    await expect(run(['-u', pageUrl, '-s'], {
      fetch: async function(url) { return respond(url); },
      checkFixture: function() { return true; },
      savePlist: function() { order.push('export'); },
      saveIngredients: function() { order.push('save'); throw new Error('disk full'); }
    })).rejects.toThrow('disk full');
    expect(order).toStrictEqual(['export', 'save']);
  });

  it('should save each confirmed ingredient with --ingredients', async function() {
    var calls = await runWith(['-u', pageUrl, '-i'], {
      respond: respond,
      answers: [false, true, false, true, false, false, false]
    });

    expect(calls.questions).toHaveLength(7);
    expect(calls.closed).toBe(1);
    expect(calls.saved).toStrictEqual([]);
    expect(calls.justSaved.map(function(call) { return call[0]; })).toStrictEqual([
      [{ '2 tablespoons vegetable oil, divided':
        { quantity: '2', measurement: 'tablespoons', description: 'vegetable oil', direction: 'divided' } }],
      // An 'Or' group is saved in a list.
      [{ '1/2 cup sour cream or Mexican crema': [{
        description: 'Or',
        isDivider: true,
        ingredients: [
          { quantity: '1/2', measurement: 'cup', description: 'sour cream' },
          { quantity: '1/2', measurement: 'cup', description: 'Mexican crema' }
        ]
      }] }]
    ]);
  });

  it('should still export when an image cannot be downloaded', async function() {
    var calls = await runWith(['-u', pageUrl], {
      respond: function(url) {
        return url === pageUrl ? respond(url) : new Response('', { status: 500 });
      }
    });

    expect(calls.plists).toHaveLength(1);
    expect(calls.plists[0]).not.toHaveProperty('IMAGE');
  });

  it('should reject, and export nothing, when the page cannot be fetched', async function() {
    var plists = [];

    await expect(run(['-u', pageUrl], {
      fetch: async function() { return new Response('', { status: 500 }); },
      savePlist: function(recipe) { plists.push(recipe); }
    })).rejects.toThrow('returned status 500');
    expect(plists).toStrictEqual([]);
  });

  it('should skip failed pages and stop on no with --loop', async function() {
    var calls = await runWith(['--loop', '-P', 'ci'], {
      respond: function(url) {
        if (url.includes('recipe-112')) { return new Response('', { status: 404 }); }
        return new Response(url.includes('/recipe-') ? fixture('cooks-illustrated') : 'IMG');
      },
      answers: [true, false]
    });

    expect(calls.fetched.filter(function(url) { return url.includes('/recipe-'); })).toStrictEqual([
      'http://mako.dev/cooksillustrated/recipes/recipe-112.html',
      'http://mako.dev/cooksillustrated/recipes/recipe-113.html',
      'http://mako.dev/cooksillustrated/recipes/recipe-114.html'
    ]);
    expect(calls.plists).toHaveLength(2);
    // The second page replaces the file of the first.
    expect(calls.outputs).toStrictEqual([[undefined, false], [undefined, true]]);
    expect(calls.opened).toHaveLength(4);
    expect(calls.opened[1]).toBe('http://mako.dev/cooksillustrated/recipes/recipe-113.html');
    expect(calls.closed).toBe(1);
  });
});

describe('fixtures', function() {
  var dir;

  beforeAll(function() { dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recipe-parser-')); });
  afterAll(function() { fs.rmSync(dir, { recursive: true, force: true }); });

  it('should tell whether a fixture exists, and reject one it cannot use', function() {
    var good = path.join(dir, 'good.js'),
        readOnly = path.join(dir, 'read-only.js'),
        noList = path.join(dir, 'no-list.js');

    fs.writeFileSync(good, 'module.exports = [];');
    fs.writeFileSync(readOnly, 'module.exports = [];', { mode: 0o444 });
    fs.writeFileSync(noList, 'module.exports = {};');

    expect(fixtures.checkFixture(path.join(dir, 'missing.js'))).toBe(false);
    expect(fixtures.checkFixture(good)).toBe(true);
    expect(function() { fixtures.checkFixture(readOnly); }).toThrow('is not writable');
    expect(function() { fixtures.checkFixture(noList); }).toThrow('has no list');
  });

  it('should add ingredients to a fixture', function() {
    var file = path.join(dir, 'saved.js');

    fs.writeFileSync(file, 'module.exports = [1];');
    fixtures.saveIngredients([{ saveIngredients: [2] }, {}], file);
    fixtures.saveJustIngredients([3], file);

    expect(fs.readFileSync(file, 'utf8')).toBe('module.exports = [\n  1,\n  2,\n  3\n];');
    expect(fs.readdirSync(dir).filter(function(name) { return name.endsWith('.tmp'); })).toStrictEqual([]);
  });

  it('should leave the fixture whole when a write fails', function() {
    var file = path.join(dir, 'whole.js'),
        writeFileSync = fs.writeFileSync;

    fs.writeFileSync(file, 'module.exports = [1];');
    // Like a full disk: part of the file is written.
    fs.writeFileSync = function(name, data) {
      writeFileSync(name, data.slice(0, 5));
      throw new Error('disk full');
    };
    try {
      expect(function() { fixtures.saveJustIngredients([2], file); }).toThrow('disk full');
    } finally {
      fs.writeFileSync = writeFileSync;
    }

    expect(fs.readFileSync(file, 'utf8')).toBe('module.exports = [1];');
    expect(fs.readdirSync(dir).filter(function(name) { return name.endsWith('.tmp'); })).toStrictEqual([]);
  });
});

describe('scrub-recipe confirm', function() {
  it('should ask again, and use the default for blank lines and at the end', async function() {
    var input = new PassThrough(),
        output = new PassThrough(),
        confirm = createConfirm(input, output),
        answers = [];

    input.end('maybe\nYES\nn\n\n');
    for (var i = 0; i < 4; i++) { answers.push(await confirm('Save?', true)); }
    confirm.close();

    expect(answers).toStrictEqual([true, false, true, true]);
    expect(output.read().toString().match(/Must respond/g)).toHaveLength(1);
  });
});

describe('scrub-recipe launcher', { timeout: 20000 }, function() {
  it('should pass node flags to node and the rest to the script', function() {
    expect(nodeArguments(['-d', '--url', 'x', '--debug-brk=9230', '-gc', '--trace-warnings'], 'script'))
      .toStrictEqual(['--trace-warnings', '--expose-gc', '--inspect-brk=9230', 'script', '-d', '--url', 'x']);
  });

  it('should list the parsers and exporters', function() {
    var bin = path.join(root, 'bin', 'scrub-recipe'),
        list = function(flag) {
          return execFileSync(process.execPath, [bin, flag], { encoding: 'utf8' })
            .match(/\S+ - \S.*/g);
        };

    expect(list('--parsers')).toStrictEqual([
      'se - seriouseats.com',
      'fn - foodnetwork.com',
      'ci - cooksillustrated.com',
      'atk - americastestkitchen.com',
      'cc - cookscountry.com',
      'generic - any site with a schema.org Recipe'
    ]);
    expect(list('--exporters')).toStrictEqual(['mgd - MacGourmet Deluxe']);
  });
});
