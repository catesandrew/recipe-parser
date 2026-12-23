import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var recipeParser = require('../'),
    parseIngredient = recipeParser.parseIngredient,
    mapTimes = require('../dist/sites/mapping').mapTimes,
    cpu = require('./helpers/cpu-budget');

// One block for each bug that 1.0.1 fixed.

// The time reader of 1.0.0, frozen. Do not correct it.
var oldMinutesOf = function(text) {
  var line = text.split(/[\n\r\u2028\u2029]/).pop().replace(/ +/g, ' '),
      minutes = 0;

  [
    [/(?!\d{16})(\d{1,15}(?:\.\d+)?(?!\d| ?\/))? ?(\d{1,15} ?\/ ?\d{1,15})? ?hours?/, 60],
    [/(?!\d{16})(\d{1,15}(?:\.\d+)?(?!\d| ?\/))? ?(\d{1,15} ?\/ ?\d{1,15})? ?minutes?/, 1]
  ].forEach(function([re, multiplier]) {
    var match = line.match(re) || [],
        part = (match[2] || '0/1').split('/');
    minutes += Math.trunc((match[1] || 0) * multiplier) + Math.trunc(part[0] / part[1] * multiplier);
  });
  return Number.isFinite(minutes) ? [minutes] : [];
};

describe('a time with a fraction or a thousands separator', function() {
  var minutesOf = function(text) {
        return mapTimes({ prepTime: text }).map(function(time) { return 60 * time.hours + time.minutes; });
      },
      randomOf = function(seed) {
        return function(list) {
          seed = (seed * 16807) % 2147483647;
          return list[seed % list.length];
        };
      };

  [
    ['1-1/2 hours', 90], ['1 and 1/2 hours', 90], ['1\u00bd hours', 90], ['1 \u00bd hours', 90], ['\u00bd hour', 30],
    ['1 1\u20442 hours', 90], ['1-1\u20442 hours', 90], ['1,000 minutes', 1000], ['2\u00bc hours', 135],
    ['1 and \u00be hours', 105], ['about 1\u00bd hours', 90], ['Prep: 1\u00bd hours', 90], ['Total:1-1/2 hours', 90],
    ['Prep - 1-1/2 hours', 90], ['(1-1/2 hours)', 90], ['plus 1-1/2 hours to chill', 90], ['1\u00bd hours, or more', 90]
  ].forEach(function([text, minutes]) {
    it('should be read in `' + text + '`', function() {
      expect(minutesOf(text)).toStrictEqual([minutes]);
    });
  });

  ['1.125/2 hours', '1/2.5 hours', '(1.5/2 hours)', 'Prep: 1.5/2 hours', '1 and 1.5/2 hours'].forEach(function(text) {
    it('should be left out when it is not clear, as in `' + text + '`', function() {
      expect(minutesOf(text)).toStrictEqual([]);
    });
  });

  // More than one time, or amount. 1.0.0 read some of these wrong, but a new amount must not
  // be added to the others. The numbers are what 1.0.0 gave.
  [
    ['45 minutes to 1\u00bd hours', 45], ['30 minutes to 1\u00bd hours', 30], ['30 minutes \u2013 1\u00bd hours', 30],
    ['30 minutes or 1\u00bd hours', 30], ['30 to 45 minutes or 1\u00bd hours', 45], ['30 minutes to 1-1/2 hours', 60],
    ['between 45 minutes and 1\u00bd hours', 45], ['45 minutes TO 1\u00bd hours', 45], ['90 minutes (1\u00bd hours)', 90],
    ['1\u00bd hours (90 minutes)', 90], ['\u00bd hour (30 minutes)', 30], ['2\u00bd hours (150 minutes)', 150],
    ['1\u00bd hours / 90 minutes', 90], ['90 minutes = 1\u00bd hours', 90], ['Total: 90 minutes (1\u00bd hours)', 90],
    ['20 minutes active, 1\u00bd hours total', 20], ['30-minutes, or 1 hour', 60],
    ['45 minutes to 1 1/2 hours', 135], ['30 minutes to 1 hour', 90], ['1 hour to 2 hours 30 minutes', 90],
    ['between 30 minutes and 1 hour', 90], ['30 minutes/1 hour', 90], ['1 hour 30 minutes', 90],
    ['1 hour and 30 minutes', 90], ['1 hour - 30 minutes', 90], ['1 hour 1.5/2 minutes', 62],
    ['1-1/2 hours and 5 minutes', 35], ['90 min (1\u00bd hours)', 0], ['1\u00bd hours or overnight', 0],
    ['one to 1\u00bd hours', 0], ['1 to 1\u00bd hours', 0], ['1\u00bd to 2 hours', 120], ['30 minutes to\n1\u00bd hours', 0],
    ['1\u00bd hours\nor more', 0], ['4 servings, 1\u00bd hours', 0], ['1\u20131/2 hours', 30], ['1-3/2 hours', 90]
  ].forEach(function([text, minutes]) {
    it('should be ' + minutes + ' minutes as in 1.0.0 in ' + JSON.stringify(text), function() {
      expect(oldMinutesOf(text)).toStrictEqual([minutes]);
      expect(minutesOf(text)).toStrictEqual([minutes]);
    });
  });

  it('should give what 1.0.0 gave for 200,000 texts with two or more times', function() {
    var pick = randomOf(7),
        amounts = ['1', '2', '30', '45', '90', '1.5', '1.125', '1/2', '1 1/2', '15/2', '1/0', '1\u00bd', '1 \u00bd', '\u00bd', '2\u00bc',
          '\u00be', '1-1/2', '2-3/4', '1 and 1/2', '1 and \u00bd', '1 1\u20442', '1,000', '1.5/2', '1 and 1.5/2', '1-2', '1 to 1\u00bd', 'an'],
        units = ['hours', 'hour', 'minutes', 'minute', 'hours', 'minutes', 'Hours', 'MINUTES', 'hrs', 'min', 'days'],
        joiners = [' to ', ' TO ', ' To ', '-', ' - ', '\u2013', ' \u2013 ', '\u2014', ' \u2014 ', ' or ', ', or ', ' and ', ' and/or ',
          ' ', ', ', '/', ' / ', ' = ', ' (', ' [', '; ', ' plus ', ' + ', ' up to ', ' to at least ', ' active, ', ' active / ',
          ' total, ', ' (or ', ' to about ', '\n', '\t', ': ', ' & ', ' ~'],
        starts = ['', '', '', 'Prep: ', 'Total: ', 'between ', 'from ', 'about ', 'up to ', 'at least ', '('],
        ends = ['', '', '', ')', ' total', ' active', ', plus chilling', ' or more', '.'],
        wrong = [],
        changedAmounts = 0;

    for (var i = 0; i < 200000; i++) {
      var time = function() {
            var amount = pick(amounts);
            return amount + pick([' ', ' ', ' ', ' ', '-', amount === 'an' ? ' ' : '']) + pick(units);
          },
          text = pick(starts) + time();
      for (var more = pick([1, 1, 1, 2, 3]); more > 0; more--) { text += pick(joiners) + time(); }
      text += pick(ends);
      if (/[\u00bc-\u00be\u2044]|\d-\d\/|\d and \d\/|1,000/.test(text)) changedAmounts++;
      if (minutesOf(text).join() !== oldMinutesOf(text).join()) wrong.push(text);
    }
    expect(wrong.slice(0, 5)).toStrictEqual([]);
    expect(changedAmounts).toBeGreaterThan(100000);
  });

  it('should give what 1.0.0 gave for any text without a new amount', function() {
    var pick = randomOf(11),
        words = ['1', '2', '45', '1/2', '15/2', '1 / 2', '1.5', '1.125', '1-2', '-', '\u2013', 'to', 'or', 'and', 'about', 'plus',
          'hour', 'hours', 'minute', 'minutes', 'Hours', ',', '(', ')', ':', 'Prep', '\n'],
        changed = /\d(?: ?- ?| and )\d+ ?\/|\.\d+ ?\/|\/ ?\d+\./,
        lengths = [1, 2, 3, 4, 5, 6, 7, 8],
        count = 0;

    for (var i = 0; i < 100000; i++) {
      var text = Array.from({ length: pick(lengths) }, function() { return pick(words); }).join(pick([' ', ' ', ' ', '']));
      if (changed.test(text)) continue;
      count++;
      if (minutesOf(text).join() !== oldMinutesOf(text).join()) {
        expect(minutesOf(text), text).toStrictEqual(oldMinutesOf(text));
      }
    }
    expect(count).toBeGreaterThan(50000);
  });

  it('should take less than 200 ms of CPU time', function() {
    ['1 ', '1\u00bd ', 'a 1 ', 'x', '1 and ', '1,000 ', '(', ': ', '- ', '\u00bd', '1.5/2 ', ' to ', '1 hour to ', '1/2 to ', 'h ', '\n']
      .forEach(function(text) {
        ['', ' hours', '1\u00bd hours'].forEach(function(end) {
          var time = text.repeat(100000 / text.length) + end,
              limit = cpu.budget(200);
          expect(cpu.fastest(function() { minutesOf(time); }, limit), text).toBeLessThan(limit);
        });
      });
  });
});

