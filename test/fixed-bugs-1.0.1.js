import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var recipeParser = require('../'),
    parseIngredient = recipeParser.parseIngredient,
    mapTimes = require('../dist/sites/mapping').mapTimes,
    cpu = require('./helpers/cpu-budget');

// One block for each bug that 1.0.1 fixed.

describe('a time with a fraction or a thousands separator', function() {
  var minutesOf = function(text) {
        return mapTimes({ prepTime: text }).map(function(time) { return 60 * time.hours + time.minutes; });
      },
      // How 1.0.0 read a time.
      oldMinutesOf = function(text) {
        var line = text.replace(/ +/g, ' '),
            minutes = 0;

        [['hours?', 60], ['minutes?', 1]].forEach(function([unit, multiplier]) {
          var match = line.match(new RegExp('(?!\\d{16})(\\d{1,15}(?:\\.\\d+)?(?!\\d| ?\\/))? ?' +
                '(\\d{1,15} ?\\/ ?\\d{1,15})? ?' + unit)) || [],
              part = (match[2] || '0/1').split('/');
          minutes += Math.trunc((match[1] || 0) * multiplier) + Math.trunc(part[0] / part[1] * multiplier);
        });
        return Number.isFinite(minutes) ? [minutes] : [];
      };

  [
    ['1-1/2 hours', 90], ['1 and 1/2 hours', 90], ['1\u00bd hours', 90], ['1 \u00bd hours', 90], ['\u00bd hour', 30],
    ['1 1\u20442 hours', 90], ['1-1\u20442 hours', 90], ['1,000 minutes', 1000], ['1 to 1\u00bd hours', 90],
    ['about 1\u00bd hours', 90], ['Prep: 1\u00bd hours', 90], ['Prep:1-1/2 hours', 90], ['Prep - 1-1/2 hours', 90],
    ['(1-1/2 hours)', 90], ['plus 1-1/2 hours to chill', 90], ['1 hour 1\u00bd minutes', 61],
    ['1 hour, 2-1/2 minutes', 62], ['1-1/2 hours and 5 minutes', 95]
  ].forEach(function([text, minutes]) {
    it('should be read in `' + text + '`', function() {
      expect(minutesOf(text)).toStrictEqual([minutes]);
    });
  });

  ['1.125/2 hours', '1/2.5 hours', '(1.5/2 hours)', 'Prep: 1.5/2 hours', '1 and 1.5/2 hours', '1 hour 1.5/2 minutes']
    .forEach(function(text) {
      it('should be left out when it is not clear, as in `' + text + '`', function() {
        expect(minutesOf(text)).toStrictEqual([]);
      });
    });

  // The longest time: the end of a range, or the longest alternative.
  [
    ['45 minutes to 1\u00bd hours', 90], ['30 minutes to 1\u00bd hours', 90], ['30 minutes \u2013 1\u00bd hours', 90],
    ['30 minutes or 1\u00bd hours', 90], ['30 to 45 minutes or 1\u00bd hours', 90], ['30 minutes to 1-1/2 hours', 90],
    ['45 minutes to 1 1/2 hours', 90], ['30 minutes to 1 hour', 60], ['30 minutes - 1 hour', 60],
    ['30 minutes\u20141 hour', 60], ['45 minutes to 1 and 1/2 hours', 90], ['Prep: 30 minutes to about 1 hour', 60],
    ['30 minutes (or 1 hour)', 60], ['1 hour or 30 minutes', 60], ['90 minutes or 1 hour', 90],
    ['45 minutes to 1 hour 15 minutes', 75], ['1 hour 30 minutes to 2 hours', 120],
    ['1 hour 30 minutes to 1 hour and 45 minutes', 105], ['30 minutes to 1 to 2 hours', 120],
    ['30 minutes or 1 hour or 90 minutes', 90]
  ].forEach(function([text, minutes]) {
    it('should be ' + minutes + ' minutes at most in `' + text + '`', function() {
      expect(minutesOf(text)).toStrictEqual([minutes]);
    });
  });

  // A sum or a range the wrong way around, or more times than the two that are joined.
  ['1 hour to 30 minutes', '1 hour - 30 minutes', '1 hour plus 30 minutes to 1 hour', '5 minutes plus 30 minutes to 1 hour',
    'Prep 10 minutes, cook 30 minutes to 1 hour', '30 minutes to 1 hour (10 minutes active)',
    '30 minutes to 1,5 hours', '30 minutes to 1\u20131/2 hours', '30 minutes or 1\u20131/2 hours',
    '30 minutes to 1.5/2 hours', '30 minutes to 1/0 hours', '30 minutes to 1-hour', '30 minutes to 1 hour 15',
    '10 minutes or 30 minutes or 1 hour'].forEach(function(text) {
    it('should be left out when a range is not clear, as in `' + text + '`', function() {
      expect(minutesOf(text)).toStrictEqual([]);
    });
  });

  [
    ['1 hour 30 minutes', 90], ['1 hour and 30 minutes', 90], ['1 hour, 30 minutes', 90], ['1 hour, and 30 minutes', 90],
    ['30 minutes and 1 hour', 90], ['1 hour plus 30 minutes', 90], ['30 minutes plus 1 hour', 90],
    ['1 to 2 hours 30 minutes', 150], ['1-2 hours', 120], ['30 to 45 minutes', 45], ['1 hour to 1 hour 30 minutes', 90],
    ['prep 20 minutes - cook 1 hour', 80]
  ].forEach(function([text, minutes]) {
    it('should still be ' + minutes + ' minutes in `' + text + '`', function() {
      expect(oldMinutesOf(text)).toStrictEqual([minutes]);
      expect(minutesOf(text)).toStrictEqual([minutes]);
    });
  });

  it('should not change any other time', function() {
    var words = ['1', '2', '45', '1/2', '15/2', '1 / 2', '1.5', '1.125', '1-2', '-', '\u2013', 'to', 'or', 'and', 'about', 'plus',
          'hour', 'hours', 'minute', 'minutes', 'Hours', ',', '(', ')', ':', 'Prep'],
        // These are new, or not clear.
        changed = /\d(?: ?- ?| and )\d+ ?\/|\.\d+ ?\/|\/ ?\d+\./,
        // Two times in different units.
        joined = /(hour|minute)s?(?:,? \(?(?:to|or) | ?[-\u2013] ?)(?:about )?\d(?:[\d ,./\u2013-]|and |to |or )*(?!\1)(?:hour|minute)/,
        seed = 7,
        random = function(max) {
          seed = (seed * 16807) % 2147483647;
          return seed % max;
        },
        count = 0;

    for (var i = 0; i < 100000; i++) {
      var text = Array.from({ length: 1 + random(8) }, function() { return words[random(words.length)]; })
        .join(random(4) ? ' ' : '');
      if (changed.test(text) || joined.test(text)) continue;
      count++;
      if (minutesOf(text).join() !== oldMinutesOf(text).join()) {
        expect(minutesOf(text), text).toStrictEqual(oldMinutesOf(text));
      }
    }
    expect(count).toBeGreaterThan(50000);
  });

  it('should take less than 200 ms of CPU time', function() {
    ['1 ', '1\u00bd ', 'a 1 ', 'x', '1 and ', '1,000 ', '(', ': ', '- ', '\u00bd', '1.5/2 ', ' to ', '1 hour to ', '1 minute to 1 hour or ',
      '1 hour - 1 1 1 ', '1/2 to '].forEach(function(text) {
      ['', ' hours'].forEach(function(end) {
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
