import fs from 'node:fs';
import { stringify } from '../export/plist';

function exportToPlist(obj: unknown): string {
  const headers = [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
  ];

  return headers.join('\n') + stringify(obj) + '\n</plist>';
}

// Rejects when the file cannot be written, or exists and `overwrite` is false.
export async function writePlist(
  obj: unknown,
  output: string,
  overwrite = true,
): Promise<void> {
  const xml = exportToPlist(obj);
  await new Promise<void>((resolve, reject) => {
    fs.writeFile(output, xml, { flag: overwrite ? 'w' : 'wx' }, (err) => {
      if (err) reject(err);
      else resolve();
    });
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
  overwrite = true,
): Promise<void> {
  return writePlist([obj], expandHomeDir(file), overwrite);
}
