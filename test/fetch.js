import { createRequire } from 'node:module';
import { describe, expect, it, vi } from 'vitest';

const require = createRequire(import.meta.url);

var fs = require('fs'),
    path = require('path'),
    recipeParser = require('../'),
    fetchUtil = require('../dist/util/fetch'),
    images = require('../dist/util/images');

var pageUrl = 'http://example.com/recipe';

var respondWith = function(body, headers) {
  return async function() { return new Response(body, { headers: headers }); };
};

describe('fetchBytes', function() {
  it('should return the bytes and the content type', async function() {
    expect(await fetchUtil.fetchBytes(pageUrl, { fetch: respondWith('abc', { 'content-type': 'text/x' }) }))
      .toStrictEqual({ bytes: Buffer.from('abc'), contentType: 'text/x' });
    expect((await fetchUtil.fetchBytes(pageUrl, { fetch: respondWith(null) })).bytes).toHaveLength(0);
  });

  it('should only fetch http and https URLs', async function() {
    var fetch = vi.fn(respondWith('abc'));

    for (var url of ['file:///etc/hosts', 'data:text/html,x', 'ftp://example.com/', '/recipe', '']) {
      await expect(fetchUtil.fetchBytes(url, { fetch: fetch })).rejects.toThrow('is not an http or https URL');
    }
    expect(fetch).not.toHaveBeenCalled();
    await fetchUtil.fetchBytes('HTTPS://example.com/', { fetch: fetch });
    expect(fetch).toHaveBeenCalledTimes(1);
  });

  it('should stop reading a body that is too large', async function() {
    var pulled = 0,
        cancelled = false,
        endless = function() {
          return new ReadableStream({
            pull: function(controller) { pulled++; controller.enqueue(new Uint8Array(4)); },
            cancel: function() { cancelled = true; }
          });
        };

    await expect(fetchUtil.fetchBytes(pageUrl, { fetch: respondWith(endless()), maxBytes: 10 }))
      .rejects.toThrow('is larger than 10 bytes');
    expect(cancelled).toBe(true);
    expect(pulled).toBeLessThan(6);
    expect((await fetchUtil.fetchBytes(pageUrl, { fetch: respondWith('0123456789'), maxBytes: 10 })).bytes)
      .toHaveLength(10);
  });

  it('should limit pages to 10 MiB and images to 20 MiB', async function() {
    var mebibytes = function(count) { return respondWith(new Uint8Array(count * 1024 * 1024)); };

    await expect(fetchUtil.fetchBytes(pageUrl, { fetch: mebibytes(11) })).rejects.toThrow('is larger than');
    expect(await images.downloadImage(pageUrl, { fetch: mebibytes(11) })).toMatch(/^AAAA/);
    await expect(images.downloadImage(pageUrl, { fetch: mebibytes(21) })).rejects.toThrow('is larger than');
  });

  it('should give up after the time limit', async function() {
    var hang = function(url, init) {
      return new Promise(function(resolve, reject) {
        init.signal.addEventListener('abort', function() { reject(init.signal.reason); });
      });
    };

    await expect(recipeParser.getScraper('se').scrape(pageUrl, recipeParser.getParser('se'), {
      fetch: hang,
      timeoutMs: 5
    })).rejects.toThrow('timeout');
  });
});

describe('page charset', function() {
  // The byte 0xBD is ½ in ISO-8859-1, and invalid in UTF-8.
  var latin1 = fs.readFileSync(path.join(import.meta.dirname, 'fixtures', 'latin-1.html')),
      withoutMeta = Buffer.from(latin1.toString('latin1').replace(/<meta.*>/, ''), 'latin1');

  var firstIngredient = async function(body, headers) {
    var recipes = await recipeParser.getScraper('se')
      .scrape(pageUrl, recipeParser.getParser('se'), { fetch: respondWith(body, headers) });
    return recipes[0].ingredients[0];
  };

  it('should have a fixture that is not UTF-8', function() {
    expect(latin1.includes(0xbd)).toBe(true);
    expect(withoutMeta).not.toHaveLength(latin1.length);
  });

  it('should parse the fraction of an ISO-8859-1 page', async function() {
    var expected = { quantity: '1/2', measurement: 'cup', description: 'sugar' };

    expect(await firstIngredient(latin1)).toStrictEqual(expected);
    expect(await firstIngredient(withoutMeta, { 'content-type': 'text/html; charset=ISO-8859-1' }))
      .toStrictEqual(expected);
    // Without a declaration, the page is read as UTF-8.
    expect(await firstIngredient(withoutMeta)).not.toHaveProperty('quantity');
  });

  it('should choose the charset like a browser', function() {
    var half = Buffer.from([0xbd]),
        page = function(meta) { return Buffer.concat([Buffer.from(meta), half]); },
        last = function(bytes, contentType) { return fetchUtil.decodePage(bytes, contentType || null).slice(-1); };

    expect(last(page('<meta http-equiv="Content-Type" content="text/html; charset=windows-1252">'))).toBe('½');
    expect(last(half, 'text/html;charset="iso-8859-1"')).toBe('½');
    // The header wins over the tag.
    expect(last(Buffer.from('<meta charset="iso-8859-1">½'), 'text/html; charset=utf-8')).toBe('½');
    // A byte order mark wins over the header, and is dropped.
    expect(fetchUtil.decodePage(Buffer.from('\ufeff½'), 'text/html; charset=iso-8859-1')).toBe('½');
    // Unusable declarations.
    expect(last(Buffer.from('½'), 'text/html; charset=nope')).toBe('½');
    expect(last(Buffer.from('<meta charset="utf-16">½'))).toBe('½');
    expect(last(half, 'text/html')).toBe('\ufffd');
  });
});
