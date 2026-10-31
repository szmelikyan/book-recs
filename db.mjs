#!/usr/bin/env node
// The translations database (data/books.json) and the mode check.
//
//   node db.mjs list
//   node db.mjs get <key | part of any title>
//   node db.mjs upsert '<book json, optional "key">'   merge fields into a book (creates it if new)
//   node db.mjs add-translation <key> '<translation json>'
//   node db.mjs check <key> [ru | ru+en]                verdict for the reader's mode
//   node db.mjs check-many <ru|ru+en> <key> ...    batch of the same verdicts
//   node db.mjs audit                                   books with missing facts or stale checks
//
// JSON arguments may also be given as @path/to/file.json.
import { readFile } from 'node:fs/promises';
import { loadConfig, out, fail } from './lib/paths.mjs';
import { check, MODES } from './lib/rules.mjs';
import { load, save, find, upsertBook, addTranslation, invalidTranslation } from './lib/store.mjs';

async function json(arg) {
  if (!arg) fail('missing JSON argument');
  const text = arg.startsWith('@') ? await readFile(arg.slice(1), 'utf8') : arg;
  try {
    return JSON.parse(text);
  } catch (e) {
    fail(`invalid JSON: ${e.message}`);
  }
}

const [cmd, ...args] = process.argv.slice(2);
const db = await load();

switch (cmd) {
  case 'list':
    out(Object.entries(db.books).map(([key, b]) => ({ key, title: b.titles?.ru ?? b.titles?.en ?? b.title_orig, author: b.author, translations: (b.translations ?? []).length })));
    break;

  case 'get':
    out(find(db, args.join(' ')).map((key) => ({ key, ...db.books[key] })));
    break;

  case 'upsert': {
    const key = upsertBook(db, await json(args[0]));
    await save(db);
    out({ key, ...db.books[key] });
    break;
  }

  case 'add-translation': {
    const [key, arg] = args;
    if (!db.books[key]) fail(`no book "${key}" — upsert it first`);
    const t = await json(arg);
    const error = invalidTranslation(t);
    if (error) fail(error);
    const translations = addTranslation(db, key, t);
    await save(db);
    out({ key, translations });
    break;
  }

  case 'check-many': {
    const [mode, ...keys] = args;
    if (!(mode in MODES) || !keys.length) fail('usage: node db.mjs check-many <ru|ru+en> <key> ...');
    out(keys.map((key) => {
      const book = db.books[key];
      return book ? { key, mode, ...check(book, mode) } : { key, error: 'not found' };
    }));
    break;
  }

  case 'check': {
    const [key, modeArg] = args;
    const book = db.books[key];
    if (!book) fail(`no book "${key}"`);
    const mode = modeArg ?? (await loadConfig()).default_mode ?? 'ru';
    out({ key, mode, ...check(book, mode) });
    break;
  }

  case 'audit': {
    // What the database still lacks: unresolved verdicts, missing facts, stale checks.
    const staleBefore = new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10);
    const report = [];
    for (const [key, book] of Object.entries(db.books)) {
      const issues = [];
      for (const mode of Object.keys(MODES)) {
        const r = check(book, mode);
        if (r.verdict === 'unknown') issues.push(`${mode}: unknown`);
        for (const n of r.needs) if (!issues.includes(`needs ${n}`)) issues.push(`needs ${n}`);
      }
      const stale = (book.translations ?? []).filter((t) => t.checked && t.checked < staleBefore).length;
      if (stale) issues.push(`${stale} translation(s) not checked for 30+ days`);
      if (issues.length) report.push({ key, title: book.titles?.ru ?? book.title_orig, issues });
    }
    out({ books: Object.keys(db.books).length, with_issues: report.length, report });
    break;
  }

  default:
    fail('usage: node db.mjs list | get <query> | upsert <json> | add-translation <key> <json> | check <key> [ru|ru+en] | check-many <ru|ru+en> <key> ... | audit');
}
