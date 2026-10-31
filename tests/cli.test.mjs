// End-to-end: the CLI scripts against a temporary data folder (no network).
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir;
const run = (script, ...args) => JSON.parse(execFileSync('node', [path.join(ROOT, script), ...args], { env: { ...process.env, BOOK_RECS_DATA: dir }, encoding: 'utf8' }));

before(() => { dir = mkdtempSync(path.join(tmpdir(), 'book-recs-')); });
after(() => rmSync(dir, { recursive: true, force: true }));

test('upsert, add an official edition, check both modes', () => {
  run('db.mjs', 'upsert', JSON.stringify({ key: 'tgcf', title_orig: '天官赐福', titles: { ru: 'Благословение небожителей' }, orig_lang: 'zh', lgbt: { value: true }, same_sex_leads: { value: true }, ao3: { works: 29655 } }));
  run('db.mjs', 'add-translation', 'tgcf', JSON.stringify({ lang: 'ru', type: 'official', status: 'full', year: 2022, publisher: 'Комильфо' }));
  assert.equal(run('db.mjs', 'check', 'tgcf', 'ru').verdict, 'fail');
});

test('intake records a fan translation by title, and re-running does not duplicate it', () => {
  const file = path.join(dir, 'list.txt');
  writeFileSync(file, 'Благословение небожителей — RU — фан — полный — удалён\nНеизвестная книга — RU — фан — полный\nчто-то непонятное\n');
  const first = run('intake.mjs', file);
  assert.deepEqual(first.counts, { recorded: 1, unresolved: 1, ambiguous: 0, unparsed: 1 });
  run('intake.mjs', file);
  const [book] = run('db.mjs', 'get', 'tgcf');
  assert.equal(book.translations.filter((t) => t.type === 'fan').length, 1);
  assert.equal(run('db.mjs', 'check', 'tgcf', 'ru').verdict, 'pass');
});

test('dry run writes nothing', () => {
  const file = path.join(dir, 'dry.txt');
  writeFileSync(file, 'Благословение небожителей — EN — офиц — полный\n');
  assert.equal(run('intake.mjs', file, '--dry-run').counts.recorded, 1);
  const [book] = run('db.mjs', 'get', 'tgcf');
  assert.equal(book.translations.some((t) => t.lang === 'en'), false);
});

test('invalid translation is rejected', () => {
  assert.throws(() => execFileSync('node', [path.join(ROOT, 'db.mjs'), 'add-translation', 'tgcf', '{"lang":"de","type":"fan","status":"full"}'], { env: { ...process.env, BOOK_RECS_DATA: dir }, stdio: 'pipe' }));
});

test('audit lists books with missing facts', () => {
  run('db.mjs', 'upsert', JSON.stringify({ key: 'x', title_orig: 'X', orig_lang: 'zh' }));
  run('db.mjs', 'add-translation', 'x', JSON.stringify({ lang: 'ru', type: 'official', status: 'full', year: 2025, publisher: 'P' }));
  const a = run('db.mjs', 'audit');
  assert.ok(a.report.find((r) => r.key === 'x').issues.includes('needs lgbt'));
});

// A batch must preserve the single-book verdict and handle missing keys explicitly.
test('check-many agrees with check and reports absent books', () => {
  const results = run('db.mjs', 'check-many', 'ru', 'tgcf', 'missing-key');
  assert.deepEqual(results[0], run('db.mjs', 'check', 'tgcf', 'ru'));
  assert.equal(results[1].error, 'not found');
});

test('compact profile returns source paths without personal text or library lists', () => {
  const full = run('import.mjs', 'profile');
  const compact = run('import.mjs', 'profile', '--compact');
  assert.equal(compact.dir, full.dir);
  assert.equal(compact.taste_file, full.taste_file);
  assert.equal(compact.notes_file, full.notes_file);
  assert.equal('notes' in compact, false);
  assert.equal('goodreads' in compact, false);
  const named = run('import.mjs', 'profile', '--compact', '--reader', 'Тест');
  assert.equal(named.reader, 'тест');
  assert.notEqual(named.dir, compact.dir);
});
