#!/usr/bin/env node
// PreToolUse hook: the site rules from CLAUDE.md that a machine can check.
// Denies fetches and browser navigation to sites and pages the project must not touch:
// Litnet, LiveLib, VK entirely; search and catalog pages of Author.Today, Novel Updates,
// ficbook and feisovet. Reads the tool call from stdin; checks every URL in it (Bash too).
import { readFileSync } from 'node:fs';

const RULES = [
  [/(^|\.)litnet\.[a-z]+$/, () => true, 'Litnet не открывать вообще (robots.txt закрывает сайт для ClaudeBot) — только то, что видно в выдаче поисковика или прислал читатель.'],
  [/(^|\.)livelib\.ru$/, () => true, 'LiveLib не использовать: соглашение запрещает автоматизированный доступ.'],
  [/(^|\.)(vk\.com|vk\.ru|vkontakte\.ru)$/, () => true, 'ВКонтакте не использовать.'],
  [/(^|\.)author\.today$/, (u) => /^\/search/.test(u.pathname) || /[?&](q|term|genre|sorting|state|page)=/.test(u.search), 'Author.Today: поиск и фильтры закрыты robots.txt — только отдельные страницы произведений из веб-поиска.'],
  [/(^|\.)novelupdates\.com$/, (u) => !/^\/series\/[^/]+\/?$/.test(u.pathname), 'Novel Updates: только страницы серий (/series/...) из веб-поиска — без поиска, каталогов и списков.'],
  [/(^|\.)ficbook\.(net|group)$/, (u) => !/^\/(readfic|authors)\//.test(u.pathname), 'Фикбук: только страницы конкретных работ (/readfic/...) из веб-поиска — без поиска и каталогов.'],
  [/(^|\.)feisovet\.ru$/, (u) => u.pathname === '/' || /search|poisk|catalog|katalog/i.test(u.pathname + u.search), '«Призрачные миры»: только отдельные страницы из веб-поиска — без поиска и каталогов.'],
];

const input = JSON.parse(readFileSync(0, 'utf8'));
const text = JSON.stringify(input.tool_input ?? {});
const urls = [...text.matchAll(/https?:\/\/[^\s"'\\<>)]+/g)].map((m) => m[0]);
for (const raw of urls) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    continue;
  }
  for (const [host, page, reason] of RULES) {
    if (host.test(u.hostname) && page(u)) {
      process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: 'PreToolUse', permissionDecision: 'deny', permissionDecisionReason: `${reason} (${u.hostname}${u.pathname})` } }));
      process.exit(0);
    }
  }
}
