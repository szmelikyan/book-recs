#!/usr/bin/env node
// FantLab API (https://github.com/FantLab/FantLab-API): works, Russian editions, reader marks.
//
//   node fantlab.mjs search "<title>"        works matching the title
//   node fantlab.mjs work <work_id>          original language, Russian editions with year and publisher
//   node fantlab.mjs user <login | user_id> [--reader <name>]  saves the reader's marks to data/readers/<name>/fantlab.json
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { get } from './lib/http.mjs';
import { out, fail, takeReader } from './lib/paths.mjs';

const API = 'https://api.fantlab.ru';
const CACHE_DAYS = 7;

// FantLab language codes that differ from ISO 639-1.
const LANG = { cn: 'zh', kr: 'ko', jp: 'ja' };
const lang = (code) => (code ? LANG[code] ?? code : null);
const stripBB = (s) => (s ?? '').replace(/\[\/?[a-z]+(=[^\]]*)?\]/gi, '').trim();

async function search(q) {
  const items = await get(`${API}/search-works?q=${encodeURIComponent(q)}&onlymatches=1`, { cacheDays: CACHE_DAYS });
  return (items ?? []).slice(0, 15).map((w) => ({
    work_id: w.work_id,
    title_ru: w.rusname || null,
    title_orig: w.name || null,
    author: w.all_autor_rusname,
    year: w.year,
    type: w.name_eng, // novel, epic (cycle), story, comix...
  }));
}

function editionsOf(work) {
  return Object.values(work.editions_blocks ?? {})
    .flatMap((block) => block.list ?? [])
    .map((e) => ({ edition_id: e.edition_id, name: e.name, year: e.year, lang: e.lang_code, publisher: stripBB(e.publisher) }));
}

async function work(id) {
  const w = await get(`${API}/work/${id}/extended`, { cacheDays: CACHE_DAYS });
  if (!w) fail(`no work ${id}`);
  let editions = editionsOf(w);
  // A cycle often has its editions on the volumes, not on the cycle itself.
  const children = (w.children ?? []).filter((c) => c.work_id).slice(0, 12);
  if (!editions.length && children.length) {
    for (const c of children) {
      const cw = await get(`${API}/work/${c.work_id}/extended`, { cacheDays: CACHE_DAYS });
      if (cw) editions.push(...editionsOf(cw).map((e) => ({ ...e, volume: cw.work_name })));
    }
  }
  return {
    fantlab_work_id: w.work_id,
    title_ru: w.work_name,
    title_orig: w.work_name_orig || null,
    other_titles: w.work_name_alts ?? [],
    author: (w.authors ?? []).map((a) => a.name).join(', '),
    orig_lang: lang(w.lang_code),
    year: w.work_year,
    type: w.work_type,
    not_finished: !!w.work_notfinished,
    translation_langs: (w.translations ?? []).map((t) => lang(t.lang_code)),
    ru_editions: editions.filter((e) => e.lang === 'ru'),
    other_editions: editions.filter((e) => e.lang !== 'ru').length,
    url: `https://fantlab.ru/work${w.work_id}`,
  };
}

async function user(loginOrId) {
  let id = /^\d+$/.test(loginOrId) ? Number(loginOrId) : null;
  if (!id) {
    const r = await get(`${API}/userlogin?usersearch=${encodeURIComponent(loginOrId)}`);
    id = r?.user_id;
    if (!id) fail(`no FantLab user "${loginOrId}"`);
  }
  const marks = [];
  for (let page = 1; page <= 100; page++) {
    const r = await get(`${API}/user/${id}/marks?page=${page}&sort=date`);
    const items = r?.items ?? [];
    marks.push(...items.map((m) => ({
      title_ru: m.work_name, title_orig: m.work_name_orig || null, author: m.work_author, author_orig: m.work_author_orig || null,
      mark: m.mark, date: m.mark_date_iso?.slice(0, 10), type: m.work_type, year: m.work_year, work_id: m.work_id, has_review: !!m.user_work_response_flag,
    })));
    if (items.length < 200) break;
  }
  const file = path.join(reader.dir, 'fantlab.json');
  await mkdir(path.dirname(file), { recursive: true });
  await writeFile(file, JSON.stringify({ source: 'fantlab', user_id: id, imported: new Date().toISOString().slice(0, 10), marks }, null, 2));
  return { user_id: id, marks: marks.length, saved: path.relative(process.cwd(), file) };
}

const argv = process.argv.slice(2);
const reader = takeReader(argv);
const [cmd, ...args] = argv;
const arg = args.join(' ');
if (!arg) fail('usage: node fantlab.mjs search <title> | work <id> | user <login|id>');
switch (cmd) {
  case 'search': out(await search(arg)); break;
  case 'work': out(await work(arg)); break;
  case 'user': out(await user(arg)); break;
  default: fail(`unknown command ${cmd}`);
}
