// Checks that work grows with the size of the input, and not with its square. The time is
// CPU time in ms, which other processes hardly change.
var assert = require('assert');

// Only a guard against catastrophic work. It is far above what a slow machine needs.
var guard = 10000,
    // Below this time, the ratio of two times is mostly noise.
    floor = 1000;

// Run `run`, and return its CPU time in ms.
exports.cpuTime = function(run) {
  var start = process.cpuUsage(),
      used;

  run();
  used = process.cpuUsage(start);
  return (used.user + used.system) / 1000;
};

// Call `run` with `size` and with four times `size`. Linear work takes 4 times as long,
// and quadratic work 16 times.
exports.assertLinear = function(run, size) {
  var small = exports.cpuTime(function() { run(size); }),
      large = exports.cpuTime(function() { run(4 * size); }),
      times = Math.round(small) + ' ms for ' + size + ', ' + Math.round(large) + ' ms for ' + 4 * size;

  assert.ok(large < guard, 'too slow: ' + times);
  assert.ok(large < Math.max(floor, 8 * small), 'not linear: ' + times);
};
