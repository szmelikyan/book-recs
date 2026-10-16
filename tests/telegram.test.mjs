import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseExport } from '../lib/telegram.mjs';

const discussion = {
  name: 'Мои отзывы Chat',
  type: 'private_supergroup',
  messages: [
    { id: 1, type: 'service', action: 'migrate_from_group' },
    { id: 10, type: 'message', date: '2026-01-05T10:00:00', from: 'Мои отзывы', from_id: 'channel77', text: ['Дочитала ', { type: 'bold', text: 'Небожителей' }] },
    { id: 11, type: 'message', date: '2026-01-05T11:00:00', from: 'Аня', from_id: 'user1', reply_to_message_id: 10, text: 'а мне не зашло' },
    { id: 12, type: 'message', date: '2026-01-05T12:00:00', from: 'Мои отзывы', from_id: 'channel77', reply_to_message_id: 11, text: 'финал всё искупает, 10/10' },
    { id: 13, type: 'message', date: '2026-01-05T13:00:00', from: 'Света', from_id: 'user42', reply_to_message_id: 12, text: 'и экстры тоже читать' },
    { id: 14, type: 'message', date: '2026-01-05T14:00:00', from: 'Канал переводчицы', from_id: 'channel99', reply_to_message_id: 10, text: 'спасибо за отзыв о переводе!' },
    { id: 20, type: 'message', date: '2026-02-01T10:00:00', from: 'Мои отзывы', from_id: 'channel77', text: 'Брошено: «Хаски», затянуто' },
  ],
};

test('discussion export: posts get their own comment threads, others are dropped', () => {
  const r = parseExport(discussion);
  assert.equal(r.kind, 'discussion');
  assert.deepEqual(r.posts.map((p) => p.id), [10, 20]);
  assert.deepEqual(r.posts[0].comments.map((c) => c.text), ['финал всё искупает, 10/10']);
  assert.equal(r.dropped_comments, 3); // Аня, Света without --me, and another channel
});

test('--me keeps the reader\'s personal comments too', () => {
  const r = parseExport(discussion, { me: 'Света' });
  assert.deepEqual(r.posts[0].comments.map((c) => c.text), ['финал всё искупает, 10/10', 'и экстры тоже читать']);
  assert.equal(r.dropped_comments, 2);
});

test('channel export: posts only', () => {
  const r = parseExport({ name: 'Мои отзывы', type: 'private_channel', messages: [{ id: 1, type: 'message', date: '2026-01-01T00:00:00', text: 'пост' }] });
  assert.equal(r.kind, 'channel');
  assert.deepEqual(r.posts, [{ id: 1, date: '2026-01-01', text: 'пост' }]);
});

test('not an export', () => {
  assert.throws(() => parseExport({}), /not a Telegram Desktop JSON export/);
});
