/*global require, describe, it */
var execFile = require('child_process').execFile,
    path = require('path'),
    expect = require('chai').expect,
    pkg = require('../package.json');

var bin = path.join(__dirname, '..', 'bin', 'scrub-recipe');

describe('scrub-recipe cli', function() {
  this.timeout(20000);

  function run(flag, callback) {
    // execFile passes an error for any non-zero exit code.
    execFile(process.execPath, [bin, flag], callback);
  }

  it('should print help', function(done) {
    run('--help', function(err, stdout) {
      if (err) { return done(err); }
      // The wrapper's child process name leaks into the usage line.
      expect(stdout).to.contain('Usage: _scrub-recipe [options]');
      ['--url <url>', '--parser <name>', '--exporter <name>', '--save', '--ingredients',
        '--parsers', '--exporters'].forEach(function(option) {
        expect(stdout).to.contain(option);
      });
      done();
    });
  });

  it('should print the version', function(done) {
    run('--version', function(err, stdout) {
      if (err) { return done(err); }
      expect(stdout.trim()).to.equal(pkg.version);
      done();
    });
  });
});