describe('hard boiled eggs', function() {
  ['fn', 'ci', 'se'].forEach(function(site) {
    [
      ['2 hard boiled eggs', { quantity: '2', description: 'hard boiled eggs' }],
      ['1 Hard boiled egg, chopped', { quantity: '1', description: 'Hard boiled egg', direction: 'chopped' }],
      ['6 soft boiled quail eggs', { quantity: '6', description: 'soft boiled quail eggs' }],
      ['2 large hard boiled eggs', { quantity: '2', measurement: 'large', description: 'hard boiled eggs' }],
      // As in 1.0.0.
      ['2 hard-boiled eggs', { quantity: '2', description: 'hard-boiled eggs' }],
      ['4 hard-cooked eggs', { quantity: '4', description: 'eggs', direction: 'hard-cooked' }],
      ['2 eggs boiled hard', { quantity: '2', description: 'eggs', direction: 'boiled hard' }],
      ['2 potatoes boiled with eggs', { quantity: '2', description: 'potatoes', direction: 'boiled with eggs' }],
      ['1 pound shard boiled eggplant',
        { quantity: '1', measurement: 'pound', description: 'shard', direction: 'boiled eggplant' }]
    ].forEach(function([line, expected]) {
      it('should give `' + expected.description + '` for `' + line + '` for ' + site, function() {
        expect(parseIngredient(site, line)).toStrictEqual(expected);
      });
    });

    it('should take less than 200 ms of CPU time when there are many for ' + site, function() {
      ['hard boiled ', 'hard boiled eggs ', ' boiled', 'hard '].forEach(function(text) {
        var line = '2 ' + text.repeat(100000 / text.length) + 'boiled egg',
            limit = cpu.budget(200);
        expect(cpu.fastest(function() { parseIngredient(site, line); }, limit), text).toBeLessThan(limit);
      });
    });
  });

  it('should be the same item as hard-boiled eggs on a shopping list', function() {
    var items = recipeParser.buildShoppingList([{
      title: 'Salad',
      ingredients: ['2 hard boiled eggs', '3 hard-boiled eggs'].map(function(line) { return parseIngredient('se', line); })
    }]).aisles.flatMap(function(aisle) { return aisle.items; });

    expect(items).toHaveLength(1);
    expect(items[0].amounts).toStrictEqual([{ amount: 5, unit: 'each' }]);
  });
});

