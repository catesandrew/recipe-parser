import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var mapTimes = require('../dist/sites/mapping').mapTimes,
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

  it('should not change any other time', function() {
    var words = ['1', '2', '45', '1/2', '15/2', '1 / 2', '1.5', '1.125', '1-2', '-', '\u2013', 'to', 'or', 'about', 'plus',
          'hour', 'hours', 'minute', 'minutes', 'Hours', ',', '(', ')', ':', 'Prep'],
        // These are new, or not clear.
        changed = /\d ?- ?\d+ ?\/|\.\d+ ?\/|\/ ?\d+\./,
        seed = 7,
        random = function(max) {
          seed = (seed * 16807) % 2147483647;
          return seed % max;
        },
        count = 0;

    for (var i = 0; i < 100000; i++) {
      var text = Array.from({ length: 1 + random(8) }, function() { return words[random(words.length)]; })
        .join(random(4) ? ' ' : '');
      if (changed.test(text)) continue;
      count++;
      if (minutesOf(text).join() !== oldMinutesOf(text).join()) {
        expect(minutesOf(text), text).toStrictEqual(oldMinutesOf(text));
      }
    }
    expect(count).toBeGreaterThan(50000);
  });

  it('should take less than 200 ms of CPU time', function() {
    ['1 ', '1\u00bd ', 'a 1 ', 'x', '1 and ', '1,000 ', '(', ': ', '- ', '\u00bd', '1.5/2 ', ' to '].forEach(function(text) {
      ['', ' hours'].forEach(function(end) {
        var time = text.repeat(100000 / text.length) + end,
            limit = cpu.budget(200);
        expect(cpu.fastest(function() { minutesOf(time); }, limit), text).toBeLessThan(limit);
      });
    });
  });
});
