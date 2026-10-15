#!/usr/bin/env node
// Batch intake of translation facts, one book per line (format in lib/intake.mjs).
//   node intake.mjs <file.txt | ->  [--dry-run] [--source <source_type>]
// Lines whose book is not in the database come back as "unresolved": add the book
// (fantlab.mjs → db.mjs upsert) and run the same file again — re-running is safe.
import { readFile } from 'node:fs/promises';
import { out, fail } from './lib/paths.mjs';
import { parseLine } from './lib/intake.mjs';
import { load, save, find, addTranslation, invalidTranslation } from './lib/store.mjs';

const args = process.argv.slice(2);
const dryRun = args.includes('--dry-run');
const srcAt = args.indexOf('--source');
const sourceType = srcAt >= 0 ? args[srcAt + 1] : 'reader';
const file = args.find((a, i) => !a.startsWith('--') && args[i - 1] !== '--source');
if (!file) fail('usage: node intake.mjs <file.txt | -> [--dry-run] [--source <source_type>]');

const text = file === '-' ? await new Promise((r) => { let s = ''; process.stdin.on('data', (d) => (s += d)).on('end', () => r(s)); }) : await readFile(file, 'utf8');
const db = await load();
const result = { recorded: [], unresolved: [], ambiguous: [], unparsed: [] };

for (const line of text.split(/\r?\n/)) {
  const p = parseLine(line);
  if (!p) continue;
  if (p.errors.length) { result.unparsed.push({ line: line.trim(), errors: p.errors }); continue; }
  const exactKeys = find(db, p.title, { exact: true });
  const keys = exactKeys.length ? exactKeys : find(db, p.title);
  const matchedBy = exactKeys.length ? 'exact' : 'partial'; // partial: confirm with the person before relying on it
  if (keys.length === 0) { result.unresolved.push({ title: p.title, translation: p.translation }); continue; }
  if (keys.length > 1) { result.ambiguous.push({ title: p.title, keys }); continue; }
  const t = { ...p.translation, source_type: sourceType };
  const error = invalidTranslation(t);
  if (error) { result.unparsed.push({ line: line.trim(), errors: [error] }); continue; }
  if (!dryRun) addTranslation(db, keys[0], t);
  result.recorded.push({ key: keys[0], title: p.title, matched_by: matchedBy, ...t });
}

if (!dryRun && result.recorded.length) await save(db);
out({ dry_run: dryRun, counts: Object.fromEntries(Object.entries(result).map(([k, v]) => [k, v.length])), ...result });