describe('flour for dredging', function() {
  var itemsOf = function(lines) {
    return recipeParser.buildShoppingList([{
      title: 'Cutlets', ingredients: lines.map(function(line) { return parseIngredient('se', line); })
    }]).aisles.flatMap(function(aisle) { return aisle.items; });
  };

  [
    ['flour for dredging', { description: 'all-purpose flour', direction: 'for dredging' }],
    ['Flour for dredging', { description: 'all-purpose flour', direction: 'for dredging' }],
    ['1 cup flour for dredging', {
      quantity: '1', measurement: 'cup', description: 'all-purpose flour', direction: 'for dredging'
    }],
    ['1 cup flour for dredging, sifted', {
      quantity: '1', measurement: 'cup', description: 'all-purpose flour', direction: 'for dredging, sifted'
    }],
    ['rice flour for dredging', { description: 'rice flour', direction: 'for dredging' }],
    // As in 1.0.0.
    ['flour, for dredging', { description: 'all-purpose flour', direction: 'for dredging' }],
    ['cornstarch for dredging', { description: 'cornstarch for dredging' }],
    ['1 cup flour plus more for dredging', {
      quantity: '1', measurement: 'cup', description: 'all-purpose flour plus more for dredging'
    }],
    ['4 flour tortillas for dredging', { quantity: '4', description: 'flour tortillas for dredging' }]
  ].forEach(function([line, expected]) {
    it('should name the food of `' + line + '`', function() {
      expect(parseIngredient('se', line)).toStrictEqual(expected);
    });
  });

  it('should match all-purpose flour in a recommendation, but no other flour', function() {
    var scoreOf = function(have, line) {
      return recipeParser.recommend([have], [{ title: 'Cutlets', ingredients: [parseIngredient('se', line)] }])
        .map(function(found) { return found.score; });
    };

    expect(scoreOf('all-purpose flour', 'flour for dredging')).toStrictEqual([1]);
    expect(scoreOf('all-purpose flour', 'rice flour for dredging')).not.toContain(1);
    expect(scoreOf('flour tortillas', 'flour for dredging')).not.toContain(1);
  });

  it('should be added up on a shopping list only with the same flour, and like units', function() {
    expect(itemsOf(['2 cups flour', '1 cup flour for dredging']).map(function(item) {
      return [item.name, item.amounts, item.notes];
    })).toStrictEqual([['all-purpose flour', [{ amount: 3, unit: 'cup' }], ['for dredging']]]);
    expect(itemsOf(['2 cups flour', 'flour for dredging'])[0].amounts).toStrictEqual([{ amount: 2, unit: 'cup' }]);
    expect(itemsOf(['2 cups flour', '1 cup rice flour for dredging', '4 flour tortillas'])).toHaveLength(3);
  });
});

