import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

// The pre-pass in src/parsing/amounts.ts may change only amounts that are clear. Here, the
// results are compared with those of the parser from before it, which are in
// fixtures/master-amounts.json.
var library = require('../'),
    amounts = require('../dist/parsing/amounts'),
    cpu = require('./helpers/cpu-budget'),
    lines = require('./support/amount-lines'),
    master = require('./fixtures/master-amounts.json');

describe('the pre-pass', function() {
  [
    // The word only starts like `to` or `can`.
    ['1\u00bd tomatoes', '1 1/2 tomatoes'], ['1\u00bd ounces candy', '1 1/2 ounces candy'],
    ['milk,1\u00bd cups cream', 'milk,1 1/2 cups cream'], ['size 2, 1\u00bd cups milk', 'size 2, 1 1/2 cups milk'],
    ['milk\n 1\u00bd cups cream', 'milk\n 1 1/2 cups cream'], ['1-1\u20442 cups milk', '1 1/2 cups milk'],
    // The comma can be a decimal sign, and the unit has no space before it.
    ['10,1\u00bd cups milk'], ['10,1,000 grams milk'], ['1\u00bdcups milk']
  ].forEach(function([line, expected = line]) {
    it('should make ' + JSON.stringify(expected) + ' of ' + JSON.stringify(line), function() {
      expect(amounts.rewriteAmounts(line)).toBe(expected);
    });
  });
});

describe('200,000 lines with amounts', { timeout: 600000 }, function() {
  it('should change only before a word that makes no size of the amount', function() {
    var wrong = lines.generate(lines.COUNT, lines.SEED).filter(function(row) {
      return (amounts.rewriteAmounts(row[0]) !== row[0]) !== (row[0] !== row[1]);
    });

    expect(wrong.slice(0, 5)).toStrictEqual([]);
  });

  it('should be read like the old parser reads them, or their plain amounts', function() {
    var blocks = lines.hashBlocks(library, 0),
        wrong = [];

    lines.SITES.forEach(function(site, index) {
      for (var i = 0; i < master.blocks[index].length; i += 8) {
        if (blocks[index].slice(i, i + 8) !== master.blocks[index].slice(i, i + 8)) {
          wrong.push(site + ', the ' + lines.BLOCK + ' lines from ' + i / 8 * lines.BLOCK);
        }
      }
      expect(blocks[index].length).toBe(master.blocks[index].length);
    });
    expect(wrong.slice(0, 5)).toStrictEqual([]);
  });
});

// 1.0.1 reads the amount of this one, and names its food. It is parsed as before.
var readSince = { '1\u00bd 5-ounce cans tuna': { names: ['tuna'], amounts: ['[1.5,"can"]'] } };

describe('an amount in a size, or before a name', function() {
  lines.SITES.forEach(function(site) {
    var rows = lines.hand.concat(lines.sizes.map(function(line) { return [line, line]; }));

    it('should give the same results as before for ' + site, function() {
      expect(master.follow[site].length).toBe(rows.length);
      rows.forEach(function([line], index) {
        var [parsed, oldAmounts, oldNames, scores] = master.follow[site][index],
            { names, amounts: known } = readSince[line] || { names: oldNames, amounts: oldAmounts },
            result = lines.follow(library, site, line, names);

        expect(library.parseIngredient(site, line), line).toStrictEqual(parsed);
        expect(result.names, line).toStrictEqual(names);
        expect(result.scores, line).toStrictEqual(scores);
        // An amount can become uncertain, but not another amount.
        result.amounts.forEach(function(amount, i) {
          expect([known[i]].concat(readSince[line] ? [] : 'uncertain'), line).toContain(amount);
        });
      });
    });

    it('should name the food of a size for ' + site, function() {
      [
        ['1 and 1/2-pound lobster', 'lobster'], ['1 and 1/2-inch cubes beef', 'beef'],
        ['1\u00bd inches ginger', 'ginger'], ['1\u00bd foot-long hot dogs', 'foot-long hot dogs']
      ].forEach(function([line, name]) {
        expect(lines.follow(library, site, line).names, line).toStrictEqual([name]);
      });
    });
  });
});

describe('the search for amounts', function() {
  [' ', '\n', ' \n', '9', '9 ', '1,000', ',000', ', ', 'and ', '1 and ', '1-', '\u00bd ', '1.5/2 ', '1\u00bd to ', '('].forEach(function(text) {
    it('should take less than 200 ms of CPU time for many ' + JSON.stringify(text), function() {
      ['', '1', '1 and 1', '1\u00bd - ', '1.5/2'].forEach(function(start) {
        var line = start + text.repeat(20000 / text.length) + 'x',
            limit = cpu.budget(200);

        expect(cpu.fastest(function() { amounts.rewriteAmounts(line); }, limit)).toBeLessThan(limit);
        expect(cpu.fastest(function() { amounts.isUnclearAmount(line); }, limit)).toBeLessThan(limit);
        expect(cpu.fastest(function() { amounts.hasJoinedUnclearAmount(line); }, limit)).toBeLessThan(limit);
      });
    });
  });
});
