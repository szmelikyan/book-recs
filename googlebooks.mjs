#!/usr/bin/env node
// Google Books search, checked on the fly. Results are never written to disk:
// the Google APIs terms forbid building a database or keeping copies.
//   node googlebooks.mjs search "<title> [author]" [--lang ru|en]
import { get } from './lib/http.mjs';
import { out, fail, loadConfig } from './lib/paths.mjs';

const args = process.argv.slice(2);
const langAt = args.indexOf('--lang');
const lang = langAt >= 0 ? args.splice(langAt, 2)[1] : null;
const [cmd, ...rest] = args;
const q = rest.join(' ');
if (cmd !== 'search' || !q) fail('usage: node googlebooks.mjs search "<title> [author]" [--lang ru|en]');

const { google_books_key: key } = await loadConfig();
const url = `https://www.googleapis.com/books/v1/volumes?q=${encodeURIComponent(q)}&maxResults=10&printType=books${lang ? `&langRestrict=${lang}` : ''}${key ? `&key=${key}` : ''}`;
let r;
try {
  r = await get(url); // no cache on purpose
} catch (e) {
  if (/^429/.test(e.message)) fail(`Google Books quota exceeded${key ? '' : ' — anonymous requests share a small quota; add "google_books_key" to config/config.json'}. Use fantlab.mjs / openlibrary.mjs meanwhile.`);
  throw e;
}
out((r?.items ?? []).map(({ volumeInfo: v }) => ({
  title: [v.title, v.subtitle].filter(Boolean).join(': '),
  authors: v.authors ?? [],
  publisher: v.publisher ?? null,
  published: v.publishedDate ?? null,
  lang: v.language,
  pages: v.pageCount ?? null,
})));