describe('a fraction before the size of a package', function() {
  var follow = function(site, line) {
    var parsed = [].concat(parseIngredient(site, line)),
        normalized = parsed.map(recipeParser.normalizeIngredient).pop().normalized,
        items = recipeParser.buildShoppingList([{ title: 'Soup', ingredients: parsed }]).aisles
          .flatMap(function(aisle) { return aisle.items; });
    return { normalized, items: items.map(function(item) { return [item.name, item.amounts]; }) };
  };

  ['fn', 'ci', 'se', 'generic'].forEach(function(site) {
    [
      ['1\u00bd 14-ounce cans tomatoes', 'tomatoes', 1.5, 'can', 14],
      ['1 \u00bd 14.5 oz. cans diced tomatoes, drained', 'diced tomatoes', 1.5, 'can', 14.5],
      ['1\u00bd 14\u00bd-ounce cans tomatoes', 'tomatoes', 1.5, 'can', 14.5],
      ['1\u00bd 14 1/2-ounce cans tomatoes', 'tomatoes', 1.5, 'can', 14.5],
      ['1\u00bd 14oz cans tomatoes', 'tomatoes', 1.5, 'can', 14],
      ['\u00bd 14-ounce can tomatoes', 'tomatoes', 0.5, 'can', 14],
      ['2\u00bc 8-ounce packages cream cheese', 'cream cheese', 2.25, 'package', 8]
    ].forEach(function([line, name, amount, unit, size]) {
      it('should be the amount of `' + line + '` for ' + site, function() {
        var result = follow(site, line);

        expect(result.normalized).toMatchObject({ amount, unit });
        expect(result.normalized).not.toHaveProperty('uncertain');
        expect(result.items).toStrictEqual([[name, [{ amount, unit, size: { amount: size, unit: 'oz' } }]]]);
      });
    });

    // A steak has no size of its own, and an inch measures no contents.
    ['1\u00bd 14-ounce steaks', '1\u00bd 2-inch cans tomatoes', '1 to 1\u00bd 14-ounce cans tomatoes',
      '1\u00bd 14-ounce cans', '1.5/2 14-ounce cans tomatoes'].forEach(function(line) {
      it('should stay uncertain in `' + line + '` for ' + site, function() {
        var result = follow(site, line);

        expect(result.normalized.amount).toBeUndefined();
        expect(result.items.flatMap(function(item) { return item[1]; })).toStrictEqual([]);
      });
    });
  });

  it('should have its own amount and name as a second ingredient', function() {
    ['2 limes', '2 cups sugar'].forEach(function(first) {
      expect(follow('se', first + ' and \u00bd 14-ounce can beans').items).toContainEqual(
        ['beans', [{ amount: 0.5, unit: 'can', size: { amount: 14, unit: 'oz' } }]]);
    });
  });

  it('should take less than 200 ms of CPU time before many digits or spaces', function() {
    ['9', ' ', '14 ', '\u00bd ', 'a'].forEach(function(text) {
      var line = '1\u00bd 1' + text.repeat(20000 / text.length) + 'x',
          limit = cpu.budget(200);
      ['se', 'generic'].forEach(function(site) {
        expect(cpu.fastest(function() {
          recipeParser.normalizeIngredient(parseIngredient(site, line));
        }, limit), text).toBeLessThan(limit);
      });
    });
  });
});
