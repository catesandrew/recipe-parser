import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var execFileSync = require('child_process').execFileSync,
    fs = require('fs'),
    path = require('path');

var distDir = path.join(import.meta.dirname, '..', 'dist');

// Each file gets its own process, so no other module is loaded before it.
describe('load order', { timeout: 20000 }, function() {
  var files = fs.readdirSync(distDir, { recursive: true }).filter(function(file) {
    return path.extname(file) === '.js';
  });

  it('should find the lib files', function() {
    expect(files.map(function(file) { return path.basename(file); })).toContain('base-recipe-parser.js');
  });

  files.forEach(function(file) {
    it('should load ' + path.basename(file) + ' before the index', function() {
      var script = 'require(process.argv[1]); require(process.argv[2]);';

      // execFileSync throws, with the child's stderr, on a non-zero exit code.
      execFileSync(process.execPath,
        ['-e', script, path.join(distDir, file), path.join(import.meta.dirname, '..')],
        { stdio: 'pipe' });
    });
  });
});
