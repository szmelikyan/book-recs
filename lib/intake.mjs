// Parses lines like
//   Благословение небожителей — RU — фан — полный — удалён
//   Всеведущий читатель — RU — фан — в процессе, 300 из 551
// into { title, translation, errors }. Fields after the title can come in any order.

// Fields are split by an em/en dash, "|", tab or ";". A spaced hyphen splits only when none of
// those appear — so "Я - персонаж массовки — RU — фан" keeps the hyphen inside the title.
const SPLIT = /\s+[—–]\s+|\s*\|\s*|\t+|;\s*/;
const SPLIT_HYPHEN = /\s+-\s+|;\s*/;

function lang(s) {
  if (/^(ru|rus|рус|ру|русский|на русском)$/.test(s)) return 'ru';
  if (/^(en|eng|англ|англ\.|английский|на английском)$/.test(s)) return 'en';
  return null;
}

function type(s) {
  if (/фан|любит|^лп$|^fan/.test(s)) return 'fan';
  if (/офиц|official|издани/.test(s)) return 'official';
  return null;
}

function status(s) {
  if (/заброш|замороз|заморож|брош|дропн|abandon|frozen/.test(s)) return 'abandoned';
  if (/процесс|онгоинг|ongoing|переводится|выходит/.test(s)) return 'in_progress';
  if (/^(полный|полностью|завершён|завершен|закончен|переведён полностью|full|complete)/.test(s)) return 'full';
  return null;
}

export function parseLine(line) {
  const text = line.trim();
  if (!text || text.startsWith('#')) return null;
  const parts = text.split(/[—–|\t]/.test(text) ? SPLIT : SPLIT_HYPHEN);
  const [title, ...rest] = parts.map((s) => s.trim()).filter(Boolean);
  const t = {};
  for (const raw of rest) {
    const s = raw.toLowerCase();
    t.lang ??= lang(s);
    t.type ??= type(s);
    t.status ??= status(s);
    const ch = s.match(/(\d+)\s*(?:из|\/|of)\s*(\d+)/) ?? s.match(/(\d+)\s*гл/);
    if (ch) t.chapters = ch[2] ? { done: Number(ch[1]), total: Number(ch[2]) } : { done: Number(ch[1]) };
    if (/не\s+удал/.test(s)) t.deleted = false;
    else if (/удал/.test(s)) t.deleted = true;
    if (/не\s+(урезан|сокращ)/.test(s)) t.cut = false;
    else if (/урезан|сокращ|цензур/.test(s)) t.cut = true;
  }
  if (!t.status && t.chapters) t.status = 'in_progress';
  for (const k of Object.keys(t)) if (t[k] == null) delete t[k];
  const errors = ['lang', 'type', 'status'].filter((f) => !t[f]).map((f) => `не понял ${{ lang: 'язык', type: 'тип (фан/офиц)', status: 'статус' }[f]}`);
  return { title, translation: t, errors };
}
