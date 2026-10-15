#!/usr/bin/env node
// Fandom sizes from AO3's Books & Literature fandom list: one page, at most once a month.
//   node ao3.mjs refresh [--force]     download the list into data/fandoms.json
//   node ao3.mjs find "<title>"        fandom tags matching a title, largest first
import { readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { get } from './lib/http.mjs';
import { DATA, out, fail } from './lib/paths.mjs';
import { BIG_FANDOM_WORKS } from './lib/rules.mjs';

const FILE = path.join(DATA, 'fandoms.json');
const URL_BOOKS = 'https://archiveofourown.org/media/Books%20*a*%20Literature/fandoms';

const decode = (s) => s.replace(/&amp;/g, '&').replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');

async function load() {
  try {
    return JSON.parse(await readFile(FILE, 'utf8'));
  } catch {
    return null;
  }
}

async function refresh(force) {
  const current = await load();
  const ageDays = current ? (Date.now() - Date.parse(current.fetched)) / 864e5 : Infinity;
  if (!force && ageDays < 30) return { skipped: `list is ${Math.floor(ageDays)} days old; refresh at most once a month (--force to override)` };
  const html = await get(URL_BOOKS, { text: true });
  const tags = [...html.matchAll(/<a class="tag" href="[^"]*">([^<]*)<\/a>\s*\((\d+)\)/g)]
    .map(([, tag, n]) => ({ tag: decode(tag), works: Number(n) }))
    .sort((a, b) => b.works - a.works);
  if (tags.length < 1000) fail(`only ${tags.length} tags parsed — AO3 page layout may have changed`);
  await writeFile(FILE, JSON.stringify({ fetched: new Date().toISOString().slice(0, 10), source: URL_BOOKS, tags }, null, 1));
  return { fetched: tags.length };
}

async function find(q) {
  const data = await load();
  if (!data) fail('no data/fandoms.json — run: node ao3.mjs refresh');
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const hits = data.tags.filter(({ tag }) => words.every((w) => tag.toLowerCase().includes(w))).slice(0, 10);
  return {
    as_of: data.fetched,
    big_fandom_from: BIG_FANDOM_WORKS,
    // Prefer the tag of the book itself ("Title - Author") over "All Media Types" / "& Related Fandoms".
    hits: hits.map((h) => ({ ...h, book_tag: / - /.test(h.tag) && !/All Media|& Related/.test(h.tag) })),
  };
}

const [cmd, ...args] = process.argv.slice(2);
switch (cmd) {
  case 'refresh': out(await refresh(args.includes('--force'))); break;
  case 'find': out(await find(args.join(' '))); break;
  default: fail('usage: node ao3.mjs refresh [--force] | find "<title>"');
}
