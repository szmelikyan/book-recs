#!/usr/bin/env node
// Open Library search: does a book exist, in which languages it has editions.
//   node openlibrary.mjs search "<title> [author]"
import { get } from './lib/http.mjs';
import { out, fail } from './lib/paths.mjs';

const q = process.argv.slice(3).join(' ');
if (process.argv[2] !== 'search' || !q) fail('usage: node openlibrary.mjs search "<title> [author]"');

const fields = 'key,title,author_name,first_publish_year,language,edition_count';
const r = await get(`https://openlibrary.org/search.json?q=${encodeURIComponent(q)}&fields=${fields}&limit=8`, { cacheDays: 7 });
out((r?.docs ?? []).map((d) => ({
  title: d.title,
  author: (d.author_name ?? []).join(', '),
  first_published: d.first_publish_year ?? null,
  edition_langs: d.language ?? [], // ISO 639-2: eng, rus, chi, kor, jpn...
  editions: d.edition_count,
  url: `https://openlibrary.org${d.key}`,
})));
