// CPU time, and limits on it that hold on a slow machine and under coverage, which makes
// the same code take up to 7 times as long.

// What `reference` takes on a fast machine without coverage, in ms.
const REFERENCE_MS = 10_000 / 60;

// CPU time in ms, which other processes hardly change.
function timed(run) {
  const start = process.cpuUsage();
  const result = run();
  const { user, system } = process.cpuUsage(start);
  return { result, ms: (user + system) / 1000 };
}

// The CPU time of the fastest of three runs. A run that takes more than 4 times `limit` is
// not noise, so it is the last one: a slow version then fails soon.
function fastest(run, limit = Infinity) {
  let ms = Infinity;
  for (let i = 0; i < 3 && (i === 0 || ms <= 4 * limit); i++) {
    ms = Math.min(ms, timed(run).ms);
  }
  return ms;
}

const childrenOf = (node) => node.children || [];
const isTag = (node) => node.type === 'tag';
const decode = (text) =>
  text.includes('&') ? text.replace(/&amp;/g, '&') : text;

function readText(node) {
  let text = '';
  for (const child of childrenOf(node)) {
    if (child.type === 'text') text += child.data;
    else if (isTag(child)) text += readText(child);
  }
  return decode(text);
}

// Fixed work like that of the extractors, which coverage slows down most: many small calls,
// for elements without text. It uses nothing from dist/, so that a slow change there does
// not raise the limits.
function reference() {
  const children = Array.from({ length: 9000 }, () => ({
    type: 'tag',
    children: [],
  }));
  children.push({ type: 'text', data: 'a &amp; b' });
  for (let i = 0; i < 1700; i++) readText({ type: 'tag', children });
}

let slowness;

// How many times as long as on a fast machine this process takes, and at least 1.
function getSlowness() {
  slowness ??= Math.max(1, timed(reference).ms / REFERENCE_MS);
  return slowness;
}

// A limit for work that may take `ms` on a fast machine. For 10 s, it is 10 s or 60 times
// the reference, whichever is more.
function budget(ms) {
  return ms * getSlowness();
}

module.exports = { timed, fastest, budget };
