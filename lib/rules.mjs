// The filtering rules from the spec, kept free of I/O so they can be tested.
//
// A book record (data/books.json → books[key]):
// {
//   title_orig, titles: { ru, en }, author, orig_lang: 'zh' | 'ko' | 'ja' | 'en' | 'ru' | ...,
//   lgbt:            { value: true | false | null, reason },   // LGBT+ component in the canon
//   same_sex_leads:  { value: true | false | null, reason },   // two main characters of the same sex
//   ao3:             { works, tag, checked },                  // fandom size on AO3
//   translations: [{
//     lang: 'ru' | 'en', type: 'official' | 'fan', status: 'full' | 'in_progress' | 'abandoned',
//     deleted, year, publisher, chapters: { done, total }, source_type, found, checked,
//     cut: true | false   // optional: confirmed by a person, overrides the automatic rule
//   }],
//   audio: [{ lang, type, status, chapters }]   // voice-overs: shown to the reader, not used by the filter
// }

export const LANGS = ['ru', 'en'];
export const TYPES = ['official', 'fan'];
export const STATUSES = ['full', 'in_progress', 'abandoned'];

export const BIG_FANDOM_WORKS = 3000;
export const LGBT_CUT_FROM_YEAR = 2022;
export const OTHER_CUT_FROM_YEAR = 2024;

export const MODES = {
  ru: ['ru'],
  'ru+en': ['ru', 'en'],
};

/**
 * Is this official Russian edition probably cut?
 * Returns true / false, or null when a flag needed for the decision is unknown.
 */
export function probablyCut(book, edition) {
  if (typeof edition.cut === 'boolean') return edition.cut;
  if (edition.lang !== 'ru' || edition.type !== 'official') return false;
  const year = edition.year;
  if (year == null) return null;

  const lgbt = book.lgbt?.value ?? null;
  const sameSex = book.same_sex_leads?.value ?? null;
  const works = book.ao3?.works ?? null;

  if (year >= LGBT_CUT_FROM_YEAR && lgbt === true) return true;
  if (year >= OTHER_CUT_FROM_YEAR && sameSex === true && works != null && works >= BIG_FANDOM_WORKS) return true;

  // A "no" is only certain once every flag that could make it "yes" is known.
  if (year >= LGBT_CUT_FROM_YEAR && lgbt === null) return null;
  // A fandom known to be under the threshold settles the second rule without the leads flag.
  const smallFandom = works != null && works < BIG_FANDOM_WORKS;
  if (year >= OTHER_CUT_FROM_YEAR && sameSex !== false && !smallFandom && (sameSex === null || works === null)) return null;
  return false;
}

const RANK = { full: 2, in_progress: 1 };

/** Versions of the book a reader can use in one language, best first. */
export function usableIn(book, lang) {
  const found = [];
  if (book.orig_lang === lang) {
    // The original counts unless every known Russian edition of a Russian book is probably cut
    // and nothing else (an online original, say) is recorded.
    const own = (book.translations ?? []).filter((t) => t.lang === lang);
    const allCut = own.length > 0 && own.every((t) => probablyCut(book, t) === true);
    if (!allCut) found.push({ lang, kind: 'original', status: 'full' });
  }
  for (const t of book.translations ?? []) {
    if (t.lang !== lang || !(t.status in RANK)) continue;
    const cut = probablyCut(book, t);
    if (cut === true) continue;
    found.push({ lang, kind: t.type, status: t.status, deleted: !!t.deleted, cut_unknown: cut === null, chapters: t.chapters, year: t.year, publisher: t.publisher });
  }
  return found.sort((a, b) => RANK[b.status] - RANK[a.status] || (a.cut_unknown ? 1 : 0) - (b.cut_unknown ? 1 : 0));
}

/**
 * Does the book pass the reader's mode, and with what label?
 * verdict: 'pass' | 'pass_in_progress' | 'fail' | 'unknown'
 * needs: facts the agent must look up before the verdict is final.
 */
export function check(book, mode) {
  const langs = MODES[mode];
  if (!langs) throw new Error(`unknown mode: ${mode} (use ${Object.keys(MODES).join(', ')})`);

  const options = langs.flatMap((l) => usableIn(book, l));
  const needs = [];
  const cutUnknown = (book.translations ?? []).some((t) => probablyCut(book, t) === null);
  if (cutUnknown) {
    if (book.lgbt?.value == null) needs.push('lgbt');
    if (book.same_sex_leads?.value == null) needs.push('same_sex_leads');
    if (book.same_sex_leads?.value !== false && book.ao3?.works == null) needs.push('ao3.works');
    if ((book.translations ?? []).some((t) => t.type === 'official' && t.lang === 'ru' && t.year == null)) needs.push('edition year');
  }
  if (!book.orig_lang) needs.push('orig_lang');

  const confident = options.filter((o) => !o.cut_unknown);
  let verdict;
  if (confident.some((o) => o.status === 'full')) verdict = 'pass';
  else if (confident.length) verdict = 'pass_in_progress';
  else if (options.length) verdict = 'unknown';
  else verdict = needs.length || !(book.translations ?? []).length ? 'unknown' : 'fail';

  const unfinished = book.not_finished ? ' (автор ещё пишет)' : '';
  return { verdict, label: label(options[0]) + (options.length ? unfinished : ''), options, needs };
}

const KIND = { original: 'оригинал', official: 'официальный перевод', fan: 'фанатский перевод' };
const LANG = { ru: 'на русском', en: 'на английском' };

export function label(o) {
  if (!o) return 'нет подходящего перевода';
  if (o.kind === 'original') return `${LANG[o.lang]} в оригинале`;
  if (o.status === 'full') return `полный ${KIND[o.kind]} ${LANG[o.lang]}`;
  const { done, total } = o.chapters ?? {};
  const ch = done ? ` (${done}${total ? ` из ${total}` : ''} гл.)` : '';
  return `${KIND[o.kind]} ${LANG[o.lang]} в процессе${ch}`;
}
