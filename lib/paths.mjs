import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// BOOK_RECS_DATA points the scripts at another data folder (tests use a temporary one).
export const DATA = process.env.BOOK_RECS_DATA ? path.resolve(process.env.BOOK_RECS_DATA) : path.join(ROOT, 'data');

/** config/config.json is optional; config/config.example.json documents the fields. */
export async function loadConfig() {
  try {
    return JSON.parse(await readFile(path.join(ROOT, 'config', 'config.json'), 'utf8'));
  } catch {
    return {};
  }
}

/** Print a value as JSON for the agent and exit cleanly. */
export function out(value) {
  process.stdout.write(JSON.stringify(value, null, 2) + '\n');
}

export function fail(message) {
  process.stderr.write(message + '\n');
  process.exit(1);
}
