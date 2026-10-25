// Parses a Rulate collection page into book facts (no text, no links).

const LANG_BY_CAT = { Китайские: 'zh', Корейские: 'ko', Японские: 'ja', Английские: 'en', Авторские: 'ru' };
const LANG_BY_FROM = { китайск: 'zh', корейск: 'ko', японск: 'ja', английск: 'en' }; // "Перевод с китайского"

export const decode = (s) => s.replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&');
export const text = (html) => decode(html.replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
const links = (html) => [...(html ?? '').matchAll(/<a [^>]*>([^<]+)<\/a>/g)].map((m) => decode(m[1]).trim());

function status(raw) {
  const s = raw.toLowerCase();
  if (s.startsWith('завершён') || s.startsWith('завершен')) return 'full';
  if (/заморож|заброш|брошен|перерыв|приостанов/.test(s)) return 'abandoned';
  if (/в работе|активен|переводится|онгоинг/.test(s)) return 'in_progress';
  return null;
}

export function parsePage(html) {
  const list = html.split("<ul class='search-results'>")[1]?.split('</ul>\n')[0] ?? '';
  return list.split(/<li><div class='th'>/).slice(1).map((li) => {
    const head = li.match(/<a href='\/book\/\d+'>([^<]+)<\/a>(?:<br\/><small[^>]*>([^<]*)<\/small>)?/);
    const statusRaw = text(li.match(/состояние перевода:([\s\S]*?)<\/em>/)?.[1] ?? '');
    const chapters = li.match(/Кол-во глав всего[^>]*>.*?<\/i>\s*([\d\s]+)\//)?.[1];
    const cat = text(li.match(/<small class='cat'>([\s\S]*?)<\/small>/)?.[1] ?? '');
    return {
      title_ru: decode(head?.[1] ?? '').replace(/(.)\s*\[[^\]]*\]\s*$/, '$1').trim(), // drop a trailing tag like [❤], not a title that is all brackets
      title_alt: head?.[2] ? decode(head[2]).trim() : null,
      orig_lang: LANG_BY_CAT[cat] ?? LANG_BY_FROM[statusRaw.match(/Перевод с (\S+?)ого/)?.[1]] ?? null,
      category: cat,
      translator: text(li.match(/Перевод от\s*<a[^>]*>([\s\S]*?)<\/a>/)?.[1] ?? '') || null,
      chapters: chapters ? Number(chapters.replace(/\s/g, '')) : null,
      status_raw: statusRaw,
      status: status(statusRaw),
      likes: Number(text(li.match(/title="Лайки">([\s\S]*?)<\/span>/)?.[1] ?? '').replace(/\s/g, '')) || 0,
      genres: links(li.match(/жанры:([\s\S]*?)<\/em>/)?.[1]),
      tags: links(li.match(/тэги:([\s\S]*?)<\/em>/)?.[1]),
    };
  });
}

