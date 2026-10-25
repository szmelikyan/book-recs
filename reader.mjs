#!/usr/bin/env node
// Books a reader has turned down, and the filter every recommendation goes through.
// All commands take --reader <name> (default: the computer's owner).
//
//   node reader.mjs reject "<title | key>" --reason read|dropped|reading|not_interested|queued [--note "<why>"]
//   node reader.mjs unreject "<title | key>"
//   node reader.mjs rejected                          the list
//   node reader.mjs waiting                           queued and being read: ask the reader how they went
//   node reader.mjs filter "<title | key>" ...        which candidates must not be offered, and why
//
// The filter blocks: rejected books, and books read or being read according to imports
// (Goodreads "read"/"currently-reading", FantLab marks).
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { out, fail, takeReader } from './lib/paths.mjs';
import { load, find, norm, titlesOf, today } from './lib/store.mjs';

const argv = process.argv.slice(2);
const reader = takeReader(argv);
const option = (name) => {
  const at = argv.indexOf(name);
  return at >= 0 ? argv.splice(at, 2)[1] : undefined;
};
const reason = option('--reason');
const note = option('--note');
const [cmd, ...rest] = argv;
const FILE = path.join(reader.dir, 'rejected.json');
const REASONS = { read: 'прочитано', dropped: 'бросил(а)', reading: 'читает сейчас', not_interested: 'не хочет читать', queued: 'уже в списке на прочтение' };

async function readJson(file, fallback) {
  try {
    return JSON.parse(await readFile(file, 'utf8'));
  } catch {
    return fallback;
  }
}

async function saveRejected(data) {
  await mkdir(reader.dir, { recursive: true });
  await writeFile(FILE, JSON.stringify(data, null, 2));
}

/** A book key from the database, or null; fails when the query matches several books. */
function resolve(db, query) {
  const exact = find(db, query, { exact: true });
  const keys = exact.length ? exact : find(db, query);
  if (keys.length > 1) fail(`"${query}" matches several books: ${keys.slice(0, 10).join(', ')} — use the key`);
  return keys[0] ?? null;
}

/** Normalized title → why the reader must not be offered it. */
async function blockedTitles(rejected) {
  const blocked = new Map();
  for (const r of rejected.books) for (const t of r.titles) blocked.set(t, `${REASONS[r.reason]}${r.note ? `: ${r.note}` : ''}`);
  const gr = await readJson(path.join(reader.dir, 'goodreads.json'), null);
  for (const b of gr?.books ?? []) {
    if (b.shelf === 'read' || b.shelf === 'currently-reading') blocked.set(norm(b.title), b.shelf === 'read' ? 'прочитано (Goodreads)' : 'читает сейчас (Goodreads)');
  }
  const fl = await readJson(path.join(reader.dir, 'fantlab.json'), null);
  for (const m of fl?.marks ?? []) for (const t of [m.title_ru, m.title_orig].filter(Boolean)) blocked.set(norm(t), `прочитано (ФантЛаб, ${m.mark}/10)`);
  return blocked;
}

const db = await load();
const rejected = await readJson(FILE, { books: [] });

switch (cmd) {
  case 'reject': {
    const query = rest.join(' ');
    if (!query) fail('give a title or key');
    if (!(reason in REASONS)) fail(`--reason must be one of: ${Object.keys(REASONS).join(', ')}`);
    const key = resolve(db, query);
    const titles = [...new Set([norm(query), ...(key ? titlesOf(db.books[key]) : [])])];
    const title = key ? (db.books[key].titles?.ru ?? db.books[key].titles?.en ?? db.books[key].title_orig) : query;
    const entry = { key, title, titles, reason, ...(note ? { note } : {}), date: today() };
    const existing = rejected.books.findIndex((r) => (key && r.key === key) || r.titles.includes(norm(query)));
    if (existing >= 0) rejected.books[existing] = entry;
    else rejected.books.push(entry);
    await saveRejected(rejected);
    out({ reader: reader.name, rejected: entry, total: rejected.books.length });
    break;
  }

  case 'unreject': {
    const query = rest.join(' ');
    const key = resolve(db, query);
    const before = rejected.books.length;
    rejected.books = rejected.books.filter((r) => !((key && r.key === key) || r.titles.includes(norm(query))));
    await saveRejected(rejected);
    out({ reader: reader.name, removed: before - rejected.books.length });
    break;
  }

  case 'rejected':
    out({ reader: reader.name, books: rejected.books.map(({ key, title, reason: r, note: n, date }) => ({ key, title, reason: REASONS[r], note: n, date })) });
    break;

  case 'waiting':
    out({
      reader: reader.name,
      books: rejected.books
        .filter((r) => r.reason === 'queued' || r.reason === 'reading')
        .sort((a, b) => a.date.localeCompare(b.date))
        .map(({ key, title, reason: r, note: n, date }) => ({ key, title, status: REASONS[r], note: n, since: date })),
    });
    break;

  case 'filter': {
    if (!rest.length) fail('give candidate titles or keys');
    const blocked = await blockedTitles(rejected);
    const rejectedKeys = new Map(rejected.books.filter((r) => r.key).map((r) => [r.key, `${REASONS[r.reason]}${r.note ? `: ${r.note}` : ''}`]));
    const result = rest.map((query) => {
      const key = find(db, query, { exact: true })[0] ?? null;
      const names = [norm(query), ...(key ? titlesOf(db.books[key]) : [])];
      const why = (key && rejectedKeys.get(key)) ?? names.map((n) => blocked.get(n)).find(Boolean);
      return { query, key, ok: !why, ...(why ? { blocked: why } : {}) };
    });
    out({ reader: reader.name, offer: result.filter((r) => r.ok).map((r) => r.query), blocked: result.filter((r) => !r.ok) });
    break;
  }

  default:
    fail('usage: node reader.mjs [--reader <name>] reject <title> --reason read|dropped|reading|not_interested|queued [--note <why>] | unreject <title> | rejected | waiting | filter <title> ...');
}
