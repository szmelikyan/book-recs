#!/usr/bin/env node
// Git merge driver for the shared knowledge base, so two reader copies can pull each other.
//   node lib/merge-json.mjs <base> <ours> <theirs>    writes the merge into <ours>
//
// books.json merges book by book: a book changed on one side only is taken from that side;
// changed on both — fields from the later `updated` win, translations are united
// (the same translation keeps the copy with the later `checked`).
// fandoms.json: the later `fetched` wins.
import { readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { sameTranslation } from './store.mjs';

const read = (f) => {
  try {
    return JSON.parse(readFileSync(f, 'utf8'));
  } catch {
    return null;
  }
};
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);

function mergeTranslations(a = [], b = []) {
  const out = a.map((t) => ({ ...t }));
  for (const t of b) {
    const at = out.findIndex((x) => sameTranslation(x, t));
    if (at < 0) out.push(t);
    else if ((t.checked ?? '') > (out[at].checked ?? '')) out[at] = t;
  }
  return out;
}

function mergeBook(ours, theirs) {
  const [older, newer] = (theirs.updated ?? '') > (ours.updated ?? '') ? [ours, theirs] : [theirs, ours];
  const book = { ...older };
  for (const [k, v] of Object.entries(newer)) {
    book[k] = v && typeof v === 'object' && !Array.isArray(v) && book[k] && typeof book[k] === 'object' ? { ...book[k], ...v } : v;
  }
  book.translations = mergeTranslations(ours.translations, theirs.translations);
  return book;
}

export function mergeBooks(base, ours, theirs) {
  const b = base?.books ?? {};
  const o = ours?.books ?? {};
  const t = theirs?.books ?? {};
  const books = {};
  for (const key of new Set([...Object.keys(o), ...Object.keys(t)])) {
    if (!(key in t)) books[key] = key in b && same(o[key], b[key]) ? undefined : o[key];
    else if (!(key in o)) books[key] = key in b && same(t[key], b[key]) ? undefined : t[key];
    else if (same(o[key], t[key]) || same(t[key], b[key])) books[key] = o[key];
    else if (same(o[key], b[key])) books[key] = t[key];
    else books[key] = mergeBook(o[key], t[key]);
    if (books[key] === undefined) delete books[key];
  }
  return { ...theirs, ...ours, books };
}

export const mergeFandoms = (ours, theirs) => ((theirs?.fetched ?? '') > (ours?.fetched ?? '') ? theirs : ours);

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [base, ours, theirs] = process.argv.slice(2).map(read);
  const file = process.argv[3];
  if (!ours || !theirs) process.exit(1); // unreadable JSON: leave the conflict to git
  if (ours.books || theirs.books) writeFileSync(file, JSON.stringify(mergeBooks(base, ours, theirs), null, 2) + '\n');
  else writeFileSync(file, JSON.stringify(mergeFandoms(ours, theirs), null, 1));
}
