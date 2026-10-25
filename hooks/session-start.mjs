#!/usr/bin/env node
// SessionStart hook: the routine start of every session, done before the first message.
// Prints what the agent needs to know (date, reader, sync result, books waiting for feedback,
// reminders from notes.md); Claude Code adds stdout to the agent's context.
// The full profile is not printed — it is too long for hook output; the session-start skill reads it.
import { execFileSync, spawn } from 'node:child_process';
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { ROOT, loadConfig, takeReader } from '../lib/paths.mjs';

const run = (cmd, args) => {
  try {
    return { ok: true, out: execFileSync(cmd, args, { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'], timeout: 60000 }).trim() };
  } catch (e) {
    return { ok: false, out: String(e.stderr || e.stdout || e.message).trim() };
  }
};

const config = await loadConfig();
const reader = takeReader([]);
const lines = [`# Начало сессии (хук)`, `Сегодня: ${new Date().toISOString().slice(0, 10)}.`];
lines.push(`Хозяин папки: ${config.reader_name ?? 'не указан в config/config.json'}; профиль: ${reader.name}. Режим по умолчанию: ${config.default_mode ?? 'ru'}.`);

// Knowledge base from the other readers' copies; sync needs a clean tree.
const dirty = run('git', ['status', '--porcelain']).out;
if (dirty) lines.push(`Синхронизация НЕ сделана: прошлая сессия не закоммичена (${dirty.split('\n').length} файлов). Закоммить с коротким сообщением по-русски и запусти \`node sync.mjs\`.`);
else {
  const sync = run('node', ['sync.mjs']);
  lines.push(sync.ok ? `Синхронизация: ${sync.out.replace(/\s+/g, ' ')}` : `Синхронизация с ошибкой — покажи читателю, не решай наугад: ${sync.out}`);
}

// AO3 fandom list: refreshes itself at most once a month; in the background so the start is not held up.
spawn('node', ['ao3.mjs', 'refresh'], { cwd: ROOT, detached: true, stdio: 'ignore' }).unref();

const waiting = run('node', ['reader.mjs', 'waiting']);
const books = waiting.ok ? JSON.parse(waiting.out).books : [];
lines.push(books.length
  ? `Ждут отзыва (в списке на прочтение или читает) — ${books.length}:\n${books.map((b) => `- ${b.title} — ${b.status}, с ${b.since}${b.note ? ` (${b.note})` : ''}`).join('\n')}`
  : 'Книг, ждущих отзыва, нет.');

const notes = await readFile(path.join(reader.dir, 'notes.md'), 'utf8').catch(() => '');
const remind = notes.match(/^##+ Напомнить в начале следующей сессии\s*\n([\s\S]*?)(?=^##? |\Z)/m)?.[1].trim();
if (remind) lines.push(`Напомнить читателю в первом ответе:\n${remind}`);

lines.push('Дальше — по скиллу `session-start`.');
process.stdout.write(lines.join('\n') + '\n');
