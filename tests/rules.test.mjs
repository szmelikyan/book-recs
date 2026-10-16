import { test } from 'node:test';
import assert from 'node:assert/strict';
import { probablyCut, check } from '../lib/rules.mjs';

const tgcf = {
  title_orig: '天官赐福', orig_lang: 'zh',
  lgbt: { value: true }, same_sex_leads: { value: true }, ao3: { works: 29655 },
  translations: [
    { lang: 'ru', type: 'official', status: 'full', year: 2022, publisher: 'Комильфо' },
    { lang: 'en', type: 'official', status: 'full', year: 2021, publisher: 'Seven Seas' },
  ],
};

test('LGBT book: official RU edition from 2022 is probably cut', () => {
  assert.equal(probablyCut(tgcf, tgcf.translations[0]), true);
});

test('LGBT book: official RU edition from 2021 is not flagged', () => {
  assert.equal(probablyCut(tgcf, { ...tgcf.translations[0], year: 2021 }), false);
});

test('English editions are never flagged', () => {
  assert.equal(probablyCut(tgcf, tgcf.translations[1]), false);
});

test('same-sex leads + big fandom: flagged from 2024, not in 2023', () => {
  const b = { ...tgcf, lgbt: { value: false } };
  assert.equal(probablyCut(b, { lang: 'ru', type: 'official', year: 2024 }), true);
  assert.equal(probablyCut(b, { lang: 'ru', type: 'official', year: 2023 }), false);
});

test('same-sex leads but fandom under 3000: not flagged', () => {
  const b = { ...tgcf, lgbt: { value: false }, ao3: { works: 2999 } };
  assert.equal(probablyCut(b, { lang: 'ru', type: 'official', year: 2025 }), false);
});

test('unknown same-sex flag: small fandom settles it, unknown fandom does not', () => {
  const b = { ...tgcf, lgbt: { value: false }, same_sex_leads: { value: null }, ao3: { works: 0 } };
  assert.equal(probablyCut(b, { lang: 'ru', type: 'official', year: 2024 }), false);
  assert.equal(probablyCut({ ...b, ao3: {} }, { lang: 'ru', type: 'official', year: 2024 }), null);
});

test('unknown LGBT flag on a 2022+ edition gives null', () => {
  const b = { ...tgcf, lgbt: { value: null } };
  assert.equal(probablyCut(b, { lang: 'ru', type: 'official', year: 2023 }), null);
});

test('RU mode: only a cut official edition → fail', () => {
  const r = check({ ...tgcf, translations: [tgcf.translations[0]] }, 'ru');
  assert.equal(r.verdict, 'fail');
});

test('RU mode: cut official + full fan translation → pass on the fan translation', () => {
  const b = { ...tgcf, translations: [...tgcf.translations, { lang: 'ru', type: 'fan', status: 'full', deleted: true }] };
  const r = check(b, 'ru');
  assert.equal(r.verdict, 'pass');
  assert.equal(r.options[0].kind, 'fan');
});

test('RU+EN mode: English official edition is enough', () => {
  const r = check(tgcf, 'ru+en');
  assert.equal(r.verdict, 'pass');
  assert.equal(r.options[0].lang, 'en');
});

test('RU+EN mode: English original passes without translations', () => {
  const r = check({ orig_lang: 'en', lgbt: { value: false }, same_sex_leads: { value: false }, translations: [] }, 'ru+en');
  assert.equal(r.verdict, 'pass');
  assert.equal(r.label, 'на английском в оригинале');
});

test('in-progress fan translation passes with its own verdict and chapters in the label', () => {
  const b = { orig_lang: 'ko', translations: [{ lang: 'ru', type: 'fan', status: 'in_progress', chapters: { done: 300, total: 551 } }] };
  const r = check(b, 'ru');
  assert.equal(r.verdict, 'pass_in_progress');
  assert.match(r.label, /300 из 551/);
});

test('abandoned translation does not count', () => {
  const b = { orig_lang: 'zh', translations: [{ lang: 'ru', type: 'fan', status: 'abandoned' }] };
  assert.equal(check(b, 'ru').verdict, 'fail');
});

test('missing flags are reported as needs', () => {
  const b = { orig_lang: 'zh', translations: [{ lang: 'ru', type: 'official', status: 'full', year: 2025 }] };
  const r = check(b, 'ru');
  assert.equal(r.verdict, 'unknown');
  assert.deepEqual(r.needs.sort(), ['ao3.works', 'lgbt', 'same_sex_leads']);
});

test('Russian original whose only official edition is cut fails RU mode', () => {
  const b = { orig_lang: 'ru', lgbt: { value: true }, translations: [{ lang: 'ru', type: 'official', status: 'full', year: 2023 }] };
  assert.equal(check(b, 'ru').verdict, 'fail');
});

test('a confirmed "not cut" overrides the automatic rule', () => {
  const b = { ...tgcf, translations: [{ ...tgcf.translations[0], cut: false }] };
  assert.equal(check(b, 'ru').verdict, 'pass');
});

test('a confirmed cut applies even where the rule would not flag it', () => {
  const b = { orig_lang: 'zh', lgbt: { value: false }, same_sex_leads: { value: false }, translations: [{ lang: 'ru', type: 'official', status: 'full', year: 2019, cut: true }] };
  assert.equal(check(b, 'ru').verdict, 'fail');
});

test('a book its author is still writing says so in the label', () => {
  const r = check({ orig_lang: 'ru', lgbt: { value: false }, not_finished: true, translations: [] }, 'ru');
  assert.equal(r.label, 'на русском в оригинале (автор ещё пишет)');
});

test('Russian original with no editions recorded passes as original', () => {
  const b = { orig_lang: 'ru', lgbt: { value: false }, translations: [] };
  assert.equal(check(b, 'ru').verdict, 'pass');
});
