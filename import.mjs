#!/usr/bin/env node
// Reader data imports, kept on this machine: data/reader/ for the default reader,
// data/readers/<name>/ for anyone else.
// Every command takes --reader <name> (default: "default").
//   node import.mjs readers                    the reader profiles that exist
//   node import.mjs goodreads <goodreads_library_export.csv>
//   node import.mjs telegram <result.json> [--me "<имя в Telegram>"]   export of the reader's own channel,
//                                              or of its discussion group (posts + the reader's comments)
//   node import.mjs profile [--compact]        full summary, or paths without personal text
import { mkdir, readFile, writeFile, readdir } from 'node:fs/promises';
import path from 'node:path';
import { DATA, out, fail, takeReader } from './lib/paths.mjs';
import { parseExport } from './lib/telegram.mjs';

const args = process.argv.slice(2);
const { name: readerName, dir: READER } = takeReader(args);
const today = () => new Date().toISOString().slice(0, 10);

async function save(name, value) {
  await mkdir(READER, { recursive: true });
  const file = path.join(READER, name);
  await writeFile(file, JSON.stringify(value, null, 2));
  return path.relative(process.cwd(), file);
}

// RFC 4180 CSV: quoted fields, doubled quotes, newlines inside quotes.
function parseCsv(text) {
  const rows = [];
  let row = [], field = '', quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (quoted) {
      if (c === '"' && text[i + 1] === '"') { field += '"'; i++; }
      else if (c === '"') quoted = false;
      else field += c;
    } else if (c === '"') quoted = true;
    else if (c === ',') { row.push(field); field = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(field); rows.push(row); row = []; field = '';
    } else field += c;
  }
  if (field || row.length) { row.push(field); rows.push(row); }
  const [header, ...body] = rows;
  return body.filter((r) => r.length > 1).map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), r[i] ?? ''])));
}

async function goodreads(file) {
  const rows = parseCsv(await readFile(file, 'utf8'));
  if (!rows.length || !('Exclusive Shelf' in rows[0])) fail('not a Goodreads library export (no "Exclusive Shelf" column)');
  const isbn = (s) => s.replace(/[="]/g, '') || null;
  const books = rows.map((r) => ({
    title: r.Title, author: r.Author, isbn13: isbn(r.ISBN13), isbn: isbn(r.ISBN),
    rating: Number(r['My Rating']) || null, // 0 = not rated
    shelf: r['Exclusive Shelf'], // read | currently-reading | to-read
    shelves: r.Bookshelves ? r.Bookshelves.split(',').map((s) => s.trim()) : [],
    year: Number(r['Original Publication Year'] || r['Year Published']) || null,
    date_read: r['Date Read'] || null,
    review: r['My Review'] || null,
  }));
  const saved = await save('goodreads.json', { source: 'goodreads', imported: today(), books });
  return { books: books.length, read: books.filter((b) => b.shelf === 'read').length, rated: books.filter((b) => b.rating).length, saved };
}

async function telegram(file, me) {
  let parsed;
  try {
    parsed = parseExport(JSON.parse(await readFile(file, 'utf8')), { me });
  } catch (e) {
    fail(e.message);
  }
  const { kind, name, posts, dropped_comments } = parsed;
  const saved = await save('channel.json', { source: 'telegram', kind, channel: name, imported: today(), posts });
  const comments = posts.reduce((n, p) => n + (p.comments?.length ?? 0), 0);
  return { kind, channel: name, posts: posts.length, own_comments: comments, other_comments_dropped: dropped_comments, saved };
}

async function profile(compact = false) {
  const all = await readdir(READER).catch(() => []);
  const files = all.filter((f) => f.endsWith('.json'));
  const summary = { reader: readerName, dir: path.relative(process.cwd(), READER), notes_file: path.relative(process.cwd(), path.join(READER, 'notes.md')), files };
  // sources/: everything the reader gave us about their taste, kept whole (dialogues, lists, exports).
  // notes.md indexes it; it does not replace it.
  const sources = await readdir(path.join(READER, 'sources')).catch(() => []);
  if (sources.length) summary.sources = sources.map((f) => path.relative(process.cwd(), path.join(READER, 'sources', f)));
  // notes.md: what the agent learned in earlier sessions (likes, dislikes, already read).
  if (!compact && all.includes('notes.md')) summary.notes = await readFile(path.join(READER, 'notes.md'), 'utf8');
  // taste.md: conclusions about taste the reader confirmed after feedback — read before every pick.
  summary.taste_file = path.relative(process.cwd(), path.join(READER, 'taste.md'));
  if (!compact && all.includes('taste.md')) summary.taste = await readFile(path.join(READER, 'taste.md'), 'utf8');
  if (compact) {
    summary.notes_file = path.relative(process.cwd(), path.join(READER, 'notes.md'));
    summary.sources_count = sources.length;
    return summary;
  }
  for (const f of files) {
    const d = JSON.parse(await readFile(path.join(READER, f), 'utf8'));
    if (f === 'rejected.json') {
      const why = { read: 'прочитано', dropped: 'бросил(а)', reading: 'читает сейчас', not_interested: 'не хочет', queued: 'уже в списке на прочтение' };
      summary.rejected = d.books.map((r) => `${r.title} — ${why[r.reason] ?? r.reason}${r.note ? `: ${r.note}` : ''}`);
    } else if (d.source === 'goodreads') {
      const read = d.books.filter((b) => b.shelf === 'read');
      summary.goodreads = {
        imported: d.imported,
        read: read.map((b) => `${b.title} — ${b.author}${b.rating ? ` [${b.rating}/5]` : ''}`),
        loved: read.filter((b) => b.rating >= 5).map((b) => b.title),
        disliked: read.filter((b) => b.rating && b.rating <= 2).map((b) => b.title),
        to_read: d.books.filter((b) => b.shelf === 'to-read').map((b) => `${b.title} — ${b.author}`),
        reviews: d.books.filter((b) => b.review).length,
      };
    } else if (d.source === 'fantlab') {
      summary.fantlab = {
        imported: d.imported,
        marked: d.marks.map((m) => `${m.title_ru}${m.title_orig ? ` (${m.title_orig})` : ''} — ${m.author} [${m.mark}/10]`),
        loved: d.marks.filter((m) => m.mark >= 9).map((m) => m.title_ru),
        disliked: d.marks.filter((m) => m.mark <= 4).map((m) => m.title_ru),
      };
    } else if (d.source === 'telegram') {
      summary.channel = { name: d.channel, imported: d.imported, posts: d.posts.length, file: path.relative(process.cwd(), path.join(READER, f)) };
    }
  }
  return summary;
}

const meAt = args.indexOf('--me');
const me = meAt >= 0 ? args.splice(meAt, 2)[1] : undefined;
const [cmd, arg] = args;
switch (cmd) {
  case 'readers': out(['default', ...(await readdir(path.join(DATA, 'readers')).catch(() => []))]); break;
  case 'goodreads': out(await goodreads(arg ?? fail('give the CSV path'))); break;
  case 'telegram': out(await telegram(arg ?? fail('give the result.json path'), me)); break;
  case 'profile': out(await profile(args.includes('--compact'))); break;
  default: fail('usage: node import.mjs [--reader <name>] readers | goodreads <csv> | telegram <result.json> | profile');
}
