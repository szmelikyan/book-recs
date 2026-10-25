#!/usr/bin/env node
// SessionEnd hook: a safety net when a session ends without the session-end skill.
// Commits whatever was left uncommitted — the project (knowledge base, scripts, instructions)
// and, separately, the reader's own data repo in data/reader/ — syncs with the other copies
// and pushes both where a remote is set. A sync conflict aborts the merge and shows up at the
// next session start.
import { execFileSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { ROOT } from '../lib/paths.mjs';

const git = (cwd, ...args) => execFileSync('git', args, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }).trim();
const quietly = (fn) => {
  try {
    fn();
  } catch {
    // Nothing to report to: the session is over. The next session start shows the state.
  }
};

function commitLeftovers(cwd) {
  if (!git(cwd, 'status', '--porcelain')) return;
  git(cwd, 'add', '-A');
  const files = git(cwd, 'diff', '--cached', '--name-only').split('\n').filter(Boolean);
  git(cwd, 'commit', '-m', `Автосохранение в конце сессии: ${files.slice(0, 5).join(', ')}${files.length > 5 ? ` и ещё ${files.length - 5}` : ''}`);
}

const push = (cwd) => git(cwd, 'remote').split('\n').includes('origin') && git(cwd, 'push', '--quiet', 'origin', 'HEAD');

const DATA_REPO = path.join(ROOT, 'data', 'reader');
quietly(() => commitLeftovers(ROOT));
quietly(() => execFileSync('node', ['sync.mjs'], { cwd: ROOT, stdio: 'ignore', timeout: 60000 }));
quietly(() => push(ROOT));
if (existsSync(path.join(DATA_REPO, '.git'))) {
  quietly(() => commitLeftovers(DATA_REPO));
  quietly(() => push(DATA_REPO));
}
