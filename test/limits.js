import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var limits = require('../dist/sites/limits'),
    loadPage = require('../dist/sites/page').loadPage,
    gaps = require('./helpers/scrape-page').gaps,
    MAX_NODE_LENGTH = limits.MAX_NODE_LENGTH,
    MAX_SUMMARIES = limits.MAX_SUMMARIES,
    MAX_SUMMARY_LENGTH = limits.MAX_SUMMARY_LENGTH;

var extractor = function(name) {
  return require('../dist/sites/' + name + '/extractor').extract;
};

// Where each extractor reads a title and, except on Food Network, the summaries.
var sites = {
  'serious-eats': {
    title: ['<div class="hrecipe"><h1 class="fn">', '</h1></div>'],
    summary: '<div class="hrecipe"><div class="content-unit"><div class="summary">',
  },
  'food-network': {
    title: ['<div class="section title"><div class="title"><h1 itemprop="name">', '</h1></div></div>'],
  },
  'cooks-illustrated': {
    title: ['<div class="recipe content"><h2 itemprop="name">', '</h2></div>'],
    summary: '<div class="why"><div class="full">',
  },
};

describe('the tree of a page', function() {
  // The nodes in <p>, as their type and their text or attributes.
  var nodes = function(html) {
    return loadPage('<p>' + html + '</p>')('p')[0].children.map(function(node) {
      return [node.type, node.data || node.attribs];
    });
  };

  it('should have each node up to the limit, and no longer one', function() {
    var most = 'x'.repeat(MAX_NODE_LENGTH),
        value = most.slice(1); // The name of the attribute counts too.

    expect(nodes(most)).toStrictEqual([['text', most]]);
    expect(nodes(most + 'x')).toStrictEqual([]);
    expect(nodes('<!--' + most + '-->')).toStrictEqual([['comment', most]]);
    expect(nodes('<!--' + most + 'x-->')).toStrictEqual([]);
    expect(nodes('<?' + most.slice(1) + '>')).toStrictEqual([['directive', '?' + most.slice(1)]]);
    expect(nodes('<?' + most + '>')).toStrictEqual([]);
    expect(nodes('<i a="1" b="' + value + '" c>')).toStrictEqual([['tag', { a: '1', b: value, c: '' }]]);
    expect(nodes('<i a="1" b="' + value + 'x" c>')).toStrictEqual([['tag', { a: '1', c: '' }]]);
  });
});

describe('what is around a long attribute', function() {
  Object.keys(gaps).forEach(function(name) {
    it('should be read in the same way: ' + name, function() {
      var $ = loadPage('<p>Test</p>' + gaps[name]),
          isHidden = /^script, a slash|^a long name/.test(name);

      // Either no tag of the gap is an element, or the page is over a limit.
      expect($('div')).toHaveLength(0);
      expect($('p')).toHaveLength(isHidden ? 1 : 0);
    });
  });
});

Object.keys(sites).forEach(function(name) {
  var extract = extractor(name),
      site = sites[name],
      title = function(html) {
        return extract(site.title[0] + html + site.title[1]).title;
      };

  describe('the limits of one node: ' + name, function() {
    var long = 'x'.repeat(MAX_NODE_LENGTH);

    it('should read a text up to the limit, and leave out a longer one', function() {
      expect(title(long)).toBe(long);
      expect(title(long + 'x<b>y</b>Test')).toBe('Test');
      // The parser reports this text in parts.
      expect(title('a < ' + long + '</i>x<b>y</b>Test')).toBe('Test');
      expect(extract(site.title.join('Test') + long + 'x').title).toBe('Test');
    });

    it('should leave out a long comment, attribute, script or declaration', function() {
      [
        '<!--' + long + '-->',
        '<![CDATA[' + long + ']]>',
        '<?' + long + '>',
        '<!' + long + '>',
        '<i title="' + long + '">y</i>',
        "<i a='1' title='" + long + "' b>y</i>",
        '<i title=' + long + '>y</i>',
        '<i ' + long + 'x>y</i>',
        '<script>' + long + 'x</script>',
        '<style>' + long + 'x</style>',
      ].forEach(function(html) {
        expect(title('Te' + html + 'st'), html.slice(0, 20)).toBe('Test');
        expect(title(html + html + 'Test'), html.slice(0, 20)).toBe('Test');
      });
      expect(extract(site.title.join('Test') + '<!--' + long).title).toBe('Test');
    });

    it('should not make a tag of what is around a long comment', function() {
      expect(title('1 <<!--' + long + '-->b>Test')).toBe('1 <b>Test');
    });
  });

  if (!site.summary) return;

  describe('the summaries: ' + name, function() {
    var summaries = function(html) {
      return extract(site.summary + html).summaries;
    };

    it('should have the text only', function() {
      expect(summaries('<p>Mix <b title="no">1 1/2</b> cups<!-- no --><script>no</script><style>no</style><?no?> ' +
        '&amp;<br>heat to 200 degrees F.</p>')).toStrictEqual(['Mix 1½ cups &\nheat to 200°F.']);
    });

    it('should have a limit on their number', function() {
      expect(summaries('<p>a</p>'.repeat(MAX_SUMMARIES))).toHaveLength(MAX_SUMMARIES);
      expect(summaries('<p>a</p>'.repeat(MAX_SUMMARIES + 1))).toHaveLength(MAX_SUMMARIES);
      expect(summaries('<b><p>'.repeat(100) + 'a')).toStrictEqual(Array(MAX_SUMMARIES).fill('a'));
    });

    it('should have a limit on their length together', function() {
      var part = 'x'.repeat(MAX_SUMMARY_LENGTH * 0.4);

      expect(summaries(('<p>' + part + '</p>').repeat(4)))
        .toStrictEqual([part, part, part.slice(0, MAX_SUMMARY_LENGTH * 0.2)]);
    });
  });
});
