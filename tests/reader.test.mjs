// Rejected books and the recommendation filter, against a temporary data folder.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempSync, rmSync, mkdirSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
let dir;
const run = (script, ...args) => JSON.parse(execFileSync('node', [path.join(ROOT, script), ...args], { env: { ...process.env, BOOK_RECS_DATA: dir, BOOK_RECS_READER: '' }, encoding: 'utf8' }));

before(() => {
  dir = mkdtempSync(path.join(tmpdir(), 'book-recs-'));
  run('db.mjs', 'upsert', JSON.stringify({ key: 'mo-du', title_orig: '默读', titles: { ru: 'Безмолвное чтение', other: ['Молчаливое чтение'] }, orig_lang: 'zh' }));
  run('db.mjs', 'upsert', JSON.stringify({ key: 'po-yun', title_orig: '破云', titles: { ru: 'Поюнь' }, orig_lang: 'zh' }));
  run('db.mjs', 'upsert', JSON.stringify({ key: 'tgcf', title_orig: '天官赐福', titles: { ru: 'Благословение небожителей' }, orig_lang: 'zh' }));
});
after(() => rmSync(dir, { recursive: true, force: true }));

test('a rejected book is blocked under any of its titles, with the reason', () => {
  run('reader.mjs', 'reject', 'Поюнь', '--reason', 'not_interested', '--note', 'романтика противна');
  run('reader.mjs', 'reject', 'Молчаливое чтение', '--reason', 'read');
  const r = run('reader.mjs', 'filter', '破云', 'Безмолвное чтение', 'Благословение небожителей');
  assert.deepEqual(r.offer, ['Благословение небожителей']);
  assert.equal(r.blocked.find((b) => b.key === 'po-yun').blocked, 'не хочет читать: романтика противна');
  assert.equal(r.blocked.find((b) => b.key === 'mo-du').blocked, 'прочитано');
});

test('rejecting again updates the entry instead of adding a second one', () => {
  run('reader.mjs', 'reject', 'po-yun', '--reason', 'read');
  const list = run('reader.mjs', 'rejected').books;
  assert.equal(list.filter((b) => b.key === 'po-yun').length, 1);
  assert.equal(list.find((b) => b.key === 'po-yun').reason, 'прочитано');
});

test('unreject makes a book available again', () => {
  run('reader.mjs', 'unreject', 'Поюнь');
  assert.deepEqual(run('reader.mjs', 'filter', 'Поюнь').offer, ['Поюнь']);
});

test('books read according to Goodreads are blocked too', () => {
  mkdirSync(path.join(dir, 'reader'), { recursive: true });
  writeFileSync(path.join(dir, 'reader', 'goodreads.json'), JSON.stringify({ source: 'goodreads', books: [{ title: 'Piranesi', shelf: 'read' }, { title: 'Dune', shelf: 'to-read' }] }));
  const r = run('reader.mjs', 'filter', 'Piranesi', 'Dune');
  assert.deepEqual(r.offer, ['Dune']);
  assert.equal(r.blocked[0].blocked, 'прочитано (Goodreads)');
});

test('other readers have their own list', () => {
  assert.deepEqual(run('reader.mjs', '--reader', 'Аня', 'filter', 'Безмолвное чтение').offer, ['Безмолвное чтение']);
});

test('the profile shows the rejected list', () => {
  const p = run('import.mjs', 'profile');
  assert.ok(p.rejected.some((s) => s.startsWith('Безмолвное чтение — прочитано')));
});

test('a queued book is blocked as already on the reading list', () => {
  run('reader.mjs', 'reject', 'Благословение небожителей', '--reason', 'queued');
  const r = run('reader.mjs', 'filter', 'Благословение небожителей');
  assert.equal(r.blocked[0].blocked, 'уже в списке на прочтение');
});

test('waiting lists queued and being-read books; a dropped one leaves the list but stays blocked', () => {
  run('reader.mjs', 'reject', 'Поюнь', '--reason', 'reading');
  assert.deepEqual(run('reader.mjs', 'waiting').books.map((b) => [b.key, b.status]).sort(), [['po-yun', 'читает сейчас'], ['tgcf', 'уже в списке на прочтение']]);
  run('reader.mjs', 'reject', 'Поюнь', '--reason', 'dropped', '--note', 'скучно');
  assert.deepEqual(run('reader.mjs', 'waiting').books.map((b) => b.key), ['tgcf']);
  assert.equal(run('reader.mjs', 'filter', 'Поюнь').blocked[0].blocked, 'бросил(а): скучно');
});
