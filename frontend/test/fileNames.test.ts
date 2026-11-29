// Garde-fou : deux fichiers d'un même dossier ne doivent pas avoir le même nom
// à la casse près (Avatar.tsx et avatar.ts). Sous Windows et macOS, les noms
// ignorent la casse : `import … from './Avatar'` y trouve avatar.ts en premier,
// alors que tout passe sous Linux (CI, Netlify).
import { readdirSync } from 'node:fs';
import { extname, join, relative } from 'node:path';
import { describe, expect, it } from 'vitest';

const ROOT = join(__dirname, '..', '..');
const DIRS = ['frontend', 'backend', 'e2e'];

/** Noms (sans extension) qui ne diffèrent que par la casse, dossier par dossier */
function caseCollisions(dir: string): string[] {
  const entries = readdirSync(dir, { withFileTypes: true });
  const byLowerName = new Map<string, Set<string>>();
  for (const entry of entries) {
    if (!entry.isFile()) continue;
    const base = entry.name.slice(0, entry.name.length - extname(entry.name).length);
    const names = byLowerName.get(base.toLowerCase()) ?? new Set<string>();
    names.add(base);
    byLowerName.set(base.toLowerCase(), names);
  }
  const here = [...byLowerName.values()]
    .filter((names) => names.size > 1)
    .map((names) => `${relative(ROOT, dir).replace(/\\/g, '/')}/{${[...names].sort().join(', ')}}`);
  const below = entries
    .filter((entry) => entry.isDirectory() && entry.name !== 'node_modules')
    .flatMap((entry) => caseCollisions(join(dir, entry.name)));
  return [...here, ...below];
}

describe('noms de fichiers', () => {
  it('aucun nom en double à la casse près dans un même dossier', () => {
    const collisions = DIRS.flatMap((dir) => caseCollisions(join(ROOT, dir)));
    expect(collisions).toEqual([]);
  });
});
