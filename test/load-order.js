import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var execFileSync = require('child_process').execFileSync,
    fs = require('fs'),
    path = require('path');

var libDir = path.join(import.meta.dirname, '..', 'lib');

// Each file gets its own process, so no other module is loaded before it.
describe('load order', { timeout: 20000 }, function() {
  var files = fs.readdirSync(libDir).filter(function(file) {
    return path.extname(file) === '.js';
  });

  it('should find the lib files', function() {
    expect(files).toContain('base-recipe-parser.js');
  });

  files.forEach(function(file) {
    it('should load ' + file + ' before the index', function() {
      var script = 'require(process.argv[1]); require(process.argv[2]);';

      // execFileSync throws, with the child's stderr, on a non-zero exit code.
      execFileSync(process.execPath,
        ['-e', script, path.join(libDir, file), path.join(import.meta.dirname, '..')],
        { stdio: 'pipe' });
    });
  });
});
