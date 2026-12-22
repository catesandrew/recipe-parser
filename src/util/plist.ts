import fs from 'node:fs';
import { stringify } from '../export/plist';

type WriteCallback = (err: Error | null, message?: string) => void;

function exportToPlist(obj: unknown): string {
  const headers = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
  ];

  return headers.join('\n') + stringify(obj) + '\n</plist>';
}

// FROZEN BUG: after a failed write, `callback` runs a second time with success.
export function writePlist(
  callback: WriteCallback,
  obj: unknown,
  output: string,
): void {
  fs.writeFile(output, exportToPlist(obj), (err) => {
    if (err) {
      callback(err);
    }
    callback(null, 'successfully saved file to ' + output);
  });
}

export function expandHomeDir(dir?: string): string {
  dir = dir || '';
  // Only the text up to a second `~` is kept.
  return dir.startsWith('~') ? process.env.HOME + dir.split('~')[1] : dir;
}

export function savePlistToFile(
  obj: unknown,
  file = '~/Desktop/recipe.mgourmet4',
): void {
  writePlist(
    (err) => {
      if (err) {
        console.error(err);
      }
    },
    [obj],
    expandHomeDir(file),
  );
}
