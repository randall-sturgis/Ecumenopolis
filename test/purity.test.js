// The simulation is pure (§0): no three.js, no DOM or browser globals, no unseeded randomness.
// `window.` etc. match only as property access (window.x), so prose like "shift performance."
// and object keys like JOBS.performance are fine.
import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync, existsSync } from 'node:fs';
import { join, relative } from 'node:path';

const ROOT = new URL('..', import.meta.url).pathname;
const PURE_DIRS = ['src/sim', 'src/data', 'src/core'];
const PURE_FILES = ['src/config.js'];

const FORBIDDEN = [
  { name: "import from 'three'", re: /from\s+['"]three(\/[^'"]*)?['"]|import\s*\(\s*['"]three/ },
  { name: 'document.', re: /(?<![\w$.])document\.[A-Za-z_$]/ },
  { name: 'window.', re: /(?<![\w$.])window\.[A-Za-z_$]/ },
  { name: 'localStorage', re: /\blocalStorage\b/ },
  { name: 'Math.random', re: /\bMath\.random\b/ },
  { name: 'performance.', re: /(?<![\w$.])performance\.[A-Za-z_$]/ },
];

function walk(dir) {
  const out = [];
  if (!existsSync(dir)) return out;
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) out.push(...walk(path));
    else if (/\.(js|mjs)$/.test(name)) out.push(path);
  }
  return out;
}

const files = [...PURE_DIRS.flatMap((d) => walk(join(ROOT, d))), ...PURE_FILES.map((f) => join(ROOT, f)).filter(existsSync)];

describe('purity', () => {
  it('finds the pure modules', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  for (const file of files) {
    it(`${relative(ROOT, file)} uses no stage-only APIs`, () => {
      const text = readFileSync(file, 'utf8');
      const hits = FORBIDDEN.filter((f) => f.re.test(text)).map((f) => f.name);
      expect(hits).toEqual([]);
    });
  }
});
