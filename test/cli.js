import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var execFile = require('child_process').execFile,
    path = require('path'),
    pkg = require('../package.json');

var bin = path.join(import.meta.dirname, '..', 'bin', 'scrub-recipe');

describe('scrub-recipe cli', { timeout: 20000 }, function() {
  // Rejects on any non-zero exit code.
  function run(flag) {
    return new Promise(function(resolve, reject) {
      execFile(process.execPath, [bin, flag], function(err, stdout) {
        if (err) { return reject(err); }
        resolve(stdout);
      });
    });
  }

  it('should print help', async function() {
    var stdout = await run('--help');

    // The wrapper's child process name leaks into the usage line.
    expect(stdout).toContain('Usage: _scrub-recipe [options]');
    ['--url <url>', '--parser <name>', '--exporter <name>', '--save', '--ingredients',
      '--parsers', '--exporters'].forEach(function(option) {
      expect(stdout).toContain(option);
    });
  });

  it('should print the version', async function() {
    var stdout = await run('--version');

    expect(stdout.trim()).toBe(pkg.version);
  });
});
