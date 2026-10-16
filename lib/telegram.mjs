// Telegram Desktop JSON exports of the reader's own channel.
//
// A channel export has the posts only. Comments live in the channel's linked
// discussion group: export that group instead — it holds every post (auto-forwarded
// from the channel) and the comment threads under them.
// Only the reader's own comments are kept (posted as the channel or as the group itself,
// or by `me`); other people's comments are counted and dropped — including people who
// comment as their own channels.

const flatten = (t) => (Array.isArray(t) ? t.map((p) => (typeof p === 'string' ? p : p.text ?? '')).join('') : t ?? '');

export function parseExport(exp, { me } = {}) {
  if (!Array.isArray(exp?.messages)) throw new Error('not a Telegram Desktop JSON export (no "messages")');
  const messages = exp.messages.filter((m) => m.type === 'message');
  const isDiscussion = /group/.test(exp.type ?? '');
  const post = (m) => ({ id: m.id, date: m.date?.slice(0, 10), text: flatten(m.text).trim() });

  if (!isDiscussion) {
    return { kind: 'channel', name: exp.name, posts: messages.map(post).filter((p) => p.text), dropped_comments: 0 };
  }

  const byId = new Map(messages.map((m) => [m.id, m]));
  // The reader's channel is the one whose posts are auto-forwarded into the group most often
  // (older exports without "forwarded_from": the channel with the most top-level messages).
  const topLevel = messages.filter((m) => !m.reply_to_message_id && String(m.from_id ?? '').startsWith('channel'));
  const forwarded = topLevel.filter((m) => m.forwarded_from);
  const counts = new Map();
  for (const m of forwarded.length ? forwarded : topLevel) counts.set(m.from_id, (counts.get(m.from_id) ?? 0) + 1);
  const channel = [...counts].sort((a, b) => b[1] - a[1])[0]?.[0];
  const own = new Set([`channel${exp.id}`, channel].filter(Boolean));
  const fromChannel = (m) => own.has(m.from_id);
  const isMine = (m) => fromChannel(m) || (me && (m.from === me || m.from_id === me));
  const rootOf = (m) => {
    let cur = m;
    for (let hops = 0; cur?.reply_to_message_id && hops < 500; hops++) cur = byId.get(cur.reply_to_message_id);
    return cur;
  };

  // Roots: the channel's posts as they arrive in the group (sent as the channel, not a reply).
  const posts = new Map();
  for (const m of messages) if (fromChannel(m) && !m.reply_to_message_id) posts.set(m.id, { ...post(m), comments: [] });

  let dropped = 0;
  for (const m of messages) {
    if (!m.reply_to_message_id) continue;
    const root = rootOf(m);
    const target = root && posts.get(root.id);
    const text = flatten(m.text).trim();
    if (!target || !text) continue;
    if (isMine(m)) target.comments.push({ date: m.date?.slice(0, 10), text });
    else dropped++;
  }

  return {
    kind: 'discussion',
    name: exp.name,
    posts: [...posts.values()].filter((p) => p.text || p.comments.length),
    dropped_comments: dropped,
  };
}
