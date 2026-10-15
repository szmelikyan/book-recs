import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parsePage } from '../lib/rulate.mjs';

// Same markup as a Rulate collection page, with made-up books.
const li = (title, alt, cat, status, chapters) => `<li><div class='th'><img src='/x.jpg' /></div><p class='book-tooltip'><a href='/book/1'>${title}</a><br/><small style='color:#888'>${alt}</small></p><div class='meta'> Перевод от <a href='/users/1' class='user'><span style="color: #0300cc">team</span></a> <small class='cat'><a href='/search?cat=5'>${cat}</a></small>
<span class="label" rel="tooltip" title="Кол-во глав всего / Кол-во платных глав"><i class="icon-book icon-white"></i> ${chapters} / 10</span>
<span class="label" rel="tooltip" title="Лайки"><i class="icon-thumbs-up icon-white"></i> 1 204</span>
<p><em>состояние перевода: <span style="color: green;"><strong>${status}</strong></span></em></p>
<p><em>жанры: <a href="/g1">романтика</a>, <a href="/g2">драма</a></em></p>
<p><em>тэги: <a href="/t1">второй шанс</a></em></p>
</div></li>`;

const page = `<ul class='search-results'>
${li('Книга один [Завершено✅]', 'Book One', 'Китайские', 'Завершён (Перевод с китайского Завершено )', '1 166')}${li('Книга два', 'Book &quot;Two&quot;', 'Новеллы и ранобэ', 'Заморожен (Перевод с корейского)', 50)}</ul>
<div>footer</div>`;

test('parses titles, language, status, chapters, likes, genres and tags', () => {
  const [a, b] = parsePage(page);
  assert.equal(a.title_ru, 'Книга один');
  assert.equal(a.title_alt, 'Book One');
  assert.equal(a.orig_lang, 'zh');
  assert.equal(a.status, 'full');
  assert.equal(a.chapters, 1166);
  assert.equal(a.likes, 1204);
  assert.deepEqual(a.genres, ['романтика', 'драма']);
  assert.deepEqual(a.tags, ['второй шанс']);
  assert.equal(a.translator, 'team');

  assert.equal(b.title_alt, 'Book "Two"');
  assert.equal(b.orig_lang, 'ko', 'language falls back to "Перевод с корейского"');
  assert.equal(b.status, 'abandoned');
});
