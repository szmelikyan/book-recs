#!/usr/bin/env node
// Rulate collections a person sends (e.g. a team's "completed projects" list).
// robots.txt allows collection pages; we read only those, page by page, and keep
// facts — title, original language, translation status, genres, tags — never text or links.
//
//   node rulate.mjs collection <id | url>              parse and summarise
//   node rulate.mjs collection <id | url> --import     also write the books and translations to the database
import { get } from './lib/http.mjs';
import { out, fail } from './lib/paths.mjs';
import { load, save, find, upsertBook, addTranslation, slug } from './lib/store.mjs';
import { parsePage, text } from './lib/rulate.mjs';

const BASE = 'https://tl.rulate.ru';
async function collection(idOrUrl) {
  const id = String(idOrUrl).match(/(\d+)\/?$/)?.[1] ?? String(idOrUrl).match(/collection\/(\d+)/)?.[1];
  if (!id) fail(`not a collection id or URL: ${idOrUrl}`);
  const first = await get(`${BASE}/collection/${id}`, { text: true, cacheDays: 1 });
  const name = text(first.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? '').split(' - Коллекция')[0];
  const lastPage = Math.max(1, ...[...first.matchAll(/Book_page=(\d+)/g)].map((m) => Number(m[1])));
  const books = parsePage(first);
  for (let p = 2; p <= lastPage; p++) books.push(...parsePage(await get(`${BASE}/collection/${id}?Book_page=${p}`, { text: true, cacheDays: 1 })));
  return { id, name, pages: lastPage, books };
}

const args = process.argv.slice(2);
if (args[0] !== 'collection' || !args[1]) fail('usage: node rulate.mjs collection <id | url> [--import]');
const c = await collection(args[1]);
const unknownStatus = c.books.filter((b) => !b.status);

if (!args.includes('--import')) {
  const byStatus = Object.fromEntries(Object.entries(Object.groupBy(c.books, (b) => b.status ?? 'unknown')).map(([k, v]) => [k, v.length]));
  const byLang = Object.fromEntries(Object.entries(Object.groupBy(c.books, (b) => b.orig_lang ?? b.category)).map(([k, v]) => [k, v.length]));
  out({ name: c.name, pages: c.pages, books: c.books.length, by_status: byStatus, by_lang: byLang, unknown_status: unknownStatus.map((b) => `${b.title_ru}: ${b.status_raw}`), unknown_lang: c.books.filter((b) => !b.orig_lang).map((b) => `${b.title_ru} (${b.title_alt ?? ''}): ${b.category}; ${b.status_raw}`), sample: c.books.slice(0, 2) });
} else {
  const db = await load();
  const result = { created: 0, updated: 0, skipped: [] };
  for (const b of c.books) {
    if (!b.status || !b.title_ru) { result.skipped.push(`${b.title_ru || '?'}: ${b.status_raw || 'no status'}`); continue; }
    const keys = [...new Set([...find(db, b.title_ru, { exact: true }), ...(b.title_alt ? find(db, b.title_alt, { exact: true }) : [])])];
    if (keys.length > 1) { result.skipped.push(`${b.title_ru}: matches ${keys.join(', ')}`); continue; }
    const key = keys[0] ?? upsertBook(db, {
      key: slug(b.title_alt || b.title_ru),
      titles: { ru: b.title_ru, ...(b.title_alt ? { en: b.title_alt } : {}) },
      orig_lang: b.orig_lang,
      genres: b.genres,
      tags: b.tags,
      popularity: { rulate_likes: b.likes },
    });
    if (keys.length) result.updated++; else result.created++;
    // An "Авторские" book is a Russian original: the original itself is the text, no translation to record.
    if (b.orig_lang !== 'ru') {
      addTranslation(db, key, { lang: 'ru', type: 'fan', status: b.status, ...(b.chapters ? { chapters: b.status === 'full' ? { done: b.chapters, total: b.chapters } : { done: b.chapters } } : {}), team: b.translator, source_type: 'rulate', evidence: `коллекция Rulate «${c.name}»: ${b.status_raw}` });
    }
  }
  await save(db);
  out({ collection: c.name, books: c.books.length, ...result });
}
