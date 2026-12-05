import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(import.meta.dirname, '..');
const sw = fs.readFileSync(path.join(root, 'service-worker.js'), 'utf8');
const core = new Set([...sw.matchAll(/'([^']+\.[a-z0-9]+)'/gi)].map((m) => m[1]));

function walk(dir, out = []) {
  for (const f of fs.readdirSync(dir, { withFileTypes: true })) {
    if (f.name === 'node_modules' || f.name === 'tests' || f.name === 'backend' || f.name === 'design' || f.name === 'vendor') continue;
    const p = path.join(dir, f.name);
    f.isDirectory() ? walk(p, out) : out.push(p);
  }
  return out;
}

test('tout module JS importé statiquement est dans le précache hors-ligne', () => {
  const missing = [];
  for (const f of walk(root).filter((f) => /\/(js|ui)\/[^/]+\.js$/.test(f))) {
    const rel = path.relative(root, f);
    if (!core.has(rel)) missing.push(rel);
  }
  assert.deepEqual(missing, []);
});

test('toutes les icônes du manifest sont précachées', () => {
  const m = JSON.parse(fs.readFileSync(path.join(root, 'manifest.json'), 'utf8'));
  for (const i of m.icons) { assert.ok(fs.existsSync(path.join(root, i.src)), i.src); assert.ok(core.has(i.src), `non précachée : ${i.src}`); }
});
