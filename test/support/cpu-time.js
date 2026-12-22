// Checks that work grows with the size of the input, and not with its square. The time is
// CPU time in ms, which other processes hardly change.
var assert = require('assert'),
    cpu = require('../helpers/cpu-budget');

// Only a guard against catastrophic work, on a fast machine.
var guard = 10000,
    // Below this time, the ratio of two times is mostly noise. It is not scaled, because a
    // higher floor would hide quadratic work.
    floor = 1000;

// Run `run`, and return its CPU time in ms.
exports.cpuTime = function(run) {
  return cpu.timed(run).ms;
};

// Call `run` with `size` and with four times `size`. Linear work takes 4 times as long,
// and quadratic work 16 times.
exports.assertLinear = function(run, size) {
  var small = exports.cpuTime(function() { run(size); }),
      large = exports.cpuTime(function() { run(4 * size); }),
      times = Math.round(small) + ' ms for ' + size + ', ' + Math.round(large) + ' ms for ' + 4 * size;

  assert.ok(large < cpu.budget(guard), 'too slow: ' + times);
  assert.ok(large < Math.max(floor, 8 * small), 'not linear: ' + times);
};
