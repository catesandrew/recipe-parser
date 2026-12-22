import { spawn } from 'node:child_process';
import { resolve } from 'node:path';

const nodeFlags = new Set([
  '--expose-gc',
  '--gc-global',
  '--harmony',
  '--harmony-proxies',
  '--harmony-collections',
  '--harmony-generators',
  '--prof',
]);

// Move the flags that are for node in front of the script. Node renamed its
// `debug` flags to `inspect`.
export function nodeArguments(args: readonly string[], script: string) {
  const forNode: string[] = [];
  const forScript: string[] = [];

  for (const arg of args) {
    const [flag] = arg.split('=');

    if (['debug', '--debug', '--debug-brk'].includes(flag)) {
      forNode.unshift(arg.replace('debug', 'inspect'));
    } else if (flag === '-gc') {
      forNode.unshift('--expose-gc');
    } else if (nodeFlags.has(flag) || arg.startsWith('--trace')) {
      forNode.unshift(arg);
    } else {
      forScript.push(arg);
    }
  }
  return [...forNode, script, ...forScript];
}

// Run bin/_scrub-recipe in a new node process, and exit the way it does.
export function launch(args = process.argv.slice(2)): void {
  const script = resolve(__dirname, '../../bin/_scrub-recipe');
  const child = spawn(process.execPath, nodeArguments(args, script), {
    stdio: 'inherit',
  });

  child.on('exit', (code, signal) => {
    if (signal) {
      process.kill(process.pid, signal);
    } else {
      process.exitCode = code ?? 1;
    }
  });
}
