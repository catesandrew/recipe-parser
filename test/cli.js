import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var execFile = require('child_process').execFile,
    fs = require('fs'),
    http = require('http'),
    os = require('os'),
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

    expect(stdout).toContain('Usage: scrub-recipe [options]');
    ['--url <url>', '--parser <name>', '--exporter <name>', '--output <path>', '--force', '--save', '--ingredients',
      '--parsers', '--exporters'].forEach(function(option) {
      expect(stdout).toContain(option);
    });
  });

  it('should print the version', async function() {
    var stdout = await run('--version');

    expect(stdout.trim()).toBe(pkg.version);
  });

  it('should write --output, and exit with 1 when it cannot', async function() {
    var dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recipe-parser-')),
        output = path.join(dir, 'recipe.mgourmet4'),
        server = http.createServer(function(request, response) {
          response.end('<div class="hrecipe"><h1 class="fn">Chili</h1></div>');
        });

    // Resolves with the exit code and the output. HOME is faked, so that nothing
    // can reach the real Desktop.
    function scrub(args) {
      var url = 'http://127.0.0.1:' + server.address().port + '/';
      return new Promise(function(resolve) {
        execFile(process.execPath, [bin, '--url', url].concat(args),
          { env: Object.assign({}, process.env, { HOME: dir }) }, function(err, stdout) {
            resolve({ code: err ? err.code : 0, stdout: stdout });
          });
      });
    }

    await new Promise(function(resolve) { server.listen(0, '127.0.0.1', resolve); });
    try {
      expect((await scrub(['--output', output])).code).toBe(0);
      expect(fs.readFileSync(output, 'utf8')).toContain('<string>Chili</string>');

      fs.writeFileSync(output, 'mine');
      var refused = await scrub(['--output', output]);
      expect(refused.code).toBe(1);
      expect(refused.stdout).toContain('already exists. Use --force to replace it.');
      expect(fs.readFileSync(output, 'utf8')).toBe('mine');

      expect((await scrub(['--output', output, '--force'])).code).toBe(0);
      expect(fs.readFileSync(output, 'utf8')).toContain('<string>Chili</string>');

      var failed = await scrub(['--output', path.join(dir, 'missing', 'recipe.mgourmet4')]);
      expect(failed.code).toBe(1);
      expect(failed.stdout).toContain('ENOENT');

      // The default is on the Desktop, which this HOME does not have.
      expect((await scrub([])).stdout).toContain(path.join(dir, 'Desktop', 'recipe.mgourmet4'));
    } finally {
      server.close();
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});
