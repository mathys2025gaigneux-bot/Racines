/* RACINES — service worker : fonctionnement hors-ligne.
   Stratégie : « cache d'abord » pour tous les fichiers de l'application (précache versionné).
   Les données utilisateur sont dans IndexedDB : une mise à jour de ce fichier ne les touche JAMAIS.
   Pour publier une nouvelle version, incrémentez VERSION ci-dessous. */

const VERSION = 'racines-v1.0.5';
const CORE = [
  './', 'index.html', 'styles.css', 'manifest.json',
  'js/app.js', 'js/run-model.js', 'js/util.js', 'js/database.js', 'js/state.js', 'js/exercise-engine.js', 'js/exercise-model.js', 'js/statistics.js',
  'js/local-parser.js', 'js/ai-service.js', 'js/import-files.js', 'js/math.js', 'js/demo-data.js', 'js/forest.js', 'js/charts.js',
  'ui/dom.js', 'ui/actions.js', 'ui/components.js', 'ui/import.js', 'ui/nav.js', 'ui/pwa.js', 'ui/home.js', 'ui/runner.js', 'ui/chapters.js', 'ui/stats.js', 'ui/library.js', 'ui/editor.js', 'ui/knowhow.js', 'ui/settings.js', 'ui/rework.js',
  'vendor/pdfjs/pdf.min.mjs', 'vendor/pdfjs/pdf.worker.min.mjs',
  'vendor/katex/katex.min.css', 'vendor/katex/katex.min.js', 'vendor/katex/auto-render.min.js',
  'vendor/katex/fonts/KaTeX_AMS-Regular.woff2', 'vendor/katex/fonts/KaTeX_Caligraphic-Bold.woff2', 'vendor/katex/fonts/KaTeX_Caligraphic-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Fraktur-Bold.woff2', 'vendor/katex/fonts/KaTeX_Fraktur-Regular.woff2', 'vendor/katex/fonts/KaTeX_Main-Bold.woff2',
  'vendor/katex/fonts/KaTeX_Main-BoldItalic.woff2', 'vendor/katex/fonts/KaTeX_Main-Italic.woff2', 'vendor/katex/fonts/KaTeX_Main-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Math-BoldItalic.woff2', 'vendor/katex/fonts/KaTeX_Math-Italic.woff2', 'vendor/katex/fonts/KaTeX_SansSerif-Bold.woff2',
  'vendor/katex/fonts/KaTeX_SansSerif-Italic.woff2', 'vendor/katex/fonts/KaTeX_SansSerif-Regular.woff2', 'vendor/katex/fonts/KaTeX_Script-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size1-Regular.woff2', 'vendor/katex/fonts/KaTeX_Size2-Regular.woff2', 'vendor/katex/fonts/KaTeX_Size3-Regular.woff2',
  'vendor/katex/fonts/KaTeX_Size4-Regular.woff2', 'vendor/katex/fonts/KaTeX_Typewriter-Regular.woff2',
  'assets/icons/icon.svg', 'assets/icons/favicon.svg', 'assets/icons/favicon.ico', 'assets/icons/favicon-32.png', 'assets/icons/apple-touch-icon.png',
  'assets/icons/icon-96.png', 'assets/icons/icon-144.png', 'assets/icons/icon-192.png', 'assets/icons/icon-512.png',
  'assets/icons/icon-maskable.svg', 'assets/icons/icon-maskable-192.png', 'assets/icons/icon-maskable-512.png',
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(VERSION).then((cache) => cache.addAll(CORE.map((u) => new Request(u, { cache: 'reload' })))),
  );
  // Pas de skipWaiting automatique : l'appli propose « Mettre à jour » pour ne pas interrompre un exercice en cours.
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    (async () => {
      const keys = await caches.keys();
      await Promise.all(keys.filter((k) => k.startsWith('racines-') && k !== VERSION).map((k) => caches.delete(k)));
      await self.clients.claim();
    })(),
  );
});

self.addEventListener('message', (event) => {
  if (event.data === 'SKIP_WAITING') self.skipWaiting();
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return; // passerelle IA et autres domaines : jamais interceptés

  event.respondWith(
    (async () => {
      const cache = await caches.open(VERSION);
      // Navigation : toujours l'application elle-même (SPA), même hors-ligne
      const isNav = req.mode === 'navigate';
      const hit = await cache.match(isNav ? 'index.html' : req, { ignoreSearch: true });
      if (hit) return hit;
      try {
        const res = await fetch(req);
        // Fichiers chargés à la demande (ex. pdf.js) : mis en cache à la première utilisation
        if (res.ok && url.pathname.includes('/vendor/')) cache.put(req, res.clone());
        return res;
      } catch (err) {
        if (isNav) { const idx = await cache.match('index.html'); if (idx) return idx; }
        return new Response('Hors-ligne', { status: 503, statusText: 'Hors-ligne' });
      }
    })(),
  );
});
