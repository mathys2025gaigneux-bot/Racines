import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

// Vérifie statiquement que chaque `import { a, b } from './x.js'` pointe vers des exports qui existent.
const root = path.resolve(import.meta.dirname, '..');
const files = ['js', 'ui'].flatMap((d) => fs.readdirSync(path.join(root, d)).map((f) => path.join(root, d, f))).filter((f) => f.endsWith('.js'));
const exportsOf = (src) => {
  const out = new Set();
  for (const m of src.matchAll(/export\s+(?:async\s+)?(?:function\*?|const|let|var|class)\s+([A-Za-z0-9_$]+)/g)) out.add(m[1]);
  for (const m of src.matchAll(/export\s*\{([^}]*)\}/g)) for (const n of m[1].split(',')) { const p = n.trim().split(/\s+as\s+/); if (p[0]) out.add((p[1] || p[0]).trim()); }
  return out;
};
test('tous les imports nommés existent dans le module visé', () => {
  const bad = [];
  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    for (const m of src.matchAll(/import\s*\{([^}]*)\}\s*from\s*'(\.[^']+)'/g)) {
      const target = path.resolve(path.dirname(f), m[2]);
      if (!fs.existsSync(target)) { bad.push(`${path.relative(root, f)} → fichier introuvable ${m[2]}`); continue; }
      const ex = exportsOf(fs.readFileSync(target, 'utf8'));
      for (const n of m[1].split(',')) { const name = n.trim().split(/\s+as\s+/)[0]; if (name && !ex.has(name)) bad.push(`${path.relative(root, f)} importe « ${name} » absent de ${m[2]}`); }
    }
  }
  assert.deepEqual(bad, []);
});
