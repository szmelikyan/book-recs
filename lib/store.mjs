// data/books.json: load, save, look up, and merge books and translations.
import { readFile, writeFile, rename } from 'node:fs/promises';
import path from 'node:path';
import { DATA } from './paths.mjs';
import { LANGS, TYPES, STATUSES } from './rules.mjs';

const FILE = path.join(DATA, 'books.json');
export const today = () => new Date().toISOString().slice(0, 10);

export async function load() {
  try {
    return JSON.parse(await readFile(FILE, 'utf8'));
  } catch (e) {
    if (e.code === 'ENOENT') return { books: {} };
    throw e;
  }
}

export async function save(db) {
  const tmp = FILE + '.tmp';
  await writeFile(tmp, JSON.stringify(db, null, 2) + '\n');
  await rename(tmp, FILE);
}

export function slug(s) {
  return String(s).toLowerCase().normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').replace(/^-|-$/g, '');
}

export const norm = (s) => String(s ?? '').toLowerCase().replace(/ё/g, 'е').replace(/[«»"'„“”.,:!?]/g, '').replace(/\s+/g, ' ').trim();

/**
 * Keys of books whose key or any title matches the query. An exact title or key match wins;
 * otherwise titles containing the query — unless { exact: true }, which imports use so a short
 * title never attaches to a different book.
 */
export function find(db, query, { exact = false } = {}) {
  if (db.books[query]) return [query];
  const q = norm(query);
  const titles = ([key, b]) => [key, b.title_orig, b.titles?.ru, b.titles?.en, ...(b.titles?.other ?? [])].filter(Boolean).map(norm);
  const entries = Object.entries(db.books);
  const same = entries.filter((e) => titles(e).includes(q)).map(([k]) => k);
  if (same.length || exact) return same;
  return entries.filter((e) => titles(e).some((t) => t.includes(q))).map(([k]) => k);
}

/** Every name a book goes by, normalized for matching. */
export function titlesOf(book) {
  return [book.title_orig, book.titles?.ru, book.titles?.en, ...(book.titles?.other ?? [])].filter(Boolean).map(norm);
}

// Objects merge one level deep (titles, lgbt, ao3...); arrays and scalars are replaced.
function merge(into, from) {
  for (const [k, v] of Object.entries(from)) {
    if (v && typeof v === 'object' && !Array.isArray(v) && into[k] && typeof into[k] === 'object') into[k] = { ...into[k], ...v };
    else into[k] = v;
  }
  return into;
}

export function upsertBook(db, book) {
  const { key: given, ...fields } = book;
  const key = given ?? slug(`${fields.title_orig ?? fields.titles?.en ?? fields.titles?.ru}-${fields.author ?? ''}`);
  db.books[key] = merge(db.books[key] ?? { translations: [], added: today() }, fields);
  db.books[key].updated = today();
  return key;
}

/** Returns an error message, or null when the translation is valid. */
export function invalidTranslation(t) {
  for (const [f, allowed] of [['lang', LANGS], ['type', TYPES], ['status', STATUSES]]) {
    if (!allowed.includes(t[f])) return `translation "${f}" must be one of ${allowed.join(', ')} (got ${JSON.stringify(t[f])})`;
  }
  if ('cut' in t && typeof t.cut !== 'boolean') return '"cut" must be true or false';
  return null;
}

// Same translation = same language and type, and the same identity:
// publisher + year for official editions; team or source for fan translations.
// A fan entry without team/source matches any fan entry of that language without one.
export function sameTranslation(a, b) {
  if (a.lang !== b.lang || a.type !== b.type) return false;
  if (a.type === 'official') return a.publisher === b.publisher && a.year === b.year;
  return (a.team ?? a.source ?? null) === (b.team ?? b.source ?? null);
}

export function addTranslation(db, key, t) {
  const book = db.books[key];
  const list = (book.translations ??= []);
  const existing = list.find((x) => sameTranslation(x, t));
  if (existing) Object.assign(existing, t, { checked: today() });
  else list.push({ found: today(), checked: today(), deleted: false, ...t });
  book.updated = today();
  return list;
}
