#!/usr/bin/env node
// SessionEnd hook: a safety net when a session ends without the session-end skill.
// Commits whatever was left uncommitted (the knowledge base, scripts, instructions — reader data
// is not in git) and syncs with the other copies. A sync conflict aborts the merge and shows up
// at the next session start.
import { execFileSync } from 'node:child_process';
import { ROOT } from '../lib/paths.mjs';

const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
try {
  const dirty = git('status', '--porcelain');
  if (dirty) {
    git('add', '-A');
    const files = git('diff', '--cached', '--name-only').split('\n').filter(Boolean);
    git('commit', '-m', `Автосохранение в конце сессии: ${files.slice(0, 5).join(', ')}${files.length > 5 ? ` и ещё ${files.length - 5}` : ''}`);
  }
  execFileSync('node', ['sync.mjs'], { cwd: ROOT, stdio: 'ignore', timeout: 60000 });
} catch {
  // Nothing to report to: the session is over. The next session start shows the state.
}
