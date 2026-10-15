import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseLine } from '../lib/intake.mjs';

test('full fan translation, deleted', () => {
  assert.deepEqual(parseLine('Благословение небожителей — RU — фан — полный — удалён'), {
    title: 'Благословение небожителей',
    translation: { lang: 'ru', type: 'fan', status: 'full', deleted: true },
    errors: [],
  });
});

test('in progress with chapters', () => {
  const p = parseLine('Всеведущий читатель — RU — фан — в процессе, 300 из 551');
  assert.deepEqual(p.translation, { lang: 'ru', type: 'fan', status: 'in_progress', chapters: { done: 300, total: 551 } });
});

test('chapters alone imply in progress', () => {
  assert.equal(parseLine('Хаски — ру — фан — 120/310').translation.status, 'in_progress');
});

test('abandoned', () => {
  assert.equal(parseLine('Хаски и его учитель белый кот — RU — фан — заброшен').translation.status, 'abandoned');
});

test('confirmed cut official edition', () => {
  const p = parseLine('Магистр дьявольского культа | ru | официальный | полный | урезан');
  assert.deepEqual(p.translation, { lang: 'ru', type: 'official', status: 'full', cut: true });
});

test('"не урезан" and "не удалён" are negatives', () => {
  const p = parseLine('Книга — RU — офиц — полный — не урезан — не удалён');
  assert.equal(p.translation.cut, false);
  assert.equal(p.translation.deleted, false);
});

test('hyphen inside a title does not split it', () => {
  assert.equal(parseLine('Система «Спаси-Себя-Сам» — RU — фан — полный').title, 'Система «Спаси-Себя-Сам»');
});

test('spaced hyphen inside a title stays when fields use em dashes', () => {
  assert.equal(parseLine('Я - персонаж массовки, но я был первой любовью главного героя — RU — фан — полный').title, 'Я - персонаж массовки, но я был первой любовью главного героя');
});

test('spaced hyphens split fields when no em dash is used', () => {
  assert.deepEqual(parseLine('Хаски - ru - фан - полный').translation, { lang: 'ru', type: 'fan', status: 'full' });
});

test('missing fields are reported', () => {
  assert.deepEqual(parseLine('Какая-то книга — полный').errors, ['не понял язык', 'не понял тип (фан/офиц)']);
});

test('blank lines and comments are skipped', () => {
  assert.equal(parseLine('   '), null);
  assert.equal(parseLine('# заметка'), null);
});
