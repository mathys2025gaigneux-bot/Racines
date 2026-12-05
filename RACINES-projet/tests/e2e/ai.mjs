// Test e2e du flux IA : réglages, test de connexion, import (texte + PDF), erreurs lisibles, correction.
import { createRequire } from 'node:module';
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path';
const { chromium } = createRequire(import.meta.url)('playwright');
const root = path.resolve(import.meta.dirname, '../..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => { let p = req.url.split('?')[0]; if (p.endsWith('/')) p += 'index.html'; const f = path.join(root, p); if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res); }).listen(0);
const base = `http://localhost:${server.address().port}/`;
let fails = 0; const ok = (c, m) => { console.log(`${c ? '  ✓' : '  ✗'} ${m}`); if (!c) fails++; };

const EX = { exercises: [{ number: '1', title: '', chapter: 'Intégration', instruction: 'Soit $f$ continue sur $[0,1]$.', given: [], adviceMinutes: 10, page: 1, warnings: [],
  questions: [{ label: '1', text: 'Montrer que $\\int_0^1 x\\,dx=\\frac12$.', kind: 'démonstration', result: '$\\int_0^1 x\\,dx=\\frac12$', correction: 'Une primitive de $x$ est $x^2/2$.' }, { label: '2', text: 'En déduire $\\int_0^1 2x\\,dx$.', kind: 'application', result: '' }] }], documentWarnings: [] };
let mode = 'ok'; const seen = [];
const browser = await chromium.launch(); const ctx = await browser.newContext({ viewport: { width: 390, height: 800 } }); const page = await ctx.newPage();
const errors = []; page.on('pageerror', (e) => errors.push(e.message));
await ctx.route('https://openrouter.ai/**', async (route) => {
  const body = JSON.parse(route.request().postData() || '{}'); seen.push(body);
  if (mode === '401') return route.fulfill({ status: 401, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify({ error: { message: 'No auth credentials found', code: 401 } }) });
  const content = body.max_tokens <= 30 ? 'OK' : JSON.stringify(EX);
  route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, body: JSON.stringify({ choices: [{ message: { content } }] }) });
});
try {
  await page.goto(base); await page.waitForSelector('#welcome-import');
  await page.goto(base + '#/settings'); await page.waitForSelector('#ai-url'); await page.waitForTimeout(1000);
  await page.fill('#ai-url', 'https://openrouter.ai/api/v1'); await page.fill('#ai-token', 'sk-or-test'); await page.fill('#ai-model', 'openrouter/free');
  mode = '401'; await page.click('#ai-test'); await page.waitForFunction(() => /Clé refusée/.test(document.querySelector('#ai-status').textContent));
  ok(!(await page.locator('#ai-status').innerText()).includes('[object'), 'erreur 401 lisible (pas de [object Object])');
  mode = 'ok'; await page.click('#ai-test'); await page.waitForFunction(() => /Connexion réussie/.test(document.querySelector('#ai-status').textContent));
  ok(true, 'test de connexion réussi');

  await page.goto(base + '#/library'); await page.waitForSelector('#lib-import, .btn-primary');
  await page.getByRole('button', { name: /Importer/ }).first().click(); await page.waitForSelector('#import-text');
  ok(await page.locator('#mode-ai').isChecked(), 'mode IA proposé par défaut');
  await page.fill('#import-text', 'Exercice 1. Soit f continue sur [0,1]. 1. Montrer que ∫ x dx = 1/2. 2. En déduire ∫ 2x dx.');
  mode = '401'; await page.click('#import-go'); await page.waitForSelector('#import-error');
  ok(/Clé refusée/.test(await page.locator('#import-error').innerText()), 'import : erreur lisible');
  mode = 'ok'; await page.click('#import-go'); await page.waitForSelector('#preview-count', { timeout: 15000 });
  ok(/1 exercice/.test(await page.locator('#preview-count').innerText()), 'import IA : 1 exercice détecté');
  await page.click('#import-save'); await page.waitForTimeout(800);
  for (const t of ['Ajouter quand même', 'Enregistrer quand même', 'Valider']) { const b = page.getByRole('button', { name: t }); if (await b.count()) await b.first().click(); }
  await page.goto(base + '#/home'); await page.waitForSelector('.day-card', { timeout: 8000 });
  await page.locator('.day-card').first().click(); await page.waitForSelector('#question-card');
  ok(await page.locator('.correction').count() === 0, 'correction masquée avant la fin de la question');
  await page.click('#q-done'); await page.waitForSelector('.correction');
  ok((await page.locator('.correction').innerText()).includes('toucher pour afficher'), 'correction disponible sur demande après la question');
  await page.locator('.correction summary').click(); await page.waitForSelector('.corr-body .katex');
  ok(true, 'correction affichée avec formules');
  // --- PDF via IA (texte envoyé, pas d'images), chapitre global, enregistrement en un appui
  seen.length = 0;
  await page.goto(base + '#/library'); await page.waitForTimeout(600);
  await page.getByRole('button', { name: /Importer/ }).first().click(); await page.waitForSelector('#import-pick');
  const ch = page.waitForEvent('filechooser'); await page.click('#import-pick'); (await ch).setFiles(path.join(root, 'tests/fixtures/td.pdf'));
  await page.waitForTimeout(400); await page.click('#import-go');
  await page.waitForSelector('#preview-count', { timeout: 20000 });
  const sent = JSON.stringify(seen);
  ok(sent.includes('[Page 1]') && !sent.includes('image_url'), 'PDF : texte envoyé à l’IA, sans images (modèle gratuit)');
  await page.selectOption('#doc-chapter', 'Intégration');
  await page.waitForSelector('#import-save'); await page.click('#import-save'); await page.waitForTimeout(800);
  for (const t of ['Ajouter quand même', 'Enregistrer quand même']) { const b = page.getByRole('button', { name: t }); if (await b.count()) await b.first().click(); }
  await page.waitForSelector('#lib-list', { timeout: 8000 });
  ok((await page.locator('#lib-list').innerText()).includes('td.pdf'), 'PDF importé et visible dans la bibliothèque');
} catch (e) { console.log('  ✗ ERREUR', e.message); fails++; await page.screenshot({ path: path.join(root, 'tests/e2e/fail-ai.png') }); }
ok(errors.length === 0, `aucune erreur JS (${errors.slice(0, 2).join(' | ')})`);
await browser.close(); server.close(); console.log(fails ? `\n${fails} échec(s)` : '\nTout est OK'); process.exit(fails ? 1 : 0);
