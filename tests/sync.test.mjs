// Merging the knowledge base of two readers' copies, through git with the real merge driver.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync, readFileSync, cpSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { mergeBooks } from '../lib/merge-json.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tr = (extra) => ({ lang: 'ru', type: 'fan', status: 'full', checked: '2026-10-01', ...extra });

test('books added or changed in either copy all survive; deleted unchanged books stay deleted', () => {
  const base = { books: { a: { updated: '2026-10-01', titles: { ru: 'А' }, translations: [] }, gone: { updated: '2026-10-01' } } };
  const ours = { books: { a: { updated: '2026-10-02', titles: { ru: 'А', en: 'A' }, translations: [tr({ status: 'in_progress' })] }, mine: { updated: '2026-10-02' } } };
  const theirs = {
    books: {
      a: { updated: '2026-10-03', titles: { ru: 'А!' }, lgbt: { value: true }, translations: [tr({ checked: '2026-10-03' }), tr({ type: 'official', publisher: 'X', year: 2024 })] },
      gone: { updated: '2026-10-01' },
      theirs: { updated: '2026-10-03' },
    },
  };
  const m = mergeBooks(base, ours, theirs).books;
  assert.deepEqual(Object.keys(m).sort(), ['a', 'mine', 'theirs']); // "gone" was removed in ours and untouched in theirs
  assert.deepEqual(m.a.titles, { ru: 'А!', en: 'A' });
  assert.deepEqual(m.a.lgbt, { value: true });
  assert.equal(m.a.translations.length, 2);
  assert.equal(m.a.translations.find((t) => t.type === 'fan').status, 'full'); // the later check wins
});

test('sync.mjs pulls the other copy and merges books.json without conflicts', () => {
  const dir = mkdtempSync(path.join(tmpdir(), 'book-recs-sync-'));
  try {
    const one = path.join(dir, 'one');
    const two = path.join(dir, 'two');
    const sh = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8' });
    mkdirSync(path.join(one, 'data'), { recursive: true });
    mkdirSync(path.join(one, 'config'));
    for (const f of ['sync.mjs', 'lib', '.gitattributes']) cpSync(path.join(ROOT, f), path.join(one, f), { recursive: true });
    writeFileSync(path.join(one, '.gitignore'), 'config/config.json\n');
    writeFileSync(path.join(one, 'data/books.json'), JSON.stringify({ books: { a: { updated: '2026-10-01', translations: [] } } }, null, 2) + '\n');
    sh(one, 'init', '-q', '-b', 'main');
    sh(one, 'add', '-A');
    sh(one, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'base');
    cpSync(one, two, { recursive: true });
    const add = (copy, key) => {
      const f = path.join(copy, 'data/books.json');
      const db = JSON.parse(readFileSync(f, 'utf8'));
      db.books[key] = { updated: '2026-10-02', translations: [] };
      writeFileSync(f, JSON.stringify(db, null, 2) + '\n');
      sh(copy, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qam', key);
    };
    add(one, 'from-one');
    add(two, 'from-two');
    writeFileSync(path.join(one, 'config/config.json'), JSON.stringify({ sync_with: [two] }));
    const env = { ...process.env, GIT_AUTHOR_NAME: 't', GIT_AUTHOR_EMAIL: 't@t', GIT_COMMITTER_NAME: 't', GIT_COMMITTER_EMAIL: 't@t' };
    const r = JSON.parse(execFileSync('node', [path.join(one, 'sync.mjs')], { cwd: one, env, encoding: 'utf8' }));
    assert.deepEqual(r[0].changed, ['data/books.json']);
    const books = JSON.parse(readFileSync(path.join(one, 'data/books.json'), 'utf8')).books;
    assert.deepEqual(Object.keys(books).sort(), ['a', 'from-one', 'from-two']);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
