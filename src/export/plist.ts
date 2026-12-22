/*! @license
Ported from `stringify` in node-plist 0.4.3, in the fork
https://github.com/catesandrew/node-plist (commit fb3008b).

Copyright (c) 2010-2011- Nathan Rajlich

Permission is hereby granted, free of charge, to any person
obtaining a copy of this software and associated documentation
files (the "Software"), to deal in the Software without
restriction, including without limitation the rights to use,
copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the
Software is furnished to do so, subject to the following
conditions:

The above copyright notice and this permission notice shall be
included in all copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND,
EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES
OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND
NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR COPYRIGHT
HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY,
WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING
FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR
OTHER DEALINGS IN THE SOFTWARE.
*/

// XML 1.0 has no way to write these: most control characters, U+FFFE, U+FFFF and
// unpaired surrogates.
function stripIllegal(text: string): string {
  return text.replace(
    /[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu,
    '',
  );
}

function escapeXml(text: string): string {
  return stripIllegal(text)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// The output must stay byte-identical to the fork's, except that the fork kept illegal
// characters, and wrote invalid output for missing values and where this throws a
// TypeError. So the numbers in a date have no leading zeros, and `</array>` does not start on a new line.
export function stringify(value: unknown): string {
  // Unlike `typeof`, the tag also recognizes boxed primitives, as the fork does.
  switch (Object.prototype.toString.call(value)) {
    case '[object Number]': {
      const text = String(value);
      if (!Number.isFinite(Number(value))) {
        throw new TypeError(`a plist cannot hold the number ${text}`);
      }
      // `parseInt` stops at the `e` of `1e+21`, so such a number is a <real>.
      const tag = parseFloat(text) === parseInt(text, 10) ? 'integer' : 'real';
      return `\n<${tag}>${text}</${tag}>`;
    }
    case '[object Date]': {
      const date = value as Date;
      if (Number.isNaN(date.getTime())) {
        throw new TypeError('a plist cannot hold an invalid date');
      }
      const day = `${date.getUTCFullYear()}-${date.getUTCMonth() + 1}-${date.getUTCDate()}`;
      const time = `${date.getUTCHours()}:${date.getUTCMinutes()}:${date.getUTCSeconds()}`;
      return `\n<date>${day}T${time}Z</date>`;
    }
    case '[object Boolean]':
      return value ? '\n<true/>' : '\n<false/>';
    case '[object String]':
      return `\n<string>${escapeXml(String(value))}</string>`;
  }

  if (Array.isArray(value)) {
    let items = '';
    for (const item of value) {
      items += stringify(item);
    }
    return `\n<array>${items}</array>`;
  }

  // A plist has no null, so a missing value is left out.
  if (!value) {
    return '';
  }

  if (ArrayBuffer.isView(value) || value instanceof ArrayBuffer) {
    throw new TypeError('binary data is only supported under the key IMAGE');
  }

  let entries = '';
  for (const [key, entry] of Object.entries(value)) {
    if (entry === undefined || entry === null) {
      continue;
    }
    // IMAGE holds base64 text. It is written as it is, on the line of its key.
    entries +=
      key === 'IMAGE'
        ? `\n<key>IMAGE</key><data>${stripIllegal(String(entry))}</data>`
        : `\n<key>${escapeXml(key)}</key>${stringify(entry)}`;
  }
  return `\n<dict>${entries}\n</dict>`;
}
