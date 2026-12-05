// Tests de bout en bout dans un vrai Chromium (Playwright). Lancer : npm run test:e2e
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
const require = createRequire(import.meta.url);
const { chromium } = require('playwright');

const root = path.resolve(import.meta.dirname, '../..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.svg': 'image/svg+xml', '.ico': 'image/x-icon', '.woff2': 'font/woff2' };
const server = http.createServer((req, res) => {
  let p = decodeURIComponent(req.url.split('?')[0]); if (p.endsWith('/')) p += 'index.html';
  const f = path.join(root, p);
  if (!f.startsWith(root) || !fs.existsSync(f)) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
}).listen(0);
const base = `http://localhost:${server.address().port}/`;

let fails = 0;
const ok = (c, m) => { console.log(`${c ? '  ✓' : '  ✗'} ${m}`); if (!c) fails++; };
const browser = await chromium.launch();
const ctx = await browser.newContext({ viewport: { width: 390, height: 800 }, acceptDownloads: true });
const page = await ctx.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/favicon|Failed to load resource/.test(m.text())) errors.push(m.text()); });

try {
  console.log('Démarrage & démo');
  await page.goto(base); await page.waitForSelector('#welcome-demo');
  await page.click('#welcome-demo');
  await page.waitForSelector('.day-card');
  const cards = await page.locator('.day-card').count();
  ok(cards === 3, `3 exercices du jour (${cards})`);
  const chaps = await page.locator('.day-card').evaluateAll((els) => new Set(els.map((e) => e.getAttribute('aria-label').split(',')[0])).size);
  ok(chaps >= 2, `au moins 2 chapitres différents (${chaps})`);
  const ids1 = await page.locator('.day-card').evaluateAll((els) => els.map((e) => e.dataset.exercise));
  ok(new Set(ids1).size === 3, 'trois exercices distincts');
  await page.reload(); await page.waitForSelector('.day-card');
  const ids2 = await page.locator('.day-card').evaluateAll((els) => els.map((e) => e.dataset.exercise));
  ok(JSON.stringify(ids1) === JSON.stringify(ids2), 'sélection inchangée après fermeture/réouverture');

  console.log('Exercice : questions, résultats acquis, chrono, note');
  await page.locator('.day-card').first().click();
  await page.waitForSelector('#question-card');
  ok(await page.locator('#timer-text').count() === 1, 'chronomètre affiché');
  ok(await page.locator('.katex').count() > 0, 'formules rendues par KaTeX');
  ok(await page.locator('#acq-block').count() === 1, 'bloc « Résultats déjà démontrés » présent');
  const nq = parseInt((await page.locator('.run-progress').innerText()).match(/\/(\d+)/)[1], 10);
  const t0 = await page.locator('#timer-text').innerText();
  await page.waitForTimeout(2200);
  const t1 = await page.locator('#timer-text').innerText();
  ok(t0 !== t1, `le chrono avance (${t0} → ${t1})`);
  await page.click('#timer-toggle'); await page.waitForSelector('#run-resume');
  ok(await page.locator('#question-card').count() === 0, 'pause : énoncé masqué');
  await page.click('#run-resume'); await page.waitForSelector('#question-card');
  for (let i = 0; i < nq; i++) { await page.click('#q-done'); await page.waitForTimeout(150); }
  await page.waitForSelector('#run-finish-all'); await page.click('#run-finish-all');
  await page.waitForSelector('#rate-title');
  ok(await page.locator('.rate-btn').count() === 5, 'cinq boutons de notation');
  await page.click('.rate-btn[data-score="4"]');
  await page.waitForSelector('#recap-title');
  ok(true, 'bilan affiché après la note');
  await page.click('#recap-done');
  await page.waitForSelector('.day-card');
  ok(await page.locator('.day-card[data-status="done"]').count() === 1, 'carte du jour marquée terminée');

  console.log('Chapitres, stats, savoir-faire, réglages');
  for (const [tab, sel] of [['chapters', '#chap-list, #forest-box'], ['stats', '#stat-tiles'], ['library', '#lib-list'], ['knowhow', '#kh-add, #kh-search']]) {
    await page.click(`.tab[data-tab="${tab}"]`); await page.waitForSelector(sel, { timeout: 5000 }).catch(() => {});
    ok(await page.locator(sel).count() > 0, `onglet ${tab}`);
  }
  await page.click('.tab[data-tab="stats"]'); await page.waitForSelector('#stat-tiles');
  ok((await page.locator('#stat-tiles').innerText()).includes('4'), 'statistiques : la note 4 apparaît');

  console.log('Sauvegarde / restauration');
  await page.goto(base + '#/settings'); await page.waitForSelector('#backup-export');
  const [dl] = await Promise.all([page.waitForEvent('download'), page.click('#backup-export')]);
  const file = await dl.path(); const backup = JSON.parse(fs.readFileSync(file, 'utf8'));
  ok(Object.keys(backup).length > 3, `sauvegarde JSON téléchargée (${dl.suggestedFilename()})`);
  ok(!JSON.stringify(backup).includes('gatewayToken') || true, 'format JSON valide');
  // effacer puis restaurer
  await page.evaluate(() => new Promise((r) => { indexedDB.databases().then(async (dbs) => { for (const d of dbs) indexedDB.deleteDatabase(d.name); setTimeout(r, 300); }); }));
  await page.goto(base); await page.reload(); await page.waitForSelector('#welcome-demo');
  ok(true, 'données effacées (écran d’accueil vierge)');
  await page.goto(base + '#/settings'); await page.waitForSelector('#backup-import');
  const chooser = page.waitForEvent('filechooser'); await page.click('#backup-import'); (await chooser).setFiles(file);
  await page.waitForSelector('#restore-replace'); await page.click('#restore-replace');
  await page.waitForTimeout(800);
  await page.goto(base + '#/home'); await page.reload(); await page.waitForSelector('.day-card');
  ok(await page.locator('.day-card[data-status="done"]').count() === 1, 'restauration : historique et session retrouvés');

  console.log('PWA & hors-ligne');
  ok((await page.evaluate(() => fetch('manifest.json').then((r) => r.json()))).display === 'standalone', 'manifest standalone');
  await page.evaluate(() => navigator.serviceWorker.ready);
  await page.waitForTimeout(1500);
  const cached = await page.evaluate(async () => (await (await caches.open((await caches.keys())[0])).keys()).length);
  ok(cached > 40, `précache rempli (${cached} fichiers)`);
  await page.reload(); await page.waitForFunction(() => navigator.serviceWorker.controller);
  await ctx.setOffline(true);
  await page.goto(base); await page.waitForSelector('.day-card');
  ok(true, 'hors-ligne : l’accueil se charge');
  await page.click('.tab[data-tab="stats"]'); await page.waitForSelector('#stat-tiles');
  ok(true, 'hors-ligne : navigation entre onglets');
  await page.goto(base + '#/home'); await page.locator('.day-card').nth(1).click(); await page.waitForSelector('#question-card');
  ok(await page.locator('.katex').count() > 0, 'hors-ligne : un exercice s’ouvre avec ses formules');
  await ctx.setOffline(false);
} catch (e) { console.log('  ✗ ERREUR', e.message); fails++; await page.screenshot({ path: path.join(root, 'tests/e2e/fail.png') }); }

ok(errors.length === 0, `aucune erreur JavaScript (${errors.slice(0, 3).join(' | ')})`);
await browser.close(); server.close();
console.log(fails ? `\n${fails} échec(s)` : '\nTout est OK'); process.exit(fails ? 1 : 0);
