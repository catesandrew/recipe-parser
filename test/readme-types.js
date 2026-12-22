import { createRequire } from 'node:module';
import { describe, expect, it } from 'vitest';

const require = createRequire(import.meta.url);

var fs = require('fs'),
    path = require('path'),
    ts = require('typescript');

describe('README examples', function() {
  // The compiler reads the examples from memory, as files next to package.json, so that
  // 'recipe-parser' resolves to this package. This is a separate test file, because the
  // compiler reports wrong errors in a process that has loaded the package.
  it('should have the right types', function() {
    var root = path.join(import.meta.dirname, '..'),
        readme = fs.readFileSync(path.join(root, 'README.md'), 'utf8'),
        examples = new Map(Array.from(readme.matchAll(/```ts\n([^]*?)```/g), function(match, index) {
          return [path.join(root, 'readme-example-' + index + '.mts'), match[1]];
        })),
        options = {
          target: ts.ScriptTarget.ES2024, module: ts.ModuleKind.NodeNext, types: ['node'],
          strict: true, skipLibCheck: true, noEmit: true
        },
        host = ts.createCompilerHost(options),
        readFile = host.readFile,
        fileExists = host.fileExists;

    host.getCurrentDirectory = function() { return root; };
    host.readFile = function(name) { return examples.get(path.normalize(name)) ?? readFile(name); };
    host.fileExists = function(name) { return examples.has(path.normalize(name)) || fileExists(name); };

    var program = ts.createProgram(Array.from(examples.keys()), options, host),
        errors = ts.getPreEmitDiagnostics(program).map(function(diagnostic) {
          return ts.flattenDiagnosticMessageText(diagnostic.messageText, '\n');
        });
    expect(examples.size).toBeGreaterThanOrEqual(5);
    expect(errors).toStrictEqual([]);
  }, 60000);
});
