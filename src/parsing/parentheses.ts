// What is in parentheses in a text: from a `(` to the next `)`. The time of a pattern such
// as /\([^)]*\)/ grows with the square of the `(` that no `)` follows, so these match only
// up to the last `)`. Before it, every `(` starts a match.

const groupsRe = /\([^)]*\)/g;

function splitAtLastEnd(text: string): [string, string] {
  const end = text.lastIndexOf(')') + 1;
  return [text.slice(0, end), text.slice(end)];
}

// 'a (b) c (d)' --> ['(b)', '(d)']
export function findParentheses(text: string): string[] {
  return splitAtLastEnd(text)[0].match(groupsRe) ?? [];
}

// 'a (b) c (d)' --> 'b'
export function readParentheses(text: string): string | undefined {
  const start = text.indexOf('(');
  const end = text.indexOf(')', start);
  return start === -1 || end === -1 ? undefined : text.slice(start + 1, end);
}

// Replaces the first parentheses: 'a (b) c (d)', '-' --> 'a - c (d)'
export function replaceParentheses(text: string, replacement: string): string {
  const inside = readParentheses(text);
  return inside === undefined
    ? text
    : text.replace(`(${inside})`, () => replacement);
}

// 'a (b) c (d)', '-' --> 'a - c -'
export function replaceAllParentheses(
  text: string,
  replacement: string,
): string {
  const [head, tail] = splitAtLastEnd(text);
  return head.replace(groupsRe, () => replacement) + tail;
}
