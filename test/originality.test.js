// Every proper noun is original (§0): grep src/ for the blocklist, case-insensitive, whole word.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;

const BLOCKLIST = [
  'Dahl', 'Mycogen', 'Mycogenian', 'Streeling', 'Billibotton', 'Wye', 'Seldon', 'Hari', 'Dors', 'Venabili',
  'Hummin', 'Demerzel', 'Cleon', 'Raych', 'Rashelle', 'Psychohistory', 'Terminus', 'Foundation', 'Anacreon',
  'Kalgan', 'Siwenna', 'Daneel', 'Olivaw', 'Sunmaster', 'Rittah',
];
const PATTERN = new RegExp(`\\b(${BLOCKLIST.join('|')})\\b`, 'i');

function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (/\.(js|mjs|css|html|json|md)$/.test(name)) out.push(path);
  }
  return out;
}

const files = [...walk(join(ROOT, 'src')), join(ROOT, 'index.html')].filter(existsSync);

describe('originality', () => {
  it('has files to check', () => {
    expect(files.length).toBeGreaterThan(0);
  });

  for (const file of files) {
    it(`${relative(ROOT, file)} uses no borrowed names`, () => {
      const lines = readFileSync(file, 'utf8').split('\n');
      const hits = [];
      lines.forEach((line, i) => {
        const m = line.match(PATTERN);
        if (m) hits.push(`${i + 1}: ${m[1]}`);
      });
      expect(hits).toEqual([]);
    });
  }
});
